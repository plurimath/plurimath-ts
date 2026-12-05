/**
 * The reader for the pinned conformance corpus.
 *
 * The cases are not in this repository. They live in `plurimath-testsuite`,
 * consumed as a git submodule pinned to a reviewed commit
 * (`TODO.plan/cross-cutting.md`): one generator writes them from the gem, and
 * every implementation reads the same bytes. This module is this port's half —
 * the reader, and nothing else.
 *
 * It is loud on purpose. A clone made without `--recursive` leaves
 * `submodules/plurimath-testsuite` an empty directory, and a reader that
 * shrugged at that would report zero cases and let the whole conformance suite
 * pass while checking nothing. Every failure below throws with the command that
 * fixes it:
 *
 *   - the submodule is absent or uninitialised;
 *   - `corpus/provenance.yaml` is missing, malformed, or a schema this reader
 *     does not know;
 *   - the pin is marked `committable: false`, or was generated with an XML
 *     engine other than Ox — a pin is one `git add` away from moving, and
 *     neither of those was generated the canonical way (ARCHITECTURE.md §7);
 *   - a payload on disk is not in the provenance list, or vice versa;
 *   - a payload's bytes or sha256 disagree with the provenance;
 *   - a generator input (`generator.inputs`, e.g. `scripts/seeds/mathml.yaml`)
 *     is missing from the pinned checkout, or its bytes or sha256 disagree
 *     with the provenance;
 *   - a payload has no group, no cases, or a case whose outcomes do not cover
 *     exactly the targets its group declares;
 *   - the pin yields no payloads or no cases at all.
 */

import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseYaml, type YamlValue } from "./corpus-yaml";

/** Resolved from this file, so nothing here depends on the working directory. */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/**
 * The submodule path recorded in `.gitmodules` — checked against that file by
 * `declaredSubmodulePaths`, not merely claimed here. Two other copies of this
 * string exist (`scripts/gate-oracle.rb`, `scripts/generate-corpus.rb`), and
 * `test/gates/corpus-discovery.spec.ts` is what keeps all of them in step.
 */
export const PIN_RELATIVE_PATH = "submodules/plurimath-testsuite";

/** The pinned testsuite checkout. */
export const PINNED_CORPUS_ROOT = join(REPO_ROOT, ...PIN_RELATIVE_PATH.split("/"));

/** The generated corpus files this repository owns directly. */
export const LOCAL_CORPUS_ROOT = join(REPO_ROOT, "corpus");

/** The one command that turns an uninitialised submodule into a usable one. */
export const SUBMODULE_FIX = "git submodule update --init --recursive";

/**
 * Only `/3`. It differs from `/2` by one required field, `generator.inputs`,
 * and this reader only ever reads the one pinned commit, which records `/3`;
 * accepting `/2` too would keep a branch alive that no pin can reach.
 */
const PROVENANCE_SCHEMA = "plurimath-corpus/provenance/3";
const MANIFEST_SCHEMA = "plurimath-corpus/manifest/2";
const REJECTIONS_SCHEMA = "plurimath-corpus/rejections/1";
const CALLS_SCHEMA = "plurimath-corpus/calls/1";
const UNITSML_CALLS_SCHEMA = "plurimath-corpus/calls/2";

/**
 * Per-version methods from `schema/calls.json` and `schema/calls2.json`.
 * Narrow on purpose, exactly as `ERROR_CATEGORIES` is: the schema's own
 * description names five more call kinds a later schema version will add
 * (`intent`, `split_on_linebreak`, `display_style`, `to_display`, `evaluate`),
 * so a method this reader has not been taught stops the load rather than
 * being carried through as though its shape were already agreed.
 */
const CALL_METHODS: Readonly<Record<string, readonly string[]>> = {
  [CALLS_SCHEMA]: ["number_formatter"],
  [UNITSML_CALLS_SCHEMA]: ["number_formatter", "unitsml"],
};

/**
 * The input formats a case payload's schema may name.
 *
 * A case schema is `plurimath-corpus/<input format>/<version>`: the middle
 * segment is the notation the group's inputs are written in, so an AsciiMath
 * group declares `plurimath-corpus/asciimath/1` and a LaTeX group declares
 * `plurimath-corpus/latex/1`. This list is the set the testsuite's own schemas
 * pin with a `pattern` (`schema/cases.json`, `schema/cases2.json`); it is
 * repeated rather than derived because those schema files are not shipped to a
 * consumer that reads only `corpus/`.
 *
 * Enumerated rather than matched with `[a-z]+`, so a payload declaring a format
 * neither repository has agreed on stops the load instead of being read as
 * though its middle segment were a name this port knows.
 */
const CASE_INPUT_FORMATS: readonly string[] = [
  "asciimath",
  "html",
  "latex",
  "mathml",
  "omml",
  "unicode",
  "unitsml",
];

/**
 * `cases/2` does not replace `cases/1` and nothing is converted between them:
 * a payload names its own schema, and a group whose every case renders to every
 * target stays on `cases/1`. The only difference is the shape of `expected` —
 * a bare string per target in `cases/1`, an outcome mapping in `cases/2`.
 *
 * The version and the input format are independent: `latex/1` and `asciimath/2`
 * are both legal, so the schema string is decomposed rather than compared
 * against a fixed list of whole strings.
 */
const CASE_SCHEMA_PATTERN = /^plurimath-corpus\/([^/]+)\/([12])$/;

/** What a case payload's `schema` string says, once decomposed. */
interface CaseSchema {
  readonly inputFormat: string;
  readonly version: CaseSchemaVersion;
}

/**
 * Reads a case schema, or returns `undefined` for a string that is not one.
 * `undefined` rather than a throw, because the caller dispatches on it: a
 * rejection payload's schema is not a case schema and is not an error either.
 */
function readCaseSchema(schema: string): CaseSchema | undefined {
  const match = CASE_SCHEMA_PATTERN.exec(schema);
  const inputFormat = match?.[1];
  const version = match?.[2];
  if (inputFormat === undefined || version === undefined) return undefined;
  if (!CASE_INPUT_FORMATS.includes(inputFormat)) return undefined;
  return { inputFormat, version: version === "1" ? 1 : 2 };
}

/**
 * The categories a `cases/2` refusal may name. `parse_error` is the only one,
 * and deliberately: every render failure funnels through the gem's
 * `Math::Formula#wrap_render_error`, which re-raises `Math::ParseError`, so the
 * category names what the public boundary says rather than the Ruby class
 * behind it. A pin that adds a category is a pin this reader is too old to
 * read, so an unknown one stops the load rather than being carried through.
 */
export const ERROR_CATEGORIES: readonly string[] = ["parse_error"];

/**
 * Ox is the canonical engine (ARCHITECTURE.md §7). Oga is a parity check, and
 * its output is not what the expectations were recorded from.
 */
const CANONICAL_XML_ENGINE = "Plurimath::XmlEngine::OxEngine";

export interface PayloadRecord {
  /** Relative to the testsuite's `corpus/`, e.g. `asciimath/frac.yaml`. */
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
}

export interface PinProvenance {
  readonly schema: string;
  readonly committable: boolean;
  readonly xmlEngine: string;
  readonly oracleVersion: string;
  readonly oracleCommit: string;
  readonly payloads: readonly PayloadRecord[];
}

