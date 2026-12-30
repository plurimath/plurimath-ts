/**
 * The facade successor profiles this port selects, over payload documents a
 * caller read itself — the half of `facade-successors.ts` that depends on
 * nothing but Node, so `scripts/check-initialized-corpus.mjs` can load it
 * under `--experimental-strip-types` (which resolves no extensionless import).
 *
 * The corpus is frozen (plurimath-testsuite#531): when the gem's output for a
 * frozen row changes, the change is recorded in plurimath-testsuite as a
 * profile under `contracts/facade/`, as successors that name the frozen row by
 * path, id and the file's sha256 and replace only the expectation they name. A
 * consumer that wants the changed expectations must pin the testsuite commit
 * and name the profile; one that names none keeps seeing the frozen rows.
 *
 * What is refused, as the testsuite's loader refuses it:
 *
 *   - a profile file whose sha256 is not the one the pin records, whose
 *     `profile` is not the name the pin selected, or whose schema is unknown;
 *   - a successor id that is not its frozen id and the profile, duplicate
 *     successor ids, or two successors naming one frozen row;
 *   - a corpus successor whose source is not a payload the caller holds, whose
 *     recorded sha256 differs from the payload's, or whose frozen row is not
 *     in that payload exactly once;
 *   - a successor naming a target the frozen row does not carry, one that
 *     does not change the expectation, or one that turns a refusal into an
 *     output (an output may become a refusal, never the reverse);
 *   - a renderer successor that does not name `fixtures/renderer-expectations.yaml`;
 *   - a render observation that does not name a parser fixture.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { YamlValue } from "./corpus-yaml";

/** Resolved from this file, so nothing here depends on the working directory. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Where this port names the profiles it selects. */
export const FACADE_PINS_PATH = join(
  REPO_ROOT,
  "test",
  "fixtures",
  "testsuite-pins",
  "facade-successors.json",
);

/** The only profile schema this reader knows. */
export const PROFILE_SCHEMA = "plurimath-facade/successors/1";

/** The only pin schema this reader knows. */
export const PINS_SCHEMA = "plurimath.ts-facade-successor-pins/1";

/**
 * The categories a successor may turn an output into. These are the corpus
 * reader's (`corpus-pin.ts` `ERROR_CATEGORIES`); `facade-successors.spec.ts`
 * holds the two lists equal.
 */
export const REFUSAL_CATEGORIES: readonly string[] = ["parse_error"];

const CORPUS_PREFIX = "corpus/";
const RENDERER_FIXTURE = "fixtures/renderer-expectations.yaml";
/** The parser fixtures a render observation names, by the suffix of their path. */
const PARSER_FIXTURE_SUFFIXES = [
  "fixtures/parser-expectations.yaml",
  "fixtures/xml-parser-expectations.yaml",
];

/** A profile the pin selects, by name, file and the file's sha256. */
export interface FacadeProfilePin {
  readonly name: string;
  /** Repository-relative path of the copy. */
  readonly path: string;
  readonly sha256: string;
}

/** `test/fixtures/testsuite-pins/facade-successors.json`. */
export interface FacadeSuccessorPins {
  readonly schema: string;
  readonly testsuiteCommit: string;
  readonly profiles: readonly FacadeProfilePin[];
}

/** A corpus row's selected successor: what it replaces, and the id it has. */
export interface CorpusSuccessor {
  /** `<frozen id>-<profile>`, as the profile records it. */
  readonly id: string;
  readonly profile: string;
  /** The frozen row's outputs with the named targets replaced. */
  readonly expected: ReadonlyMap<string, string>;
  /** The frozen row's refusals with the targets turned into refusals added. */
  readonly refusals: ReadonlyMap<string, string>;
  /**
   * The row's model after a reader change, when the profile carries one: the
   * fence a reader builds differently is a different tree, and the writers
   * change with it.
   */
  readonly model?: YamlValue;
}

/** What the selected profiles change in the pinned corpus. */
export interface FacadeSelection {
  readonly profiles: readonly string[];
  /** The corpus successors, by the frozen id they supersede. */
  readonly byFrozenId: ReadonlyMap<string, CorpusSuccessor>;
  /** The renderer rows the profiles supersede: named, never applied here. */
  readonly rendererRows: readonly string[];
  /** The parser fixture render observations the profiles carry: named, never applied here. */
  readonly observationRows: readonly string[];
}

/** A raw corpus row as a payload document carries it (`expected` in either schema). */
export interface RawCorpusRow {
  readonly id: string;
  readonly expected?: Record<string, unknown>;
}

/** A payload the caller read itself: its corpus-relative path, bytes digest and rows. */
export interface RawCorpusPayload {
  /** Relative to the testsuite's `corpus/`, e.g. `mathml/nary.yaml`. */
  readonly path: string;
  readonly sha256: string;
  readonly rows: readonly RawCorpusRow[];
}

