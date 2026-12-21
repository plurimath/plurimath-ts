/**
 * B2's numeric-pipeline slice: `precision`, `significant`, `digitCount`,
 * `padding`/`paddingDigits`/`paddingGroupDigits` and `numberSign` of the
 * per-call `formatter:` option — plus, since B2's notation slice, `notation`
 * (`e`/`scientific`/`engineering`), `e`, `times` and `exponentSign` (inline
 * cases: `number-formatter-notation.spec.ts`) and, since the base slice,
 * `base`, `basePrefix`, `basePostfix` and `hexCapital` (base-specific measured
 * cases: `number-formatter-base-notation.spec.ts`; notation with a base:
 * `number-formatter-notation-base.spec.ts`) — against the pinned `calls/1`
 * oracle cases and against values measured directly on the oracle.
 *
 * Three groups:
 *
 * 1. Every pinned `calls/1` case — `string_format` ones included — renders
 *    byte-identically for asciimath, latex, mathml, unicodemath and html, and
 *    for OMML wherever the case records an OMML expectation.
 * 2. Inline cases measured on the oracle (below), and the option refusals.
 */

import { describe, expect, it } from "vitest";
import { RenderError } from "../../src/core/errors";
import type { ConstructedMathNode } from "../../src/core/nodes";
import { toAsciimath } from "../../src/formats/asciimath/index";
import { toHtml } from "../../src/formats/html/index";
import { toLatex } from "../../src/formats/latex/index";
import { toMathml } from "../../src/formats/mathml/index";
import { toOmml } from "../../src/formats/omml/index";
import { toUnicodemath } from "../../src/formats/unicodemath/index";
import {
  applyNumberFormat,
  type FormatterOptions,
  type FormatterSymbolOptions,
  resolveNumberFormat,
} from "../../src/formatting/index";
import { loadPinnedCorpus, type PinnedCallCase } from "../core/corpus-pin";
import type { YamlValue } from "../core/corpus-yaml";
import { aliasIndex, buildNode, readCensus, type SerializedNode } from "../core/model-builder";

type Mapping = { readonly [key: string]: YamlValue };

/** The snake_case option keys (the payload's spelling) this slice implements. */
const IN_SCOPE_KEYS: ReadonlySet<string> = new Set([
  "decimal",
  "group",
  "group_digits",
  "fraction_group",
  "fraction_group_digits",
  "precision",
  "significant",
  "digit_count",
  "padding",
  "padding_digits",
  "padding_group_digits",
  "number_sign",
  "notation",
  "e",
  "times",
  "exponent_sign",
  "base",
  "base_prefix",
  "base_postfix",
  "hex_capital",
]);