export interface PinnedCase {
  readonly id: string;
  readonly group: string;
  readonly input: string;
  readonly inputFormat: string;
  readonly preprocessed: string;
  /**
   * The rendered bytes, per target format — and **only** the targets that
   * rendered. A `cases/1` case has one entry per declared target, because that
   * schema cannot record anything else. A `cases/2` case may leave a target out
   * of this map and name it in `refusals` instead.
   */
  readonly expected: ReadonlyMap<string, string>;
  /**
   * The targets the gem refused to render this case to, mapped to the error
   * category it refused with (`parse_error`). Always empty for a `cases/1`
   * case, so a consumer that only reads `expected` keeps working unchanged.
   *
   * `expected` and this together always name exactly the payload's `targets` —
   * enforced by `assertTargetCoverage`, because a consumer iterating `expected`
   * alone would otherwise skip a refusing target and report parity it never
   * checked.
   */
  readonly refusals: ReadonlyMap<string, string>;
  readonly parseTree: YamlValue;
  /** The gem's serialization of the formula; `model-builder` rebuilds it. */
  readonly model: YamlValue;
}

export interface PinnedPayload {
  /** Relative to the testsuite's `corpus/`. */
  readonly path: string;
  readonly group: string;
  readonly inputFormat: string;
  readonly targets: readonly string[];
  readonly cases: readonly PinnedCase[];
}

/** One input the gem refuses, and where it refused it. */
export interface PinnedRejection {
  readonly id: string;
  readonly group: string;
  readonly input: string;
  readonly inputFormat: string;
  /** `index` is an offset into THIS, not into `input`. */
  readonly preprocessed: string;
  readonly category: string;
  /** Absent when the failure did not come from the grammar. */
  readonly index: number | undefined;
}

export interface PinnedRejectionPayload {
  readonly path: string;
  readonly group: string;
  readonly inputFormat: string;
  readonly cases: readonly PinnedRejection[];
}

/**
 * What a versioned call case invoked, beyond a plain parse-then-render. `method`
 * names the kind of call (see `CALL_METHODS`). Formatter arguments retain the
 * schema's free-form keyword mapping; UnitsML arguments are restricted to
 * the measured `{ xml: true }` shape in version 2.
 */
export interface PinnedCall {
  readonly method: string;
  /**
   * The gem's own keyword names. The reader validates the version-specific
   * UnitsML shape; formatter consumers narrow their free-form mapping.
   */
  readonly args: YamlValue;
}

/**
 * One case from a versioned calls payload: structurally `PinnedCase` plus `call`,
 * because a call case is a render case under something other than default
 * options, and every other field means what it means there (see `PinnedCase`
 * for `expected`/`refusals`).
 */
export interface PinnedCallCase {
  readonly id: string;
  readonly group: string;
  readonly input: string;
  readonly inputFormat: string;
  readonly preprocessed: string;
  readonly call: PinnedCall;
  readonly expected: ReadonlyMap<string, string>;
  readonly refusals: ReadonlyMap<string, string>;
  readonly parseTree: YamlValue;
  readonly model: YamlValue;
}

export interface PinnedCallsPayload {
  readonly path: string;
  readonly group: string;
  readonly inputFormat: string;
  readonly targets: readonly string[];
  readonly cases: readonly PinnedCallCase[];
}

export interface PinnedCorpus {
  readonly root: string;
  readonly provenance: PinProvenance;
  readonly payloads: readonly PinnedPayload[];
  readonly cases: readonly PinnedCase[];
  /** Rejection payloads, kept apart because they have no rendering at all. */
  readonly rejectionPayloads: readonly PinnedRejectionPayload[];
  readonly rejections: readonly PinnedRejection[];
  /** Versioned calls payloads, kept apart because they carry a `call` no other kind has. */
  readonly callsPayloads: readonly PinnedCallsPayload[];
  readonly calls: readonly PinnedCallCase[];
  /**
   * Payloads in a `PENDING_READER_FORMATS` directory: byte-verified against
   * the provenance, not parsed.
   */
  readonly pendingPayloads: readonly PayloadRecord[];
}

type Mapping = { readonly [key: string]: YamlValue };

function describeValue(value: YamlValue): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "a sequence";
  if (typeof value === "object") return "a mapping";
  return `${typeof value} ${JSON.stringify(value)}`;
}

