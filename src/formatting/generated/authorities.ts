/**
 * GENERATED FILE — do not edit, regenerate.
 *
 * Emitted by scripts/generate-formatting-data.rb from the Plurimath Ruby gem, the oracle
 * (ARCHITECTURE.md §1).
 * What it was generated from is in `src/formatting/generated/provenance.ts`.
 *
 * `Formatter::Numbers::Authorities::DATA` (`authorities.rb`) — the number
 * authorities: how a publishing authority typesets numbers (ISO 80000-1,
 * ITU, the BIPM SI Brochure, the ISO 2533 table formats, Metanorma's own),
 * as data in the formatter's option vocabulary. Read from the Ruby
 * engine's export (`exports/number-formatter.json`, plurimath-testsuite),
 * re-derived through the loaded gem before emission (`verify_export!`).
 *
 * `AUTHORITY_IDS` is `Authorities.ids` — the declaration order, which is
 * what the `unknown number authority` refusal lists. Each record's
 * `options` are its own (`inherits` ⊕ `languages[locale]` ⊕ own is
 * resolved at run time, `src/formatting/numbers/authorities.ts`), its
 * `formats` the named formats with their `extends` chains unresolved, and
 * its `sources` where the convention comes from. Option keys are the
 * port's (`groupDigits`, `hanging`, ...); a value that was a Ruby Symbol
 * (`:fold`, `:e`, `:plus`) travels as its string.
 */

/**
 * Where a convention is published: `sources[].std`, with the `clause`,
 * `edition` and `note` the data records.
 */
export interface AuthoritySource {
  readonly std: string;
  readonly clause?: string;
  readonly edition?: string;
  readonly note?: string;
}

/**
 * One symbol layer in the port's option vocabulary (`groupDigits: 3`,
 * `hanging: "isolate"`, ...); `null` is Ruby's nil.
 */
export type AuthorityOptions = Readonly<Record<string, string | number | null>>;

/**
 * A named format's own options, with the format it `extends` when it has one
 * (resolved at run time, `Authority#format`).
 */
export type AuthorityFormatOptions = AuthorityOptions & { readonly extends?: string };

/**
 * One authority, as `Authorities::DATA[id]` states it.
 */
export interface NumberAuthority {
  readonly id: string;
  /** The body the convention publishes for (`authority:`). */
  readonly publisher: string;
  /** `inherits:` — the authority whose options come first, or `null`. */
  readonly inherits: string | null;
  readonly sources: readonly AuthoritySource[];
  /** `languages:` — options per language key (`"en"`, `"fr"`). */
  readonly languages: ReadonlyMap<string, AuthorityOptions>;
  readonly options: AuthorityOptions;
  /** `formats:` — the named formats, `extends` unresolved. */
  readonly formats: ReadonlyMap<string, AuthorityFormatOptions>;
}

/**
 * `Authorities.ids`, in the declaration order the unknown-authority refusal lists.
 */
export const AUTHORITY_IDS: readonly string[] = [
  "metanorma",
  "iso-80000-1",
  "iso-2533",
  "itu",
  "si-brochure",
  "plain",
];

/**
 * Authority id -> its record: 6 authorities, in `AUTHORITY_IDS` order.
 */
export const NUMBER_AUTHORITIES: ReadonlyMap<string, NumberAuthority> = new Map([
  [
    "metanorma",
    {
      id: "metanorma",
      publisher: "METANORMA",
      inherits: null,
      sources: [
        {
          note: "the de-facto standard (metanorma.org author docs; semantic-elements #numbers)",
          std: "Metanorma number formatting",
        },
      ],
      languages: new Map([]),
      options: {
        e: "E",
        times: "×",
      },
      formats: new Map([]),
    },
  ],
  [
    "iso-80000-1",
    {
      id: "iso-80000-1",
      publisher: "ISO",
      inherits: null,
      sources: [
        {
          clause: "9.1",
          edition: "2021",
          std: "ISO/IEC Directives Part 2",
        },
        {
          edition: "2022",
          std: "ISO 80000-1",
        },
      ],
      languages: new Map([]),
      options: {
        decimal: ",",
        fractionGroup: " ",
        fractionGroupDigits: 3,
        group: " ",
        groupDigits: 3,
        hanging: "isolate",
      },
      formats: new Map([
        [
          "en",
          {
            decimal: ".",
          },
        ],
      ]),
    },
  ],
  [
    "iso-2533",
    {
      id: "iso-2533",
      publisher: "ISO",
      inherits: "iso-80000-1",
      sources: [
        {
          note: "Standard Atmosphere (ISO/TC 20/SC 6)",
          std: "ISO 2533",
        },
      ],
      languages: new Map([]),
      options: {},
      formats: new Map([
        [
          "iso-5",
          {
            digitCount: 5,
            e: " ",
            exponentSign: "plus",
            notation: "e",
          },
        ],
        [
          "iso-6",
          {
            digitCount: 6,
            extends: "iso-5",
          },
        ],
        [
          "nodecimal",
          {
            precision: 0,
          },
        ],
      ]),
    },
  ],
  [
    "itu",
    {
      id: "itu",
      publisher: "ITU",
      inherits: null,
      sources: [
        {
          clause: "9.4.3",
          std: "ITU Editing Guidelines",
        },
      ],
      languages: new Map([]),
      options: {
        group: "'",
        groupDigits: 3,
        hanging: "isolate",
      },
      formats: new Map([]),
    },
  ],
  [
    "si-brochure",
    {
      id: "si-brochure",
      publisher: "BIPM",
      inherits: null,
      sources: [
        {
          clause: "5.4.4",
          edition: "9th",
          std: "BIPM SI Brochure",
        },
      ],
      languages: new Map([
        [
          "en",
          {
            decimal: ".",
          },
        ],
        [
          "fr",
          {
            decimal: ",",
          },
        ],
      ]),
      options: {
        fractionGroup: " ",
        fractionGroupDigits: 3,
        group: " ",
        groupDigits: 3,
        hanging: "fold",
      },
      formats: new Map([]),
    },
  ],
  [
    "plain",
    {
      id: "plain",
      publisher: "METANORMA",
      inherits: null,
      sources: [],
      languages: new Map([]),
      options: {
        group: "",
      },
      formats: new Map([]),
    },
  ],
]);