function camel(key: string): string {
  return key.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

function asMapping(value: YamlValue, where: string): Mapping {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${where}: expected a mapping`);
  }
  return value as Mapping;
}

/** A pinned case reduced to the formatter it was recorded with. */
interface Reduced {
  readonly entry: PinnedCallCase;
  readonly locale: string;
  readonly stringFormat: YamlValue;
  readonly keys: readonly string[];
  readonly formatter: FormatterOptions;
}

function reduce(entry: PinnedCallCase): Reduced {
  const at = `calls/1 case ${entry.id}`;
  const args = asMapping(entry.call.args, `${at} call.args`);
  const options = asMapping(args.options ?? {}, `${at} call.args.options`);
  const keys = Object.keys(options);
  const converted: Record<string, unknown> = {};
  for (const key of keys) converted[camel(key)] = options[key];
  const precision = args.precision ?? null;
  if (precision !== null && typeof precision !== "number") {
    throw new Error(`${at}: precision must be a number or null`);
  }
  return {
    entry,
    locale: String(args.locale),
    stringFormat: args.string_format ?? null,
    keys,
    formatter: {
      locale: String(args.locale),
      options: converted as FormatterSymbolOptions,
      precision,
      ...(args.string_format === null || args.string_format === undefined
        ? {}
        : { stringFormat: String(args.string_format) }),
    },
  };
}

const CORPUS = loadPinnedCorpus();
const ALL = CORPUS.calls.filter((entry) => entry.call.method === "number_formatter").map(reduce);

/**
 * The ids of the cases whose payload declares an `omml` target — every case in
 * such a payload must then carry an OMML expectation (`corpus-pin.ts` checks
 * outcomes cover exactly the declared targets), so a case missing one fails
 * rather than being skipped.
 */
const OMML_CASE_IDS: ReadonlySet<string> = new Set(
  CORPUS.callsPayloads
    .filter((payload) => payload.targets.includes("omml"))
    .flatMap((payload) => payload.cases.map((entry) => entry.id)),
);

/**
 * In scope: every case whose option keys this port implements — all of them
 * today, `string_format` cases included. Locale is not a filter:
 * `formatter.locale` is inert, as on the oracle, so the `-de-`, `-fr-` and
 * unsupported-locale cases run here like any other.
 */
const IN_SCOPE = ALL.filter((c) => c.keys.every((k) => IN_SCOPE_KEYS.has(k)));

function buildFormula(entry: PinnedCallCase): ConstructedMathNode {
  const census = readCensus();
  return buildNode(entry.model as unknown as SerializedNode, aliasIndex(census));
}

describe("pinned calls/1 cases — the sets this spec partitions", () => {
  it("has 66 cases, every one in scope, two of them string_format cases", () => {
    // 66 and 2 are measured, not recalled: the count of `corpus.calls` under the
    // pinned testsuite, and of those whose `string_format` is not nil.
    expect(ALL).toHaveLength(66);
    expect(IN_SCOPE).toHaveLength(66);
    expect(IN_SCOPE.filter((c) => c.stringFormat !== null)).toHaveLength(2);
  });

  it("records OMML and HTML for all 66 cases, as every payload declares both", () => {
    // 66 is measured, not recalled: since plurimath-testsuite#22 every pinned
    // calls/1 payload declares both targets, `number-formatting.yaml` included.
    expect(OMML_CASE_IDS.size).toBe(66);
    const withOmml = IN_SCOPE.filter((c) => c.entry.expected.get("omml") !== undefined);
    expect(withOmml.map((c) => c.entry.id).sort()).toStrictEqual([...OMML_CASE_IDS].sort());
    const withHtml = IN_SCOPE.filter((c) => c.entry.expected.get("html") !== undefined);
    expect(withHtml).toHaveLength(66);
  });

  it("covers every group of this slice (a gate that inspects nothing fails)", () => {
    const ids = IN_SCOPE.map((c) => c.entry.id);
    for (const stem of [
      "precision-",
      "significant-",
      "digit-count-",
      "sign-plus-basic",
      "padding-",
      "notation-e-",
      "notation-scientific-",
      "notation-engineering-",
      "sign-plus-e",
      "sign-plus-scientific",
      "sign-plus-engineering",
      "base-",
      "locale-de-standard-defaults",
      "locale-fr-standard-defaults",
      "locale-unsupported-falls-back",
      "locale-de-explicit-separators",
      "string-format-alone",
      "string-format-with-options",
    ]) {
      expect(
        ids.some((id) => id.includes(stem)),
        stem,
      ).toBe(true);
    }
  });
});

describe.each(IN_SCOPE.map((c) => [c.entry.id, c] as const))("%s", (_id, c) => {
  const expected = c.entry.expected;
  const formatter = c.formatter;

  it("renders asciimath byte-identical to the oracle", () => {
    expect(toAsciimath(buildFormula(c.entry), { formatter })).toBe(expected.get("asciimath"));
  });
  it("renders latex byte-identical to the oracle", () => {
    expect(toLatex(buildFormula(c.entry), { formatter })).toBe(expected.get("latex"));
  });
  it("renders mathml byte-identical to the oracle", () => {
    expect(toMathml(buildFormula(c.entry), { formatter })).toBe(expected.get("mathml"));
  });
  it("renders unicodemath byte-identical to the oracle", () => {
    expect(toUnicodemath(buildFormula(c.entry), { formatter })).toBe(expected.get("unicodemath"));
  });
  it("renders html byte-identical to the oracle", () => {
    const html = expected.get("html");
    // Every pinned case carries an html expectation; a missing one fails here.
    expect(html).toBeTypeOf("string");
    expect(toHtml(buildFormula(c.entry), { formatter })).toBe(html);
  });
  it("renders omml byte-identical to the oracle", () => {
    const omml = expected.get("omml");
    // A declared target with no expectation fails here, never skips.
    expect(OMML_CASE_IDS.has(c.entry.id)).toBe(true);
    expect(omml).toBeTypeOf("string");
    expect(toOmml(buildFormula(c.entry), { formatter })).toBe(omml);
  });
});

/**
 * Measured directly on the pinned oracle (`~/ruby_gems/plurimath-oracle` at
 * 00c52783, v0.11.6), one call per row:
 *
 *   BUNDLE_GEMFILE=~/ruby_gems/plurimath-oracle/Gemfile mise x -- bundle exec ruby -e '
 *     require "plurimath"
 *     puts Plurimath::Formatter::Standard.new(locale: "en", options: OPTIONS, precision: PRECISION)
 *                                        .localized_number(VALUE)'
 *
 * Many of the digit_count, significant and number_sign inputs are taken from
 * `spec/plurimath/number_formatter_spec.rb` (its `digit_count`, `significant`
 * and `number_sign` contexts), rerun through `Formatter::Standard` — the class
 * the `formatter:` option mirrors — whose defaults (fraction grouping on)
 * differ from the base `NumberFormatter` those examples use, so the expected
 * strings are what Standard answered, not the spec's. Each row is
 * `[value, formatter, expected]`.
 */
const MEASURED: ReadonlyArray<readonly [string, FormatterOptions, string]> = [
  [
    "283.180",
    {
      options: {
        decimal: ",",
        groupDigits: 3,
        group: "'",
        fractionGroupDigits: 3,
        fractionGroup: " ",
        digitCount: 6,
      },
    },
    "283,180",
  ],
  [
    "283.180000000000",
    {
      options: {
        decimal: ",",
        groupDigits: 3,
        group: "'",
        fractionGroupDigits: 3,
        fractionGroup: " ",
        digitCount: 6,
      },
    },
    "283,180",
  ],
  ["14236.39239", { options: { digitCount: 6, groupDigits: 3 } }, "14,236.4"],
  ["999.9", { options: { digitCount: 3, groupDigits: 3, group: ",", decimal: "." } }, "1,000"],
  ["8999.569", { options: { digitCount: 6 } }, "8,999.57"],
  ["8999.569", { options: { digitCount: 4 } }, "9,000"],
  ["99999.999", { options: { digitCount: 3 } }, "100,000"],
  ["12345.123", { options: { digitCount: 3 } }, "12,345"],
  ["12345.5", { options: { digitCount: 5 } }, "12,346"],
  ["12345.4", { options: { digitCount: 5 } }, "12,345"],
  ["-999.7", { options: { digitCount: 2 } }, "-1,000"],
  ["0.001", { options: { digitCount: 3 } }, "0.00"],
  ["1234", { options: { digitCount: 6 } }, "1,234"],
  ["9.99", { options: { digitCount: 2 } }, "10"],
  ["99.99", { options: { digitCount: 3 } }, "100"],
  ["3.5", { precision: 4, options: { digitCount: 6 } }, "3.500'00"],
  ["0.001", { options: { significant: 3 } }, "0.001"],
  ["112", { options: { significant: 2 } }, "110"],
  ["1999", { options: { significant: 2 } }, "2,000"],
  ["1999.9", { options: { significant: 4 } }, "2,000"],
  ["112436", { options: { significant: 5 } }, "112,440"],
  ["1234567", { options: { significant: 5 } }, "1,234,600"],
  ["0.1999", { options: { significant: 3 } }, "0.200"],
  ["12.5", { options: { significant: 2 } }, "13"],
  ["0.0005", { options: { significant: 1 } }, "0.000'5"],
  ["9.99", { options: { significant: 2 } }, "10"],
  ["0", { options: { significant: 3 } }, "0"],
  ["0.000", { options: { significant: 2 } }, "0.000"],
  ["100", { options: { significant: 5 } }, "100"],
  ["0.5", { options: { significant: 1 } }, "0.5"],
  ["99.5", { options: { significant: 2 } }, "100"],
  ["327428.7432878432992", { options: { significant: 9 } }, "327,428.743"],
  ["1.23456", { options: { significant: 3 } }, "1.23"],
  ["0.99", { options: { significant: 1 } }, "1"],
  ["1234.5678", { precision: 1 }, "1,234.5"],
  ["1234.5678", { options: { precision: 3 } }, "1,234.567"],
  ["1234.5678", { precision: 1, options: { precision: 3 } }, "1,234.5"],
  ["0.999", { precision: 2 }, "0.99"],
  ["-3.999", { precision: 1 }, "-3.9"],
  ["5", { precision: 3 }, "5.000"],
  ["5.25", { options: { precision: 0 } }, "5"],
  ["12", { precision: 0 }, "12"],
  ["1.9999", { options: { precision: 2, significant: 3 } }, "1.99"],
  ["1.5e10", {}, "15,000,000,000"],
  ["1e-3", {}, "0.001"],
  ["1E5", {}, "100,000"],
  ["1.5e+2", {}, "150"],
  ["-0", {}, "-0"],
  ["+5", {}, "5"],
  ["-5", {}, "-5"],
  [".5", {}, "0.5"],
  ["5.", {}, "5"],
  ["007", {}, "7"],
  ["0.0", {}, "0.0"],
  ["123.4e-2", {}, "1.234"],
  ["1e5", { precision: 2 }, "100,000.00"],
  ["32", { options: { paddingDigits: 6, group: " ", groupDigits: 3 } }, "000 032"],
  ["32", { options: { padding: " ", paddingDigits: 6, groupDigits: 10 } }, "    32"],
  ["32123", { options: { paddingGroupDigits: 4, groupDigits: 10 } }, "00032123"],
  ["32123", { options: { paddingGroupDigits: 4, group: " ", groupDigits: 3 } }, "00 032 123"],
  ["32", { options: { padding: "ab", paddingDigits: 4 } }, "a,a32"],
  ["32", { options: { padding: "", paddingDigits: 4 } }, "0,032"],
  ["123456", { options: { paddingDigits: 3 } }, "123,456"],
  ["7", { options: { paddingGroupDigits: 3, groupDigits: 0 } }, "007"],
  ["1234.5", { options: { paddingDigits: 8, padding: "*" } }, "**,**1,234.5"],
  ["5", { options: { paddingDigits: 3, numberSign: "plus" } }, "+005"],
  ["14236.39239", { options: { numberSign: "plus" } }, "+14,236.392'39"],
  ["-14236.39239", { options: { numberSign: "plus" } }, "-14,236.392'39"],
  ["0", { options: { numberSign: "plus" } }, "+0"],
  ["-0", { options: { numberSign: "plus" } }, "-0"],
  ["5", { options: { numberSign: "minus" } }, "5"],
  ["5", { precision: 0, options: { numberSign: "plus" } }, "+5"],
];

describe("measured on the oracle", () => {
  it.each(MEASURED)("%s with %j", (value, formatter, expected) => {
    const format = resolveNumberFormat(formatter, "asciimath");
    if (format === null) throw new Error("expected an active formatter");
    expect(applyNumberFormat(value, format)).toBe(expected);
  });
});

describe("issue 729 base conversion profiles", () => {
  const profiles: Record<string, FormatterSymbolOptions> = {
    hexBytes: {
      base: 16,
      basePostfix: "h",
      groupDigits: 2,
      group: "h ",
      paddingDigits: 2,
      paddingGroupDigits: 2,
      hexCapital: true,
      significant: 2,
    },
    hex0x: {
      base: 16,
      basePrefix: "0x",
      groupDigits: 2,
      group: " 0x",
      paddingGroupDigits: 2,
      hexCapital: true,
      significant: 2,
    },
    octal: {
      base: 8,
      basePrefix: "\\",
      groupDigits: 3,
      group: "\\",
      paddingGroupDigits: 3,
      significant: 3,
    },
    binary: {
      base: 2,
      basePostfix: "b",
      groupDigits: 4,
      group: " ",
      paddingGroupDigits: 4,
      significant: 4,
    },
    unicode: {
      base: 16,
      basePrefix: "U+",
      groupDigits: 4,
      paddingGroupDigits: 4,
      hexCapital: true,
      significant: 4,
    },
  };
  const cases: readonly (readonly [string, readonly (readonly [string, string])[]])[] = [
    [
      "23",
      [
        ["hexBytes", "17h"],
        ["hex0x", "0x17"],
        ["octal", "\\027"],
        ["binary", "0001 0111b"],
        ["unicode", "U+0017"],
      ],
    ],
    [
      "234",
      [
        ["hexBytes", "EAh"],
        ["hex0x", "0xEA"],
        ["octal", "\\352"],
        ["binary", "1110 1010b"],
        ["unicode", "U+00EA"],
      ],
    ],
    [
      "23456",
      [
        ["hexBytes", "5Bh A0h"],
        ["hex0x", "0x5B 0xA0"],
        ["octal", "\\055\\640"],
        ["binary", "0101 1011 1010 0000b"],
        ["unicode", "U+5BA0"],
      ],
    ],
    [
      "123456",
      [
        ["hexBytes", "01h E2h 40h"],
        ["hex0x", "0x01 0xE2 0x40"],
        ["octal", "\\361\\100"],
        ["binary", "0001 1110 0010 0100 0000b"],
        ["unicode", "U+0001,E240"],
      ],
    ],
  ];

  it.each(cases)("renders %s with exact converted digits", (value, rows) => {
    for (const [profile, expected] of rows) {
      const options = profiles[profile];
      if (options === undefined) throw new Error("unknown profile");
      const format = resolveNumberFormat({ options }, "asciimath");
      if (format === null) throw new Error("expected an active formatter");
      expect(applyNumberFormat(value, format)).toBe(expected);
    }
  });
});

describe("option validation", () => {
  const refuses = (formatter: FormatterOptions, pattern: RegExp) => {
    expect(() => resolveNumberFormat(formatter, "asciimath")).toThrow(RenderError);
    expect(() => resolveNumberFormat(formatter, "asciimath")).toThrow(pattern);
  };

  it("refuses a negative or non-integer precision, keyword or option", () => {
    refuses({ precision: -1 }, /formatter option :precision/);
    refuses({ precision: 1.5 }, /formatter option :precision/);
    refuses({ options: { precision: -2 } }, /formatter option :precision/);
  });

  it("refuses a negative or non-integer count", () => {
    for (const [key, ruby] of [
      ["significant", "significant"],
      ["digitCount", "digit_count"],
      ["paddingDigits", "padding_digits"],
      ["paddingGroupDigits", "padding_group_digits"],
    ] as const) {
      refuses({ options: { [key]: -1 } }, new RegExp(ruby));
      refuses({ options: { [key]: 1.5 } }, new RegExp(ruby));
      refuses({ options: { [key]: "3" } } as never, new RegExp(key));
    }
  });

  it("refuses differing paddingDigits and paddingGroupDigits widths", () => {
    // The gem raises ConfigurationError (conflicting_formatter_options) when
    // the two widths are supplied but do not state the same positive width.
    refuses({ options: { paddingDigits: 3, paddingGroupDigits: 2 } }, /cannot be used together/);
    refuses({ options: { paddingDigits: 0, paddingGroupDigits: 0 } }, /cannot be used together/);
  });

  it("accepts equal positive padding widths and pads to the group multiple", () => {
    const format = resolveNumberFormat(
      { options: { paddingDigits: 2, paddingGroupDigits: 2, groupDigits: 2, group: " " } },
      "asciimath",
    );
    if (format === null) throw new Error("expected an active formatter");
    expect(applyNumberFormat("12345", format)).toBe("01 23 45");
  });

  it("refuses a non-string padding and number sign", () => {
    refuses({ options: { padding: 0 } } as never, /padding/);
    refuses({ options: { numberSign: true } } as never, /number_sign/);
  });
});