function asMapping(value: YamlValue, where: string): Mapping {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${where}: expected a mapping, found ${describeValue(value)}`);
  }
  return value as Mapping;
}

function requiredString(map: Mapping, key: string, where: string): string {
  const value = map[key];
  if (typeof value !== "string" || value === "") {
    throw new Error(
      `${where}: "${key}" must be a non-empty string, found ${describeValue(value ?? null)}`,
    );
  }
  return value;
}

/**
 * A string field the shared schemas declare as a plain `"type": "string"` with
 * no constraint on its length, so `""` is a value the corpus is allowed to
 * carry and this reader must not treat as damage.
 *
 * Only `preprocessed` is read through this, in both the case reader and the
 * rejection reader, because both upstream schemas declare it the same way
 * (`schema/cases.json`, `schema/cases2.json`, `schema/rejections.json`).
 * Preprocessing can legitimately consume the whole input: LaTeX's pass strips
 * whitespace, so `latex-whitespace-only` records `input: "   "` with
 * `preprocessed: ""`.
 *
 * Every other string field this reader takes is barred from `""` upstream and
 * stays on `requiredString`, so an empty one there still stops the load — but
 * by four different constructs, only one of which is `minLength`. Read off the
 * pinned schemas: `input` and `description` carry `minLength: 1`; `id` and `group`
 * carry `$defs/slug`, which is the pattern `^[a-z0-9]+(-[a-z0-9]+)*$`;
 * `input_format` carries `$defs/input_format`, an `enum`; and `schema` carries
 * a `pattern` in `cases.json` and `cases2.json` and a `const` in
 * `rejections.json`. `expected.<target>.output` in `cases2.json` is the one
 * other string with no length constraint; it is read elsewhere, and whether an
 * empty render is legal there is a separate question from this one.
 *
 * The distinction is not cosmetic. `loadPinnedCorpus` throws before it returns
 * anything, so reading this field as non-empty did not fail one case: it
 * rejected the entire pin and took every corpus-driven suite in the repository
 * down with it.
 */
function requiredPossiblyEmptyString(map: Mapping, key: string, where: string): string {
  const value = map[key];
  if (typeof value !== "string") {
    throw new Error(`${where}: "${key}" must be a string, found ${describeValue(value ?? null)}`);
  }
  return value;
}

function requiredBoolean(map: Mapping, key: string, where: string): boolean {
  const value = map[key];
  if (typeof value !== "boolean") {
    throw new Error(`${where}: "${key}" must be a boolean, found ${describeValue(value ?? null)}`);
  }
  return value;
}

function requiredInteger(map: Mapping, key: string, where: string): number {
  const value = map[key];
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`${where}: "${key}" must be an integer, found ${describeValue(value ?? null)}`);
  }
  return value;
}

function requiredSequence(map: Mapping, key: string, where: string): readonly YamlValue[] {
  const value = map[key];
  if (!Array.isArray(value)) {
    throw new Error(`${where}: "${key}" must be a sequence, found ${describeValue(value ?? null)}`);
  }
  return value;
}

function requiredPresent(map: Mapping, key: string, where: string): YamlValue {
  if (!(key in map)) throw new Error(`${where}: "${key}" is missing`);
  return map[key] ?? null;
}

/**
 * The message every "there are no cases here" path ends at. Naming the command
 * matters more than the diagnosis: the usual cause is a plain `git clone`.
 */
function submoduleError(root: string, detail: string): Error {
  return new Error(
    `The pinned corpus is not readable at ${root}: ${detail}\n` +
      `The shared conformance cases live in the ${PIN_RELATIVE_PATH} submodule, ` +
      "which this checkout has not initialised.\n" +
      `Run: ${SUBMODULE_FIX}`,
  );
}

/** Every `*.yaml` under `corpus/`, relative to it, POSIX-separated and sorted. */
function payloadFilesOnDisk(corpusDirectory: string): readonly string[] {
  const found: string[] = [];
  const walk = (directory: string, prefix: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const child = join(directory, entry.name);
      // A symbolic link is refused outright rather than skipped: `readdirSync`
      // does not report a linked directory as a directory, so skipping it
      // would hide every file behind it from the unrecorded-file check.
      if (entry.isSymbolicLink()) {
        throw new Error(
          `${child}: a symbolic link in the pinned corpus; the pin must hold real files.`,
        );
      }
      if (entry.isDirectory()) walk(child, `${prefix}${entry.name}/`);
      else if (entry.name.endsWith(".yaml")) found.push(`${prefix}${entry.name}`);
    }
  };
  walk(corpusDirectory, "");
  return found.sort();
}

/**
 * The checkout itself must be a real directory, and so must every directory
 * between `base` and it: every containment check below is relative to `root`,
 * so a symlinked submodule path, or a symlinked `submodules/` above it, would
 * move the whole pin elsewhere while each check still passed. Components
 * above `base` are not checked, so a repository under a symlinked home
 * directory still loads.
 */
function assertNoSymbolicLinkToRoot(root: string, base: string): void {
  const below = relative(base, root);
  if (below === "" || below === ".." || below.startsWith(`..${sep}`) || isAbsolute(below)) {
    throw new Error(`${root} is not below ${base}; pass the directory it is checked from.`);
  }
  let current = base;
  for (const segment of below.split(sep)) {
    current = join(current, segment);
    if (isSymbolicLink(current)) {
      const detail =
        current === root
          ? `${root} is a symbolic link, not the submodule checkout`
          : `${current} is a symbolic link above the submodule checkout ${root}`;
      throw submoduleError(root, detail);
    }
  }
}

function readProvenance(root: string, base: string): PinProvenance {
  assertNoSymbolicLinkToRoot(root, base);
  const path = join(root, "corpus", "provenance.yaml");
  if (!existsSync(path)) {
    const detail = existsSync(root)
      ? `${path} does not exist (the directory is present but empty)`
      : "the directory does not exist";
    throw submoduleError(root, detail);
  }

  const document = asMapping(parseYaml(readFileSync(path, "utf8")), path);
  const schema = requiredString(document, "schema", path);
  if (schema !== PROVENANCE_SCHEMA) {
    throw new Error(
      `${path}: schema is "${schema}", this reader knows "${PROVENANCE_SCHEMA}". ` +
        "Move the pin to a commit this reader understands, or teach it the new schema.",
    );
  }

  if (!requiredBoolean(document, "committable", path)) {
    const warnings = requiredSequence(document, "warnings", path);
    throw new Error(
      `${path}: the pin is marked committable: false — it was not generated the ` +
        "canonical way (ARCHITECTURE.md §7), so its expectations are not evidence.\n" +
        `Warnings recorded in the pin: ${warnings.map((entry) => String(entry)).join("; ") || "(none)"}\n` +
        `Move ${PIN_RELATIVE_PATH} to a commit whose corpus/provenance.yaml says committable: true.`,
    );
  }

  const xmlEngine = requiredString(document, "xml_engine", path);
  if (xmlEngine !== CANONICAL_XML_ENGINE) {
    throw new Error(
      `${path}: generated with ${xmlEngine}, not ${CANONICAL_XML_ENGINE}. ` +
        "Ox is the canonical engine (ARCHITECTURE.md §7); Oga output is a parity " +
        `check, not the recorded expectation. Move ${PIN_RELATIVE_PATH} to an Ox-generated commit.`,
    );
  }

  verifyGeneratorInputs(root, path, document);

  const oracle = asMapping(requiredPresent(document, "oracle", path), `${path} oracle`);
  const entries = requiredSequence(document, "payloads", path);
  if (entries.length === 0) {
    throw new Error(`${path}: "payloads" is empty; the pin records no corpus files.`);
  }

  // The schema requires unique items; a path listed twice would be read, and
  // counted, twice.
  const seen = new Set<string>();
  const payloads = entries.map((entry, index) => {
    const where = `${path} payloads[${index}]`;
    const record = asMapping(entry, where);
    const payloadPath = requiredString(record, "path", where);
    if (seen.has(payloadPath)) throw new Error(`${where}: "${payloadPath}" is listed twice.`);
    seen.add(payloadPath);
    return {
      path: payloadPath,
      sha256: requiredString(record, "sha256", where),
      bytes: requiredInteger(record, "bytes", where),
    };
  });

  return {
    schema,
    committable: true,
    xmlEngine,
    oracleVersion: requiredString(oracle, "version", `${path} oracle`),
    oracleCommit: requiredString(oracle, "commit", `${path} oracle`),
    payloads,
  };
}

/**
 * A provenance path must be a plain relative path: no leading `/`, no `\\`,
 * and no empty, `.` or `..` segment. Stricter than the testsuite schema's
 * pattern on purpose; every path the pin records meets it.
 */
function assertPlainRelativePath(path: string, where: string): void {
  if (
    path.startsWith("/") ||
    path.includes("\\") ||
    path.split("/").some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    throw new Error(`${where}: path "${path}" is not a plain relative path.`);
  }
}

/**
 * Resolves a provenance path under `root` (the testsuite checkout) and
 * refuses anything that could point outside it: a symbolic link at ANY
 * component below `root` (so a symlinked `corpus/` or `scripts/seeds/` is
 * refused as well as a symlinked file), or a real path that leaves `root`.
 * `prefix` is the fixed directory the path is relative to (`corpus` for a
 * payload), and is checked the same way. Returns the path even when nothing
 * is there, so each caller reports a missing file in its own words.
 */
function pinFile(root: string, relative: string, where: string, prefix = ""): string {
  assertPlainRelativePath(relative, where);
  const segments = [...(prefix === "" ? [] : prefix.split("/")), ...relative.split("/")];
  let current = root;
  for (const segment of segments) {
    current = join(current, segment);
    if (!existsSync(current) && !isSymbolicLink(current)) return join(root, ...segments);
    if (isSymbolicLink(current)) {
      throw new Error(
        `${current}: ${where} passes through a symbolic link; the pin must hold real files.`,
      );
    }
  }
  const realRoot = realpathSync(root);
  const real = realpathSync(current);
  if (!real.startsWith(`${realRoot}${sep}`)) {
    throw new Error(`${current}: ${where} resolves to ${real}, outside ${realRoot}.`);
  }
  return current;
}

function isSymbolicLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * `generator.inputs` lists the data files the generator read besides itself
 * (the MathML and OMML seed lists), each with its sha256 and byte count,
 * relative to the testsuite's root. Required, and may be empty. Every entry is
 * checked against the file in the pinned checkout, exactly as a payload is: an
 * edited seed means the payloads it produced are no longer vouched for.
 */
function verifyGeneratorInputs(root: string, path: string, document: Mapping): void {
  const where = `${path} generator`;
  const generator = asMapping(requiredPresent(document, "generator", path), where);
  // The generator itself, which neither reader checked before `/3`: the
  // payloads are only as trustworthy as the script that wrote them, and an
  // input list verified against a generator nobody checked vouches for little.
  const generatorPath = requiredString(generator, "path", where);
  assertPlainRelativePath(generatorPath, `${where}.path`);
  const generatorSha256 = requiredString(generator, "sha256", where);
  const generatorFile = pinFile(root, generatorPath, where);
  if (!existsSync(generatorFile)) {
    throw new Error(
      `${generatorFile}: the generator provenance names is not on disk. Restore it with ` +
        `\`git -C ${PIN_RELATIVE_PATH} checkout .\`.`,
    );
  }
  const generatorDigest = createHash("sha256").update(readFileSync(generatorFile)).digest("hex");
  if (generatorDigest !== generatorSha256) {
    throw new Error(
      `${generatorFile}: sha256 ${generatorDigest}, provenance records ${generatorSha256}. ` +
        "The pinned checkout has been edited in place; restore it with " +
        `\`git -C ${PIN_RELATIVE_PATH} checkout .\`.`,
    );
  }
  const inputs = requiredSequence(generator, "inputs", where);
  const seen = new Set<string>();
  const records = inputs.map((entry, index): PayloadRecord => {
    const at = `${where}.inputs[${index}]`;
    const record = asMapping(entry, at);
    const inputPath = requiredString(record, "path", at);
    assertPlainRelativePath(inputPath, at);
    if (seen.has(inputPath)) throw new Error(`${at}: "${inputPath}" is listed twice.`);
    seen.add(inputPath);
    return {
      path: inputPath,
      sha256: requiredString(record, "sha256", at),
      bytes: requiredInteger(record, "bytes", at),
    };
  });
  // Shape first, then the files: a malformed entry is reported as such rather
  // than as a digest mismatch on an earlier one.
  for (const record of records) {
    const file = pinFile(root, record.path, `${where}.inputs`);
    if (!existsSync(file)) {
      throw new Error(
        `${file}: listed in generator.inputs but not on disk. Restore it with ` +
          `\`git -C ${PIN_RELATIVE_PATH} checkout .\`.`,
      );
    }
    verifyPayloadBytes(file, record);
  }
}

