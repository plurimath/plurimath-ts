/**
 * GENERATED FILE — do not edit, regenerate.
 *
 * Emitted by scripts/generate-formatting-data.rb from the Plurimath Ruby gem, the oracle
 * (ARCHITECTURE.md §1), and from the Ruby engine's number-formatter
 * export (`test/fixtures/number-formatter/number-formatter.json`, a byte-identical copy of
 * plurimath-testsuite's `exports/number-formatter.json`).
 *
 * What every file under `src/formatting/generated/` was generated from.
 *
 * Separate from the core and format provenance files because a separate
 * generator wrote it: the formatting leaf service owns its own data (§3
 * rules 1-2), and each generator records its own inputs (§7).
 *
 * `generator` names the script that was run; `generatorInputs` hashes every
 * Ruby file whose bytes can change the table, keyed by its
 * repository-relative path — that script, plus the two generators it
 * borrows emission, git and hashing helpers from. Hashing only the entry
 * point would let a change to a shared file move the table while the
 * recorded hash stayed identical.
 *
 * The `oracle*` fields name the gem the parse-time tables were measured
 * with. The `export*` fields name the export the formatter tables were
 * read from: its path and hash, the testsuite commit the copy was taken
 * from, and the Ruby commit, version, interpreter, rhoella version,
 * generator hash and case-table hash the export itself records.
 * `exportVerified` says whether the loaded oracle carried the
 * number-authority surface, so the export's sections and cases were
 * re-derived and compared before emission.
 *
 * Otherwise deliberately path-free: dirty file lists would churn on every
 * unrelated edit.
 */

export interface FormattingGeneratedProvenance {
  readonly generator: string;
  readonly generatorInputs: ReadonlyMap<string, string>;
  readonly oracle: string;
  readonly oracleVersion: string;
  readonly oracleCommit: string;
  readonly oracleClean: boolean;
  readonly generatorClean: boolean;
  readonly exportPath: string;
  readonly exportSha256: string;
  readonly exportTestsuiteCommit: string;
  readonly exportOracleVersion: string;
  readonly exportOracleCommit: string;
  readonly exportRubyVersion: string;
  readonly exportRhoellaVersion: string;
  readonly exportGeneratorSha256: string;
  readonly exportCaseTableSha256: string;
  readonly exportVerified: boolean;
  readonly rubyEngine: string;
  readonly rubyVersion: string;
  readonly committable: boolean;
}

/**
 * `committable: false` marks output generated from a dirty checkout —
 * useful while iterating, never to be committed (§7).
 */
export const FORMATTING_GENERATED_PROVENANCE: FormattingGeneratedProvenance = {
  generator: "scripts/generate-formatting-data.rb",
  generatorInputs: new Map([
    [
      "scripts/generate-core-data.rb",
      "f0ff2e2218d2ba7a54fd73fcfbcaeaddecdbe05220d0480f3294929cd0568a14",
    ],
    [
      "scripts/generate-corpus.rb",
      "38f4873f087ac47bee7ac59772a4e30f22590a2bed26bd3ded0149510c5b398b",
    ],
    [
      "scripts/generate-formatting-data.rb",
      "bfcb0b8e7111ebeb98119ba13bb098402edf45212a2486ecfe78660b5f1b1593",
    ],
    [
      "scripts/oracle-model-fields.rb",
      "e1fc7d625191302cf1adc176de1a853a91461e5a73b3e4674af91879fce8089a",
    ],
  ]),
  oracle: "plurimath",
  oracleVersion: "0.12.13",
  oracleCommit: "b36bdca3850467e17c2ac2b054cb9862d5a35b2b",
  oracleClean: true,
  generatorClean: true,
  exportPath: "test/fixtures/number-formatter/number-formatter.json",
  exportSha256: "120aeccfad23497cbeda185d3c3ebd046fac4dbfaf8178affcc0400d465e556b",
  exportTestsuiteCommit: "34a4f6a382b7549907baccd397782d7235079c2e",
  exportOracleVersion: "0.12.13",
  exportOracleCommit: "b36bdca3850467e17c2ac2b054cb9862d5a35b2b",
  exportRubyVersion: "ruby 4.0.7 (2026-09-15 revision 229531a6cf) +PRISM [arm64-darwin23]",
  exportRhoellaVersion: "0.2.4",
  exportGeneratorSha256: "864a454c628573b6ce87df77615df122cdd91f3f596de183d08b5635857ca69b",
  exportCaseTableSha256: "b778f129ec61d1deecb7bfe905c5836b380650e508d826ba5d5849fc71b9b9a1",
  exportVerified: true,
  rubyEngine: "ruby",
  rubyVersion: "4.0.7",
  committable: true,
};