type Json = Record<string, unknown>;

export class FacadeSuccessorError extends Error {
  constructor(message: string) {
    super(`facade successor profile: ${message}`);
    this.name = "FacadeSuccessorError";
  }
}

export function mapping(value: unknown, where: string): Json {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new FacadeSuccessorError(`${where} is not a mapping`);
  }
  return value as Json;
}

export function string(value: unknown, where: string): string {
  if (typeof value !== "string") throw new FacadeSuccessorError(`${where} is not a string`);
  return value;
}

function list(value: unknown, where: string): readonly unknown[] {
  if (!Array.isArray(value)) throw new FacadeSuccessorError(`${where} is not a list`);
  return value;
}

function sha256(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Reads the pin; a pin with a wrong schema or a malformed profile entry stops here. */
export function readFacadeSuccessorPins(path: string = FACADE_PINS_PATH): FacadeSuccessorPins {
  const where = relative(REPO_ROOT, path);
  const document = mapping(JSON.parse(readFileSync(path, "utf8")), where);
  if (document.schema !== PINS_SCHEMA) {
    throw new FacadeSuccessorError(
      `${where}: schema is "${String(document.schema)}", this reader knows "${PINS_SCHEMA}"`,
    );
  }
  const testsuiteCommit = string(document.testsuite_commit, `${where}: testsuite_commit`);
  if (!/^[0-9a-f]{40}$/.test(testsuiteCommit)) {
    throw new FacadeSuccessorError(`${where}: testsuite_commit is not a commit`);
  }
  const names = new Set<string>();
  const profiles = list(document.profiles, `${where}: profiles`).map((entry, index) => {
    const at = `${where}: profiles[${index}]`;
    const profile = mapping(entry, at);
    const name = string(profile.name, `${at}: name`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*-v[1-9][0-9]*$/.test(name)) {
      throw new FacadeSuccessorError(`${at}: invalid facade profile name ${name}`);
    }
    if (names.has(name)) throw new FacadeSuccessorError(`${at}: ${name} is selected twice`);
    names.add(name);
    const file = string(profile.path, `${at}: path`);
    const segments = file.split("/");
    if (isAbsolute(file) || segments.includes("..") || !file.endsWith(`/${name}.json`)) {
      throw new FacadeSuccessorError(`${at}: path must be the profile's file, repository-relative`);
    }
    const digest = string(profile.sha256, `${at}: sha256`);
    if (!/^[0-9a-f]{64}$/.test(digest)) {
      throw new FacadeSuccessorError(`${at}: sha256 is not a sha256`);
    }
    return { name, path: file, sha256: digest };
  });
  return { schema: PINS_SCHEMA, testsuiteCommit, profiles };
}

export interface Source {
  readonly path: string;
  readonly id: string;
  readonly sha256: string;
}

function readSource(value: unknown, where: string): Source {
  const source = mapping(value, where);
  return {
    path: string(source.path, `${where}: path`),
    id: string(source.id, `${where}: id`),
    sha256: string(source.sha256, `${where}: sha256`),
  };
}

/**
 * What a successor records for one target, in the frozen row's own spelling:
 * `cases/1` writes an output as a string and `cases/2` as `{output: ...}`
 * (`corpus-pin.ts` `readOutcome`); a refusal is `{error: {category: ...}}`.
 */
export type Replacement =
  | { readonly kind: "output"; readonly bytes: string }
  | {
      readonly kind: "refusal";
      readonly category: string;
    };

export function replacement(value: unknown, where: string): Replacement {
  if (typeof value === "string") return { kind: "output", bytes: value };
  const outcome = mapping(value, where);
  const keys = Object.keys(outcome);
  const kind = keys.length === 1 ? keys[0] : undefined;
  if (kind === "output") {
    const bytes = outcome.output;
    if (typeof bytes !== "string") {
      throw new FacadeSuccessorError(`${where}: "output" is not a string`);
    }
    return { kind: "output", bytes };
  }
  if (kind === "error") {
    const error = mapping(outcome.error, `${where}: error`);
    if (Object.keys(error).length !== 1 || !("category" in error)) {
      throw new FacadeSuccessorError(`${where}: "error" carries "category" and nothing else`);
    }
    const category = string(error.category, `${where}: error.category`);
    if (!REFUSAL_CATEGORIES.includes(category)) {
      throw new FacadeSuccessorError(
        `${where}: error.category is "${category}", this reader knows ${REFUSAL_CATEGORIES.map((known) => `"${known}"`).join(", ")}`,
      );
    }
    return { kind: "refusal", category };
  }
  throw new FacadeSuccessorError(`successor cannot change an outcome's representation (${where})`);
}

/** What a frozen row carries for one target, in the reader's two spellings. */
export type FrozenOutcome =
  | { readonly kind: "output"; readonly bytes: string }
  | { readonly kind: "refusal"; readonly category: string };

/**
 * Applies one successor's replacements to a frozen row's outcomes, as
 * `FacadeSuccessors.apply` does: only the named targets change, an output may
 * become a refusal and never the reverse, and a successor that changes nothing
 * is an error. `previousOf` answers `undefined` for a target the row does not
 * name.
 */
export function applyReplacements(
  previousOf: (target: string) => FrozenOutcome | undefined,
  targets: readonly string[],
  entry: Json,
  source: Source,
  profile: string,
  where: string,
): CorpusSuccessor {
  if (!source.path.startsWith(CORPUS_PREFIX)) {
    throw new FacadeSuccessorError(`output successor must reference a corpus row (${where})`);
  }
  const expected = new Map<string, string>();
  const refusals = new Map<string, string>();
  for (const target of targets) {
    const previous = previousOf(target);
    if (previous === undefined) continue;
    if (previous.kind === "output") expected.set(target, previous.bytes);
    else refusals.set(target, previous.category);
  }
  if ("expected" in entry) {
    const replacements = mapping(entry.expected, `${where}: expected`);
    for (const target of Object.keys(replacements)) {
      const previous = previousOf(target);
      if (previous === undefined) {
        // A target the frozen row never carried.
        throw new FacadeSuccessorError(
          `successor names ${target}, which the frozen row does not carry (${where})`,
        );
      }
      const value = replacement(replacements[target], `${where}: ${target}`);
      if (value.kind === "output") {
        if (previous.kind !== "output") {
          // A refusal never becomes an output.
          throw new FacadeSuccessorError(
            `successor names ${target}, which the frozen row does not carry as an output (${where})`,
          );
        }
        if (value.bytes === previous.bytes) {
          throw new FacadeSuccessorError(
            `successor must change the named expectation (${where}: ${target})`,
          );
        }
        refusals.delete(target);
        expected.set(target, value.bytes);
      } else {
        refusals.set(target, value.category);
        expected.delete(target);
      }
    }
  } else if (!("model" in entry)) {
    throw new FacadeSuccessorError(`successor names no expected values or model (${where})`);
  }
  return {
    id: `${source.id}-${profile}`,
    profile,
    expected,
    refusals,
    ...("model" in entry ? { model: entry.model as YamlValue } : {}),
  };
}

export interface SuccessorVisit {
  readonly entry: Json;
  readonly source: Source;
  readonly profile: string;
  readonly where: string;
}

/**
 * What the selected profiles name outside the corpus: rows this reader never
 * applies, by kind.
 */
export interface NamedRows {
  readonly rendererRows: readonly string[];
  readonly observationRows: readonly string[];
}

/**
 * Loads every selected profile and checks what does not depend on the rows:
 * the copy's digest, the schema and name, the id naming, duplicates, and
 * whether a successor is a corpus, a renderer or a render observation one.
 */
export function eachSelectedSuccessor(
  pins: FacadeSuccessorPins,
  corpusSuccessor: (visit: SuccessorVisit) => void,
): NamedRows {
  const rendererRows: string[] = [];
  const observationRows: string[] = [];
  const superseded = new Set<string>();
  for (const pin of pins.profiles) {
    // The pin reader admits repository-relative paths only; an absolute one
    // is how a scratch copy reaches this function.
    const file = isAbsolute(pin.path) ? pin.path : join(REPO_ROOT, ...pin.path.split("/"));
    const bytes = readFileSync(file);
    const digest = sha256(bytes);
    if (digest !== pin.sha256) {
      throw new FacadeSuccessorError(
        `${pin.path}: sha256 ${digest}, the pin records ${pin.sha256}. The copy is not the file the pin selected.`,
      );
    }
    const data = mapping(JSON.parse(bytes.toString("utf8")), pin.path);
    if (data.schema !== PROFILE_SCHEMA) {
      throw new FacadeSuccessorError(
        `${pin.path}: schema is "${String(data.schema)}", this reader knows "${PROFILE_SCHEMA}"`,
      );
    }
    if (data.profile !== pin.name) {
      throw new FacadeSuccessorError(
        `facade profile differs from the selected name: ${pin.path} is "${String(data.profile)}"`,
      );
    }
    const cases = list(data.cases, `${pin.path}: cases`);
    const ids = new Set<string>();
    const sources = new Set<string>();
    cases.forEach((value, index) => {
      const where = `${pin.path}: cases[${index}]`;
      const entry = mapping(value, where);
      const source = readSource(entry.source, `${where}: source`);
      const id = string(entry.id, `${where}: id`);
      if (id !== `${source.id}-${pin.name}`) {
        throw new FacadeSuccessorError(`successor ID must name its source and profile (${where})`);
      }
      if (ids.has(id)) throw new FacadeSuccessorError(`duplicate facade successor ${id}`);
      ids.add(id);
      const key = `${source.path}#${source.id}`;
      if (sources.has(key)) {
        throw new FacadeSuccessorError(`duplicate facade successor source ${key}`);
      }
      sources.add(key);

      if ("expected" in entry) {
        if (superseded.has(key)) {
          throw new FacadeSuccessorError(
            `${key} is superseded by two selected profiles (${where})`,
          );
        }
        superseded.add(key);
        corpusSuccessor({ entry, source, profile: pin.name, where });
      } else if ("model" in entry) {
        // A reader's model-only corpus successor: the row's tree moved while
        // every writer spells the same bytes for every target.
        if (
          "refusals" in entry ||
          "renderer_assertions" in entry ||
          "render_observation" in entry ||
          "model_observation" in entry
        ) {
          throw new FacadeSuccessorError(
            `model successor must be an output successor or stand alone (${where})`,
          );
        }
        if (!source.path.startsWith(CORPUS_PREFIX)) {
          throw new FacadeSuccessorError(`model successor must reference a corpus row (${where})`);
        }
        if (superseded.has(key)) {
          throw new FacadeSuccessorError(
            `${key} is superseded by two selected profiles (${where})`,
          );
        }
        superseded.add(key);
        corpusSuccessor({ entry, source, profile: pin.name, where });
      } else if ("renderer_assertions" in entry || "refusals" in entry) {
        if (source.path !== RENDERER_FIXTURE) {
          throw new FacadeSuccessorError(
            `renderer successor must reference renderer fixtures (${where})`,
          );
        }
        rendererRows.push(id);
      } else if ("render_observation" in entry) {
        if (!PARSER_FIXTURE_SUFFIXES.some((suffix) => source.path.endsWith(suffix))) {
          throw new FacadeSuccessorError(
            `render observation must reference a parser fixture (${where})`,
          );
        }
        observationRows.push(id);
      } else if ("model_observation" in entry) {
        if (!PARSER_FIXTURE_SUFFIXES.some((suffix) => source.path.endsWith(suffix))) {
          throw new FacadeSuccessorError(
            `model observation must reference a parser fixture (${where})`,
          );
        }
        observationRows.push(id);
      } else {
        throw new FacadeSuccessorError(
          `${where} is neither an output, a renderer nor a render observation successor`,
        );
      }
    });
  }
  return { rendererRows, observationRows };
}

/** Refuses a successor whose source is not a `corpus/` payload the caller holds. */
export function checkSourcePayload(
  source: Source,
  held: string | undefined,
  where: string,
): asserts held is string {
  if (!source.path.startsWith(CORPUS_PREFIX) || held === undefined) {
    throw new FacadeSuccessorError(`the pinned corpus holds no payload ${source.path} (${where})`);
  }
}

/**
 * The selected profiles' corpus successors over payloads the caller read
 * itself, with the same checks: each source's sha256 against the bytes the
 * caller hashed, and exactly one frozen row per successor.
 */
export function selectFacadeSuccessorsForPayloads(
  payloads: readonly RawCorpusPayload[],
  pins: FacadeSuccessorPins = readFacadeSuccessorPins(),
): FacadeSelection {
  const byPath = new Map(payloads.map((payload) => [payload.path, payload] as const));
  const byFrozenId = new Map<string, CorpusSuccessor>();
  const { rendererRows, observationRows } = eachSelectedSuccessor(
    pins,
    ({ entry, source, profile, where }) => {
      const payloadPath = source.path.slice(CORPUS_PREFIX.length);
      const payload = byPath.get(payloadPath);
      checkSourcePayload(source, payload?.sha256, where);
      if (payload?.sha256 !== source.sha256) {
        throw new FacadeSuccessorError(`source checksum differs: ${source.path} (${where})`);
      }
      const matches = payload.rows.filter((frozen) => frozen.id === source.id);
      const frozen = matches[0];
      if (matches.length !== 1 || frozen === undefined) {
        throw new FacadeSuccessorError(
          `expected exactly one frozen source row: ${source.path}#${source.id} (${where})`,
        );
      }
      byFrozenId.set(
        source.id,
        applyReplacements(
          (target) => {
            const outcome = frozen.expected?.[target];
            if (outcome === undefined) return undefined;
            const value = replacement(outcome, `${frozen.id}: ${target}`);
            return value.kind === "output"
              ? { kind: "output", bytes: value.bytes }
              : { kind: "refusal", category: value.category };
          },
          Object.keys(frozen.expected ?? {}),
          entry,
          source,
          profile,
          where,
        ),
      );
    },
  );
  return {
    profiles: pins.profiles.map((pin) => pin.name),
    byFrozenId,
    rendererRows,
    observationRows,
  };
}