function verifyPayloadBytes(path: string, record: PayloadRecord): string {
  const bytes = readFileSync(path);
  if (bytes.length !== record.bytes) {
    throw new Error(
      `${path}: ${bytes.length} bytes on disk, provenance records ${record.bytes}. ` +
        "The pinned corpus has been edited in place; restore it with " +
        `\`git -C ${PIN_RELATIVE_PATH} checkout .\`.`,
    );
  }
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== record.sha256) {
    throw new Error(
      `${path}: sha256 ${digest}, provenance records ${record.sha256}. ` +
        "The pinned corpus has been edited in place; restore it with " +
        `\`git -C ${PIN_RELATIVE_PATH} checkout .\`.`,
    );
  }
  return bytes.toString("utf8");
}

/**
 * Input formats whose corpus directories this port does not read yet. None
 * is pending now: the MathML and OMML payloads plurimath-testsuite#21 added
 * are read. The list stays so a format whose reader has not landed has
 * somewhere to be named: its bytes are still checked against the provenance,
 * so the pin stays fully vouched for, and only its contents are not loaded.
 * Adding a format here is how its payloads stop being loaded; removing it is
 * how its reader starts consuming them.
 */
export const PENDING_READER_FORMATS: readonly string[] = [];

/** Whether a payload path (relative to `corpus/`) is in a pending format's directory. */
export function isPendingReaderPayload(path: string): boolean {
  const format = path.split("/")[0];
  return format !== undefined && path.includes("/") && PENDING_READER_FORMATS.includes(format);
}

function verifyPendingPayload(root: string, record: PayloadRecord): void {
  const path = pinFile(root, record.path, "a provenance payload path", "corpus");
  if (!existsSync(path)) {
    throw submoduleError(root, `${path} is listed in corpus/provenance.yaml but is not on disk`);
  }
  verifyPayloadBytes(path, record);
}

/**
 * Reads a payload's bytes and identifies its kind. Every payload is verified
 * against the provenance first, whatever kind it turns out to be: an unknown
 * kind must fail because nothing vouched for it, not because it parsed oddly.
 */
function readPayloadDocument(
  root: string,
  record: PayloadRecord,
): { path: string; document: Mapping; schema: string } {
  const path = pinFile(root, record.path, "a provenance payload path", "corpus");
  if (!existsSync(path)) {
    throw submoduleError(root, `${path} is listed in corpus/provenance.yaml but is not on disk`);
  }
  const text = verifyPayloadBytes(path, record);
  const document = asMapping(parseYaml(text), path);
  return { path, document, schema: requiredString(document, "schema", path) };
}

/** Which shape a payload's `expected` entries take; see `CASE_SCHEMA_PATTERN`. */
type CaseSchemaVersion = 1 | 2;

/** What one target did with one case: it rendered, or it refused. */
type Outcome = { readonly rendered: string } | { readonly category: string };

/**
 * Reads one entry of a case's `expected`.
 *
 * `cases/1` writes the rendered bytes at this position and has no way to say
 * anything else. `cases/2` writes a mapping carrying exactly one of `output`
 * and `error` — "exactly one" being the point, so a mapping with both keys, or
 * with neither, is a third state the schema refuses to let exist and so does
 * this. An empty `output` is legal: a render that produced no bytes is still a
 * render, and `cases/1` accepted one here too.
 */
function readOutcome(value: YamlValue, version: CaseSchemaVersion, where: string): Outcome {
  if (version === 1) {
    if (typeof value !== "string") {
      throw new Error(`${where}: must be a string, found ${describeValue(value)}`);
    }
    return { rendered: value };
  }

  const outcome = asMapping(value, where);
  const keys = Object.keys(outcome);
  const kind = keys.length === 1 ? keys[0] : undefined;
  if (kind !== "output" && kind !== "error") {
    throw new Error(
      `${where}: an outcome is exactly one of {output: ...} and ` +
        `{error: {category: ...}}, found {${keys.join(", ")}}`,
    );
  }

  if (kind === "output") {
    const output = outcome.output;
    if (typeof output !== "string") {
      throw new Error(
        `${where}: "output" must be a string, found ${describeValue(output ?? null)}`,
      );
    }
    return { rendered: output };
  }

  const error = asMapping(requiredPresent(outcome, "error", where), `${where} error`);
  const errorKeys = Object.keys(error);
  if (errorKeys.length !== 1 || errorKeys[0] !== "category") {
    throw new Error(
      `${where}: "error" carries "category" and nothing else, found {${errorKeys.join(", ")}}. ` +
        "There is no offset here as there is on a rejection: the input already " +
        "parsed, so no position in it describes a render that failed downstream.",
    );
  }
  const category = requiredString(error, "category", `${where} error`);
  if (!ERROR_CATEGORIES.includes(category)) {
    throw new Error(
      `${where}: error.category is "${category}", this reader knows ` +
        `${ERROR_CATEGORIES.map((known) => `"${known}"`).join(", ")}.`,
    );
  }
  return { category };
}

