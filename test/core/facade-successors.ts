/**
 * The facade successor profiles this port selects, read the way the testsuite's
 * own loader reads them (`scripts/validate-facade-successors.rb`,
 * `FacadeSuccessors.load` and `FacadeSuccessors.apply`), for corpus rows.
 *
 * The corpus is frozen (plurimath-testsuite#531): when the gem's output for a
 * frozen row changes, the change is recorded in plurimath-testsuite as a
 * profile under `contracts/facade/`, as successors that name the frozen row by
 * path, id and the file's sha256 and replace only the expectation they name. A
 * consumer that wants the changed expectations must pin the testsuite commit
 * and name the profile; one that names none keeps seeing the frozen rows, and
 * no profile is ever applied because of the version of anything.
 *
 * This port's selection is `test/fixtures/testsuite-pins/facade-successors.json`.
 * The profiles it names are copies of the testsuite's files, taken at the
 * commit the pin records, because this port's corpus pin predates the
 * `contracts/` directory. That is sound only while every source a profile
 * names is the same bytes at the corpus pin, so it is checked here against the
 * provenance the corpus reader already verified, and it fails loudly when a
 * corpus pin move makes it untrue.
 *
 * What is refused, as the testsuite's loader refuses it:
 *
 *   - a profile file whose sha256 is not the one the pin records, or whose
 *     `profile` is not the name the pin selected, or whose schema is unknown;
 *   - a successor id that is not its frozen id and the profile, duplicate
 *     successor ids, or two successors naming one frozen row;
 *   - a corpus successor whose source is not a `corpus/` payload this pin
 *     holds, whose recorded sha256 differs from the payload's, or whose frozen
 *     row is not in that payload exactly once;
 *   - a successor naming a target the frozen row does not carry as an output,
 *     one that does not change the expectation, or one that turns a refusal
 *     into an output (an output may become a refusal, never the reverse);
 *   - a renderer successor that does not name `fixtures/renderer-expectations.yaml`.
 *
 * Renderer successors replace assertions in the gem's own renderer specs, which
 * this port does not replay: they are counted and named by the pin's readers,
 * never applied.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ERROR_CATEGORIES,
  type PayloadRecord,
  type PinnedCorpus,
  type PinnedPayload,
} from "./corpus-pin";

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
const PROFILE_SCHEMA = "plurimath-facade/successors/1";

/** The only pin schema this reader knows. */
export const PINS_SCHEMA = "plurimath.ts-facade-successor-pins/1";

const CORPUS_PREFIX = "corpus/";
const RENDERER_FIXTURE = "fixtures/renderer-expectations.yaml";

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
}

/** What the selected profiles change in the pinned corpus. */
export interface FacadeSelection {
  readonly profiles: readonly string[];
  /** The corpus successors, by the frozen id they supersede. */
  readonly byFrozenId: ReadonlyMap<string, CorpusSuccessor>;
  /** The renderer rows the profiles supersede: named, never applied here. */
  readonly rendererRows: readonly string[];
}

type Json = Record<string, unknown>;

class FacadeSuccessorError extends Error {
  constructor(message: string) {
    super(`facade successor profile: ${message}`);
    this.name = "FacadeSuccessorError";
  }
}

function mapping(value: unknown, where: string): Json {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new FacadeSuccessorError(`${where} is not a mapping`);
  }
  return value as Json;
}

