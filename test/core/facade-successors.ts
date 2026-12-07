/**
 * The facade successor profiles this port selects, for the pinned corpus the
 * corpus reader verified. `facade-successor-profile.ts` holds what a profile
 * is and what it may replace, and reads it over payloads a caller read itself
 * (the form `scripts/check-initialized-corpus.mjs` loads); this half resolves
 * each successor against `corpus-pin.ts`'s rows and is what `readCorpusCases`
 * carries. The contract, the pin and the refusals are documented there.
 */

import type { PayloadRecord, PinnedCorpus, PinnedPayload } from "./corpus-pin";
import {
  applyReplacements,
  type CorpusSuccessor,
  eachSelectedSuccessor,
  type FacadeSelection,
  FacadeSuccessorError,
  type FacadeSuccessorPins,
  readFacadeSuccessorPins,
} from "./facade-successor-profile";

export {
  type CorpusSuccessor,
  FACADE_PINS_PATH,
  type FacadeProfilePin,
  type FacadeSelection,
  FacadeSuccessorError,
  type FacadeSuccessorPins,
  PINS_SCHEMA,
  PROFILE_SCHEMA,
  type RawCorpusPayload,
  type RawCorpusRow,
  readFacadeSuccessorPins,
  selectFacadeSuccessorsForPayloads,
} from "./facade-successor-profile";

const CORPUS_PREFIX = "corpus/";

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
  const { rendererRows, observationRows } = eachSelectedSuccessor(
    pins,
    ({ entry, source, profile, where }) => {
      const payloadPath = source.path.slice(CORPUS_PREFIX.length);
      const record = payloads.get(payloadPath);
      if (!source.path.startsWith(CORPUS_PREFIX) || record === undefined) {
        throw new FacadeSuccessorError(
          `the pinned corpus holds no payload ${source.path} (${where})`,
        );
      }
      if (record.sha256 !== source.sha256) {
        throw new FacadeSuccessorError(`source checksum differs: ${source.path} (${where})`);
      }
      const payload = payloadOfCase.get(source.id);
      const matches = payload?.cases.filter((frozen) => frozen.id === source.id) ?? [];
      const frozen = matches[0];
      if (payload?.path !== payloadPath || matches.length !== 1 || frozen === undefined) {
        throw new FacadeSuccessorError(
          `expected exactly one frozen source row: ${source.path}#${source.id} (${where})`,
        );
      }
      byFrozenId.set(
        source.id,
        applyReplacements(
          (target) =>
            frozen.expected.has(target)
              ? { kind: "output", bytes: frozen.expected.get(target) as string }
              : frozen.refusals.has(target)
                ? { kind: "refusal", category: frozen.refusals.get(target) as string }
                : undefined,
          [...frozen.expected.keys(), ...frozen.refusals.keys()],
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