/**
 * The gate that makes a rendered-only `expected` safe to iterate.
 *
 * `targets` is declared once for the whole group, and the union of what
 * rendered and what refused is exactly that list — the same cross-field rule
 * the testsuite's own validator applies (`scripts/validate.rb`,
 * `target_coverage_errors`), restated here because this reader splits one
 * payload field across two maps. A target in neither map is a target every
 * consumer silently skips; a target in one of them that the group never
 * declared is an expectation nothing asked for. Both fail here rather than
 * downstream, where the symptom is a parity suite reporting green on a target
 * it never looked at.
 */
function assertTargetCoverage(
  at: string,
  targets: readonly string[],
  expected: ReadonlyMap<string, string>,
  refusals: ReadonlyMap<string, string>,
): void {
  const covered = new Set([...expected.keys(), ...refusals.keys()]);
  const declared = new Set(targets);
  const missing = targets.filter((target) => !covered.has(target));
  const undeclared = [...covered].filter((target) => !declared.has(target));
  if (missing.length === 0 && undeclared.length === 0) return;

  const complaints: string[] = [];
  if (missing.length > 0) {
    const named = missing.map((target) => `expected.${target}`).join(", ");
    complaints.push(`${named} ${missing.length === 1 ? "is" : "are"} missing`);
  }
  if (undeclared.length > 0) {
    const named = undeclared.map((target) => `expected.${target}`).join(", ");
    complaints.push(`${named} ${undeclared.length === 1 ? "is" : "are"} not a declared target`);
  }
  throw new Error(
    `${at}: ${complaints.join("; ")}. The payload declares targets ` +
      `${targets.join(", ")}; every case must carry an outcome for each of ` +
      "them and for nothing else.",
  );
}

function readPayload(
  record: PayloadRecord,
  document: Mapping,
  path: string,
  schema: CaseSchema,
): PinnedPayload {
  const version = schema.version;
  // A payload without a group is a payload nothing can name in a failure
  // message, so it fails here rather than being loaded as an unnamed pile.
  const group = requiredString(document, "group", path);
  const stem = record.path.slice(record.path.lastIndexOf("/") + 1).replace(/\.yaml$/, "");
  if (group !== stem) {
    throw new Error(`${path}: group is "${group}" but the file is named "${stem}.yaml".`);
  }

  // The input format is stated twice — in the schema's middle segment and in
  // this field — and the testsuite reconciles them (`scripts/validate.rb`,
  // `input_format_errors`). Restated here because this port dispatches on the
  // field: `parseableCases` selects the cases a PARSER may run, so a `latex`
  // payload whose `input_format` said `asciimath` would feed LaTeX source to
  // `parseAsciimath` and fail as though the parser were broken.
  const inputFormat = requiredString(document, "input_format", path);
  if (inputFormat !== schema.inputFormat) {
    throw new Error(
      `${path}: input_format is "${inputFormat}" but the schema declares ` +
        `"${schema.inputFormat}" ("plurimath-corpus/${schema.inputFormat}/${version}").`,
    );
  }

  const targets = requiredSequence(document, "targets", path).map((target, index) => {
    if (typeof target !== "string" || target === "") {
      throw new Error(`${path}: targets[${index}] is not a format name`);
    }
    return target;
  });
  if (targets.length === 0) throw new Error(`${path}: "targets" is empty`);

  const entries = requiredSequence(document, "cases", path);
  if (entries.length === 0) throw new Error(`${path}: "cases" is empty; the group has no cases.`);

  const cases = entries.map((entry, index) => {
    const where = `${path} cases[${index}]`;
    const caseRecord = asMapping(entry, where);
    const id = requiredString(caseRecord, "id", where);
    const at = `${path} case ${id}`;
    const expectedMap = asMapping(requiredPresent(caseRecord, "expected", at), `${at} expected`);
    // Classified from the payload's OWN keys, not from `targets`: reading by
    // target would make a key the group never declared invisible, and the
    // coverage gate below can only be load-bearing if both directions of the
    // disagreement can reach it.
    const rendered = new Map<string, string>();
    const refused = new Map<string, string>();
    for (const target of Object.keys(expectedMap)) {
      const outcome = readOutcome(expectedMap[target] ?? null, version, `${at} expected.${target}`);
      if ("rendered" in outcome) rendered.set(target, outcome.rendered);
      else refused.set(target, outcome.category);
    }
    assertTargetCoverage(at, targets, rendered, refused);

    // Rebuilt in `targets` order, so iteration order comes from the group's
    // declaration rather than from the order Psych happened to write the keys.
    const expected = new Map<string, string>();
    const refusals = new Map<string, string>();
    for (const target of targets) {
      const output = rendered.get(target);
      if (output !== undefined) expected.set(target, output);
      const category = refused.get(target);
      if (category !== undefined) refusals.set(target, category);
    }

    // The third statement of the same fact, and the one every consumer reads:
    // `parseableCases` filters on the case's own `input_format`, so a case that
    // disagreed with its group would be routed by this field alone.
    const caseFormat = requiredString(caseRecord, "input_format", at);
    if (caseFormat !== inputFormat) {
      throw new Error(
        `${at}: input_format is "${caseFormat}" but its group declares "${inputFormat}".`,
      );
    }

    return {
      id,
      group,
      input: requiredString(caseRecord, "input", at),
      inputFormat: caseFormat,
      preprocessed: requiredPossiblyEmptyString(caseRecord, "preprocessed", at),
      expected,
      refusals,
      parseTree: requiredPresent(caseRecord, "parse_tree", at),
      model: asMapping(requiredPresent(caseRecord, "model", at), `${at} model`),
    };
  });

  return { path: record.path, group, inputFormat, targets, cases };
}

/**
 * A rejection payload: inputs the gem refuses. Kept a separate reader rather
 * than a branch inside `readPayload`, because the two shapes share only their
 * envelope — a rejection has no `targets`, no `expected`, no `parse_tree` and
 * no `model`, and every one of those is required on a case.
 */
function readRejectionPayload(
  record: PayloadRecord,
  document: Mapping,
  path: string,
): PinnedRejectionPayload {
  const group = requiredString(document, "group", path);
  const stem = record.path.slice(record.path.lastIndexOf("/") + 1).replace(/\.yaml$/, "");
  if (group !== stem) {
    throw new Error(`${path}: group is "${group}" but the file is named "${stem}.yaml".`);
  }
  const inputFormat = requiredString(document, "input_format", path);

  const entries = requiredSequence(document, "cases", path);
  if (entries.length === 0) throw new Error(`${path}: "cases" is empty`);

  const cases = entries.map((entry, index) => {
    const at = `${path} cases[${index}]`;
    const caseRecord = asMapping(entry, at);
    const error = asMapping(requiredPresent(caseRecord, "error", at), `${at} error`);
    const rawIndex = error.index;
    if (rawIndex !== undefined && (typeof rawIndex !== "number" || !Number.isInteger(rawIndex))) {
      throw new Error(`${at}: error.index must be an integer, found ${describeValue(rawIndex)}`);
    }
    return {
      id: requiredString(caseRecord, "id", at),
      group,
      input: requiredString(caseRecord, "input", at),
      inputFormat: requiredString(caseRecord, "input_format", at),
      preprocessed: requiredPossiblyEmptyString(caseRecord, "preprocessed", at),
      category: requiredString(error, "category", `${at} error`),
      index: typeof rawIndex === "number" ? rawIndex : undefined,
    };
  });

  return { path: record.path, group, inputFormat, cases };
}