function string(value: unknown, where: string): string {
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

interface Source {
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
type Replacement =
  | { readonly kind: "output"; readonly bytes: string }
  | {
      readonly kind: "refusal";
      readonly category: string;
    };

function replacement(value: unknown, where: string): Replacement {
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
    if (!ERROR_CATEGORIES.includes(category)) {
      throw new FacadeSuccessorError(
        `${where}: error.category is "${category}", this reader knows ${ERROR_CATEGORIES.map((known) => `"${known}"`).join(", ")}`,
      );
    }
    return { kind: "refusal", category };
  }
  throw new FacadeSuccessorError(`successor cannot change an outcome's representation (${where})`);
}

/**
 * Applies one corpus successor to its frozen row, as `FacadeSuccessors.apply`
 * does: a new id, and only the named targets replaced.
 */
function applyCorpusSuccessor(
  frozen: ReadonlyMap<string, string>,
  frozenRefusals: ReadonlyMap<string, string>,
  entry: Json,
  source: Source,
  profile: string,
  where: string,
): CorpusSuccessor {
  if (!source.path.startsWith(CORPUS_PREFIX)) {
    throw new FacadeSuccessorError(`output successor must reference a corpus row (${where})`);
  }
  const expected = new Map(frozen);
  const refusals = new Map(frozenRefusals);
  const replacements = mapping(entry.expected, `${where}: expected`);
  for (const target of Object.keys(replacements)) {
    const previous = frozen.get(target);
    if (previous === undefined) {
      // A target the frozen row refused, or never carried: an output may
      // become a refusal, never the reverse.
      throw new FacadeSuccessorError(
        `successor names ${target}, which the frozen row does not carry as an output (${where})`,
      );
    }
    const value = replacement(replacements[target], `${where}: ${target}`);
    if (value.kind === "output") {
      if (value.bytes === previous) {
        throw new FacadeSuccessorError(
          `successor must change the named expectation (${where}: ${target})`,
        );
      }
      expected.set(target, value.bytes);
    } else {
      refusals.set(target, value.category);
      expected.delete(target);
    }
  }
  return { id: `${source.id}-${profile}`, profile, expected, refusals };
}

/**
 * The selected profiles' successors for `corpus`, verified against the bytes
 * the corpus reader already checked.
 */
export function selectFacadeSuccessors(
  corpus: PinnedCorpus,
  pins: FacadeSuccessorPins = readFacadeSuccessorPins(),
): FacadeSelection {
  const payloads = new Map<string, PayloadRecord>();
  for (const record of corpus.provenance.payloads) payloads.set(record.path, record);
  const payloadOfCase = new Map<string, PinnedPayload>();
  for (const payload of corpus.payloads) {
    for (const entry of payload.cases) payloadOfCase.set(entry.id, payload);
  }

  const byFrozenId = new Map<string, CorpusSuccessor>();
  const rendererRows: string[] = [];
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
      if (sources.has(key))
        throw new FacadeSuccessorError(`duplicate facade successor source ${key}`);
      sources.add(key);

      if ("expected" in entry) {
        const payloadPath = source.path.slice(CORPUS_PREFIX.length);
        const record = payloads.get(payloadPath);
        if (record === undefined) {
          throw new FacadeSuccessorError(
            `the pinned corpus holds no payload ${source.path} (${where})`,
          );
        }
        if (record.sha256 !== source.sha256) {
          throw new FacadeSuccessorError(`source checksum differs: ${source.path} (${where})`);
        }
        const payload = payloadOfCase.get(source.id);
        if (payload === undefined || payload.path !== payloadPath) {
          throw new FacadeSuccessorError(
            `expected exactly one frozen source row: ${key} (${where})`,
          );
        }
        const matches = payload.cases.filter((frozen) => frozen.id === source.id);
        const frozen = matches[0];
        if (matches.length !== 1 || frozen === undefined) {
          throw new FacadeSuccessorError(
            `expected exactly one frozen source row: ${key} (${where})`,
          );
        }
        if (byFrozenId.has(source.id)) {
          throw new FacadeSuccessorError(
            `${key} is superseded by two selected profiles (${where})`,
          );
        }
        byFrozenId.set(
          source.id,
          applyCorpusSuccessor(frozen.expected, frozen.refusals, entry, source, pin.name, where),
        );
      } else if ("renderer_assertions" in entry || "refusals" in entry) {
        if (source.path !== RENDERER_FIXTURE) {
          throw new FacadeSuccessorError(
            `renderer successor must reference renderer fixtures (${where})`,
          );
        }
        rendererRows.push(id);
      } else {
        throw new FacadeSuccessorError(`${where} is neither an output nor a renderer successor`);
      }
    });
  }
  return {
    profiles: pins.profiles.map((pin) => pin.name),
    byFrozenId,
    rendererRows,
  };
}