/**
 * Reads a case's `call` field. `method` is checked against `CALL_METHODS`
 * rather than accepted as any string, for the same reason `ERROR_CATEGORIES`
 * is checked: a method this reader has not been taught is a shape nothing
 * here has agreed to interpret, so it stops the load instead of being handed
 * to a caller as though it meant something known.
 */
function readCall(value: YamlValue, where: string, schema: string): PinnedCall {
  const call = asMapping(value, where);
  const method = requiredString(call, "method", where);
  const methods = CALL_METHODS[schema] ?? [];
  if (!methods.includes(method)) {
    throw new Error(
      `${where}: call.method is "${method}", this reader knows ` +
        `${methods.map((known) => `"${known}"`).join(", ")}.`,
    );
  }
  const args = asMapping(requiredPresent(call, "args", where), `${where} args`);
  if (method === "unitsml" && (Object.keys(args).length !== 1 || args.xml !== true)) {
    throw new Error(`${where}: unitsml args must be exactly { xml: true }.`);
  }
  return { method, args };
}

/**
 * A versioned calls payload: a group of cases recording `Formula#to_<target>`
 * invoked with a non-default option. Its envelope and `expected` shape are
 * exactly `readPayload`'s `cases/2` handling — an outcome is a render or a
 * refusal, and `assertTargetCoverage` applies unchanged — with one addition,
 * `call`, which is what varies within one payload instead of the input's own
 * notation.
 */
function readCallsPayload(
  record: PayloadRecord,
  document: Mapping,
  path: string,
  schema: string,
): PinnedCallsPayload {
  const group = requiredString(document, "group", path);
  const stem = record.path.slice(record.path.lastIndexOf("/") + 1).replace(/\.yaml$/, "");
  if (group !== stem) {
    throw new Error(`${path}: group is "${group}" but the file is named "${stem}.yaml".`);
  }

  const inputFormat = requiredString(document, "input_format", path);

  const targets = requiredSequence(document, "targets", path).map((target, index) => {
    if (typeof target !== "string" || target === "") {
      throw new Error(`${path}: targets[${index}] is not a format name`);
    }
    return target;
  });
  if (targets.length === 0) throw new Error(`${path}: "targets" is empty`);

  const entries = requiredSequence(document, "cases", path);
  if (entries.length === 0) throw new Error(`${path}: "cases" is empty; the group has no cases.`);

  const cases = entries.map((entry, index) => {
    const where = `${path} cases[${index}]`;
    const caseRecord = asMapping(entry, where);
    const id = requiredString(caseRecord, "id", where);
    const at = `${path} case ${id}`;
    const expectedMap = asMapping(requiredPresent(caseRecord, "expected", at), `${at} expected`);
    const rendered = new Map<string, string>();
    const refused = new Map<string, string>();
    for (const target of Object.keys(expectedMap)) {
      const outcome = readOutcome(expectedMap[target] ?? null, 2, `${at} expected.${target}`);
      if ("rendered" in outcome) rendered.set(target, outcome.rendered);
      else refused.set(target, outcome.category);
    }
    assertTargetCoverage(at, targets, rendered, refused);

    const expected = new Map<string, string>();
    const refusals = new Map<string, string>();
    for (const target of targets) {
      const output = rendered.get(target);
      if (output !== undefined) expected.set(target, output);
      const category = refused.get(target);
      if (category !== undefined) refusals.set(target, category);
    }

    const caseFormat = requiredString(caseRecord, "input_format", at);
    if (caseFormat !== inputFormat) {
      throw new Error(
        `${at}: input_format is "${caseFormat}" but its group declares "${inputFormat}".`,
      );
    }

    return {
      id,
      group,
      input: requiredString(caseRecord, "input", at),
      inputFormat: caseFormat,
      preprocessed: requiredPossiblyEmptyString(caseRecord, "preprocessed", at),
      call: readCall(requiredPresent(caseRecord, "call", at), `${at} call`, schema),
      expected,
      refusals,
      parseTree: requiredPresent(caseRecord, "parse_tree", at),
      model: asMapping(requiredPresent(caseRecord, "model", at), `${at} model`),
    };
  });

  if (
    cases.some((entry) => entry.call.method === "unitsml") &&
    (targets.length !== 1 || targets[0] !== "mathml")
  ) {
    throw new Error(`${path}: unitsml calls must declare only the mathml target.`);
  }
  return { path: record.path, group, inputFormat, targets, cases };
}

/** One legacy corpus payload, read by the reader for its declared kind. */
export type CorpusPayload =
  | { readonly kind: "cases"; readonly payload: PinnedPayload }
  | { readonly kind: "rejections"; readonly payload: PinnedRejectionPayload }
  | { readonly kind: "calls"; readonly payload: PinnedCallsPayload };

/**
 * Reads one already-parsed legacy corpus payload (`plurimath-corpus/...`)
 * with the same per-kind readers `loadPinnedCorpus` uses, or returns
 * `undefined` for a schema that is not a legacy corpus kind. The caller owns
 * verifying the bytes: the stage replay (`test/replay/stage-pin.ts`) checks
 * them against the stage generation's provenance, not `corpus/provenance.yaml`.
 * `path` is the payload's file path; its stem must be the group.
 */
export function readCorpusPayload(path: string, document: YamlValue): CorpusPayload | undefined {
  const mapping = asMapping(document, path);
  const schema = requiredString(mapping, "schema", path);
  const record: PayloadRecord = { path, sha256: "", bytes: 0 };
  const caseSchema = readCaseSchema(schema);
  if (caseSchema !== undefined) {
    return { kind: "cases", payload: readPayload(record, mapping, path, caseSchema) };
  }
  if (schema === REJECTIONS_SCHEMA) {
    return { kind: "rejections", payload: readRejectionPayload(record, mapping, path) };
  }
  if (schema === CALLS_SCHEMA || schema === UNITSML_CALLS_SCHEMA) {
    return { kind: "calls", payload: readCallsPayload(record, mapping, path, schema) };
  }
  return undefined;
}

/**
 * Loads and verifies the whole pin. `root` is a parameter so the failure paths
 * can be proven against a scratch copy rather than argued from the code.
 * `base` is where the symbolic-link check starts: the repository root for the
 * real pin, and the parent of `root` by default for a scratch copy outside
 * the repository, so only the root itself is checked there unless a test
 * passes a higher base.
 */
export function loadPinnedCorpus(given: string = PINNED_CORPUS_ROOT, base?: string): PinnedCorpus {
  // `resolve` drops a trailing separator or `.` component without following
  // links: `lstat` of `link/` or `link/.` follows the link and would pass the
  // symbolic-link check below.
  const root = resolve(given);
  const underRepo = root.startsWith(`${REPO_ROOT}${sep}`);
  const provenance = readProvenance(
    root,
    base === undefined ? (underRepo ? REPO_ROOT : dirname(root)) : resolve(base),
  );
  const corpusDirectory = join(root, "corpus");

  const onDisk = payloadFilesOnDisk(corpusDirectory).filter((path) => path !== "provenance.yaml");
  const recorded = provenance.payloads.map((payload) => payload.path).sort();
  const unrecorded = onDisk.filter((path) => !recorded.includes(path));
  if (unrecorded.length > 0) {
    throw new Error(
      `${corpusDirectory}: ${unrecorded.join(", ")} ${unrecorded.length === 1 ? "is" : "are"} ` +
        "not listed in corpus/provenance.yaml, so nothing vouches for the bytes. " +
        "Regenerate the pin in plurimath-testsuite, or move the pin to a commit that lists them.",
    );
  }

  // Dispatch on the payload's declared kind. An unknown kind stops the load
  // rather than being skipped: a payload nothing understands is not a payload
  // that can be ignored, it is a pin this reader is too old to read.
  const payloads: PinnedPayload[] = [];
  const rejectionPayloads: PinnedRejectionPayload[] = [];
  const callsPayloads: PinnedCallsPayload[] = [];
  const pendingPayloads: PayloadRecord[] = [];
  for (const record of provenance.payloads) {
    if (isPendingReaderPayload(record.path)) {
      verifyPendingPayload(root, record);
      pendingPayloads.push(record);
      continue;
    }
    const { path, document, schema } = readPayloadDocument(root, record);
    const caseSchema = readCaseSchema(schema);
    if (caseSchema !== undefined) {
      payloads.push(readPayload(record, document, path, caseSchema));
    } else if (schema === REJECTIONS_SCHEMA) {
      rejectionPayloads.push(readRejectionPayload(record, document, path));
    } else if (schema === CALLS_SCHEMA || schema === UNITSML_CALLS_SCHEMA) {
      callsPayloads.push(readCallsPayload(record, document, path, schema));
    } else {
      throw new Error(
        `${path}: schema is "${schema}", this reader knows ` +
          `"plurimath-corpus/<input format>/1", "plurimath-corpus/<input format>/2" ` +
          `(input format one of ${CASE_INPUT_FORMATS.join(", ")}), "${REJECTIONS_SCHEMA}" and ` +
          `"${CALLS_SCHEMA}", "${UNITSML_CALLS_SCHEMA}".`,
      );
    }
  }
  if (payloads.length === 0) throw new Error(`${corpusDirectory}: no payloads were loaded.`);

  const cases: PinnedCase[] = [];
  const seen = new Map<string, string>();
  for (const payload of payloads) {
    for (const entry of payload.cases) {
      const previous = seen.get(entry.id);
      if (previous !== undefined) {
        throw new Error(`duplicate case id "${entry.id}" in ${previous} and ${payload.path}`);
      }
      seen.set(entry.id, payload.path);
      cases.push(entry);
    }
  }
  if (cases.length === 0) {
    throw new Error(
      `${corpusDirectory}: ${payloads.length} payloads loaded, but no cases in them.`,
    );
  }

  const rejections: PinnedRejection[] = [];
  for (const payload of rejectionPayloads) {
    for (const entry of payload.cases) {
      const previous = seen.get(entry.id);
      if (previous !== undefined) {
        throw new Error(`duplicate case id "${entry.id}" in ${previous} and ${payload.path}`);
      }
      seen.set(entry.id, payload.path);
      rejections.push(entry);
    }
  }

  const calls: PinnedCallCase[] = [];
  for (const payload of callsPayloads) {
    for (const entry of payload.cases) {
      const previous = seen.get(entry.id);
      if (previous !== undefined) {
        throw new Error(`duplicate case id "${entry.id}" in ${previous} and ${payload.path}`);
      }
      seen.set(entry.id, payload.path);
      calls.push(entry);
    }
  }

  return {
    root,
    provenance,
    payloads,
    cases,
    rejectionPayloads,
    rejections,
    callsPayloads,
    calls,
    pendingPayloads,
  };
}

/**
 * The submodule paths `.gitmodules` declares, as **git** reads them.
 *
 * `PIN_RELATIVE_PATH` is a hardcoded string, and so are the copies in
 * `scripts/gate-oracle.rb` and `scripts/generate-corpus.rb`. Nothing made them
 * agree with the file they all claim to come from: a submodule moved in
 * `.gitmodules` would leave three constants pointing at a path git no longer
 * knows, and the reader's own "run `git submodule update --init`" advice
 * naming the wrong directory.
 *
 * This asks git rather than parsing the file. An earlier version hand-parsed
 * git-config syntax, on the reasoning that the check should not need a git
 * binary — which was wrong twice over. The corpus *is* a git submodule, so a
 * checkout without git has no corpus to check and fails long before this. And
 * the hand parser was wrong in the one direction that matters: a line
 * continuation (`path = foo\` then `EVIL`) reads as `fooEVIL` to git and as
 * `foo` to the parser, so `.gitmodules` could point git elsewhere while this
 * gate confirmed the expected path. Unknown escapes and unterminated quotes
 * make git reject the file outright, and the parser normalised both into the
 * expected value.
 *
 * Only `submodule.<name>.path` counts. A `path` key in another section, or in
 * a `[submodule]` with no subsection, declares no submodule — git does not
 * report either, and neither does this.
 *
 * `root` is a parameter for the same reason it is one on `loadPinnedCorpus`:
 * so the failure paths can be shown against a scratch copy rather than argued
 * from the code.
 */
export function declaredSubmodulePaths(root: string = REPO_ROOT): readonly string[] {
  const path = join(root, ".gitmodules");
  if (!existsSync(path)) {
    throw new Error(`${path} does not exist, so nothing declares where the corpus pin lives.`);
  }
  // `--null` frames each record as `key\nvalue\0` — or just `key\0` where the
  // key carries no value. Without it the records are newline-separated, and a
  // path containing a newline — legal, and what `path = "a\nEVIL"` produces —
  // splits into two apparent paths, one of which is the expected one. That is
  // the same "git and this gate disagree about where the submodule is" failure
  // the hand parser had, moved into the transport.
  const result = spawnSync(
    "git",
    ["config", "--file", path, "--null", "--get-regexp", String.raw`^submodule\..+\.path$`],
    { encoding: "utf8" },
  );
  if (result.error !== undefined) {
    throw new Error(`could not run git to read ${path}: ${result.error.message}`);
  }
  // git exits 1 when the pattern matches nothing, which is a legitimate answer.
  // Anything else means git refused the file, and a `.gitmodules` git will not
  // read is a broken submodule however this gate feels about it.
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(
      `${path}: git could not read it (exit ${result.status}). ${result.stderr.trim()}`,
    );
  }
  // A key cannot contain a newline, so the first one ends it; everything after
  // is the value, newlines and all.
  const paths = result.stdout
    .split("\0")
    .filter((record) => record !== "")
    .map((record) => {
      const separator = record.indexOf("\n");
      return separator === -1 ? "" : record.slice(separator + 1);
    });
  if (paths.length === 0) {
    throw new Error(
      `${path} declares no submodule paths; it was expected to declare at least one.`,
    );
  }
  return paths;
}

/**
 * Runs git, and turns "git could not be run at all" into its own failure.
 *
 * `spawnSync` reports a missing or unexecutable binary through `error`, leaving
 * `status` as `null` — and `null !== 0`, so a plain status check reports the
 * *repository* as broken when the truth is that git is absent. That is the same
 * class of misdiagnosis this whole gate exists to prevent: advice that sends a
 * reader to fix the thing that is not wrong.
 */
function runGit(cwd: string, args: readonly string[]): SpawnSyncReturns<string> {
  const result = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
  if (result.error !== undefined) {
    throw new Error(`could not run git in ${cwd}: ${result.error.message}`);
  }
  return result;
}

/** git's own account of a failure, which is more use than the exit code alone. */
function detail(result: SpawnSyncReturns<string>): string {
  const stderr = result.stderr.trim();
  const exit = ` (git exited ${result.status})`;
  return stderr === "" ? exit : `${exit}: ${stderr}`;
}

/** What git records for the pin, and what the checkout is actually at. */
export interface SubmodulePin {
  /** The superproject index entry's mode; `160000` is a gitlink. */
  readonly mode: string;
  /** The commit the superproject pins the submodule to. */
  readonly indexCommit: string;
  /** The commit the submodule working tree is checked out at. */
  readonly headCommit: string;
}

/**
 * The pin as **git** records it: the gitlink in the superproject index, and the
 * commit the nested checkout is on.
 *
 * `.gitmodules` maps a name to a path. It says nothing about which commit is
 * pinned, or whether the submodule is initialised at all — so a plain directory
 * holding a copied corpus satisfies every other check here while git considers
 * the submodule uninitialised. Worse, a checkout left on the wrong commit
 * passes silently whenever the payload bytes happen to match, which is exactly
 * the case for a submodule commit that touched only its README.
 *
 * The corpus is only reproducible because it comes from a known commit, so that
 * commit is the thing worth asserting.
 */
export function pinnedSubmoduleCommit(
  root: string = REPO_ROOT,
  relative: string = PIN_RELATIVE_PATH,
): SubmodulePin {
  const staged = runGit(root, ["ls-files", "--stage", "-z", "--", relative]);
  if (staged.status !== 0) {
    throw new Error(`${root}: git could not read the index${detail(staged)}.`);
  }
  // `<mode> <object> <stage>\t<path>\0`. `ls-files` is recursive: asking about
  // `pin` also reports `pin/child`, so taking the first record would accept a
  // *descendant* gitlink as though it were the declared path.
  const records = staged.stdout.split("\0").filter((entry) => entry !== "");
  if (records.length === 0) {
    throw submoduleError(join(root, relative), `${relative} is not in the index of ${root}`);
  }
  if (records.length > 1) {
    throw new Error(
      `${root}: ${relative} covers ${records.length} index entries, so it is a directory of ` +
        "tracked files rather than a single gitlink.",
    );
  }
  // Object IDs are 40 hex characters under SHA-1 and 64 under SHA-256.
  const fields = /^(\d+) ([0-9a-f]{40}|[0-9a-f]{64}) \d+\t([\s\S]*)$/.exec(records[0] as string);
  if (fields?.[1] === undefined || fields[2] === undefined) {
    throw new Error(`${root}: could not read the index entry for ${relative}: ${records[0]}`);
  }
  if (fields[3] !== relative) {
    throw new Error(
      `${root}: asked the index about ${relative} and it answered about ${fields[3]}.`,
    );
  }

  const nested = join(root, relative);
  // `rev-parse HEAD` succeeds in a bare repository too, so it cannot on its own
  // distinguish an initialised submodule from a bare clone sitting at the right
  // commit next to a copied corpus.
  const worktree = runGit(nested, ["rev-parse", "--is-inside-work-tree"]);
  if (worktree.status !== 0 || worktree.stdout.trim() !== "true") {
    throw submoduleError(
      nested,
      `it is not a git working tree (a bare repository, or not a repo)${detail(worktree)}`,
    );
  }

  const head = runGit(nested, ["rev-parse", "HEAD"]);
  if (head.status !== 0) {
    throw submoduleError(nested, `HEAD is unreadable${detail(head)}`);
  }

  return { mode: fields[1], indexCommit: fields[2], headCommit: head.stdout.trim() };
}

export interface Exclusion {
  readonly id: string;
  readonly group: string;
  readonly input: string;
  readonly inputFormat: string;
  readonly feature: string;
  readonly matched: string;
  /**
   * Whether the gem raises on this input, measured by the generator rather
   * than described in prose. It is what makes textual matching necessary for
   * some deferred cases and not others, and it is checkable — see
   * `local-corpus.spec.ts`.
   */
  readonly raises: boolean;
  readonly reason: string;
}

/**
 * The cases this port withholds because they use a deferred construct
 * (ARCHITECTURE.md §5). Unlike the cases, this file is **not** shared: it
 * encodes this port's roadmap, so it stays here and is read from here.
 */
export function readExclusions(
  path: string = join(REPO_ROOT, "corpus", "exclusions.yaml"),
): readonly Exclusion[] {
  if (!existsSync(path))
    throw new Error(`${path} is missing; it is generated into this repository`);
  const document = asMapping(parseYaml(readFileSync(path, "utf8")), path);
  return requiredSequence(document, "excluded", path).map((entry, index) => {
    const where = `${path} excluded[${index}]`;
    const record = asMapping(entry, where);
    return {
      id: requiredString(record, "id", where),
      group: requiredString(record, "group", where),
      input: requiredString(record, "input", where),
      inputFormat: requiredString(record, "input_format", where),
      feature: requiredString(record, "feature", where),
      matched: requiredString(record, "matched", where),
      raises: requiredBoolean(record, "raises", where),
      reason: requiredString(record, "reason", where),
    };
  });
}

export interface LocalPayloadManifest {
  /** Relative to `corpus/`, e.g. `census.manifest.yaml`. */
  readonly manifestPath: string;
  /** Relative to `corpus/`, e.g. `census.yaml`. */
  readonly payloadPath: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly document: YamlValue;
}

/**
 * Loads the sidecar manifests this repository owns directly and verifies that
 * each recorded payload exists and still matches the recorded bytes and sha256.
 * `root` is the `corpus/` directory itself, so scratch copies can be checked
 * without recreating a whole repository checkout.
 */
export function loadLocalPayloadManifests(
  root: string = LOCAL_CORPUS_ROOT,
): readonly LocalPayloadManifest[] {
  if (!existsSync(root))
    throw new Error(`${root} is missing; it is generated into this repository`);

  const manifestPaths = payloadFilesOnDisk(root).filter((path) => path.endsWith(".manifest.yaml"));
  if (manifestPaths.length === 0) throw new Error(`${root}: no *.manifest.yaml files were found.`);

  return manifestPaths.map((relativePath) => {
    const path = join(root, ...relativePath.split("/"));
    const document = asMapping(parseYaml(readFileSync(path, "utf8")), path);
    const schema = requiredString(document, "schema", path);
    if (schema !== MANIFEST_SCHEMA) {
      throw new Error(`${path}: schema is "${schema}", this reader knows "${MANIFEST_SCHEMA}".`);
    }

    const payload = asMapping(requiredPresent(document, "payload", path), `${path} payload`);
    const payloadRecord = {
      path: requiredString(payload, "path", `${path} payload`),
      sha256: requiredString(payload, "sha256", `${path} payload`),
      bytes: requiredInteger(payload, "bytes", `${path} payload`),
    };
    const payloadFile = join(root, ...payloadRecord.path.split("/"));
    if (!existsSync(payloadFile)) {
      throw new Error(
        `${path}: payload.path "${payloadRecord.path}" is not on disk at ${payloadFile}.`,
      );
    }
    verifyPayloadBytes(payloadFile, payloadRecord);

    return {
      manifestPath: relativePath,
      payloadPath: payloadRecord.path,
      sha256: payloadRecord.sha256,
      bytes: payloadRecord.bytes,
      document,
    };
  });
}
