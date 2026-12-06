/**
 * The locale-symbol authority on the rhoella path (plurimath-ts#241; plurimath#664
 * addendum C). The Ruby engine's config path is rhoella's `number_format` first,
 * the table as the fallback (`SymbolResolver#locale_symbols`); this port's
 * `useRhoellaNumberFormat` is that path, and the generated CLDR table is its
 * fallback. The runtime is the caller's to construct — here it is the published
 * `rhoella` fed by the published `rhoella-cldr` data, as a host supplies them.
 *
 * With it attached, every supported locale resolves to the symbols the table
 * records (the table is the Ruby engine's own resolution through rhoella), and
 * the 45-case export replays unchanged. Without a source, with one that answers
 * `null`, and with one that raises its `CldrError`, the table answers, as the gem
 * falls back; any other error propagates.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Cldr, numberFormat, useCldrData } from "rhoella";
import { artifactsPath } from "rhoella-cldr";
import { afterAll, describe, expect, it } from "vitest";
import { LOCALE_NUMBER_CONFIGS } from "../../src/formatting/generated/locale-number-config";
import { ConfigurationError, useRhoellaNumberFormat } from "../../src/formatting/index";
import { localeSymbols } from "../../src/formatting/numbers/symbol-resolver";
import { type ExportedCase, resolveCase } from "./number-formatter-replay";

const EXPORT = JSON.parse(
  readFileSync(join(__dirname, "../fixtures/number-formatter/number-formatter.json"), "utf8"),
) as { readonly cases: readonly ExportedCase[] };

type Symbols = ReturnType<typeof localeSymbols>;

/** The table's answer per locale, taken before any source is attached. */
const TABLE = [...LOCALE_NUMBER_CONFIGS.keys()].map(
  (locale) => [locale, { ...localeSymbols(locale) }] as const,
);

/** A host's construction of the runtime: rhoella reading the shipped data. */
function attachPublishedRhoella(): void {
  const directory = artifactsPath();
  useCldrData((path) => readFileSync(join(directory, path), "utf8"));
  useRhoellaNumberFormat(numberFormat);
}

function expectTheTableAnswers(): void {
  for (const [locale, table] of TABLE) expect(localeSymbols(locale), locale).toEqual(table);
}

describe("rhoella's numberFormat on the config path", () => {
  afterAll(() => {
    useRhoellaNumberFormat(null);
    useCldrData(null);
  });

  it("resolves every supported locale to the symbols the table records", () => {
    // The table is the Ruby engine's resolution through rhoella; rhoella-ts
    // reading the same bake (rhoella-cldr 0.2.4, CLDR 49.0.0) must agree with
    // it on every locale, or the table is stale against its own authority.
    expect(TABLE).toHaveLength(96);
    attachPublishedRhoella();
    for (const [locale] of TABLE) {
      expect(Cldr.numberFormat(locale), locale).not.toBeNull();
    }
    expectTheTableAnswers();
  });

  it("replays the export's cases unchanged through the runtime", () => {
    attachPublishedRhoella();
    let outputs = 0;
    for (const kase of EXPORT.cases) {
      if (kase.error === undefined) {
        expect(resolveCase(kase), kase.id).toBe(kase.expected);
        outputs += 1;
        continue;
      }
      expect(() => resolveCase(kase), kase.id).toThrow(ConfigurationError);
    }
    expect(outputs).toBe(41);
  });
});

describe("the fallback law (`rhoella_locale_symbols || table`)", () => {
  afterAll(() => useRhoellaNumberFormat(null));

  it("answers from the table with no source attached", () => {
    useRhoellaNumberFormat(null);
    expectTheTableAnswers();
  });

  it("answers from the table when rhoella has no config for the locale", () => {
    useRhoellaNumberFormat(() => null);
    expectTheTableAnswers();
  });

  it("answers from the table when rhoella carries no symbols", () => {
    useRhoellaNumberFormat(() => ({ grouping: { primary: 3 } }));
    expectTheTableAnswers();
  });

  it("answers from the table when rhoella raises its CldrError", () => {
    // No data installed, or a seal mismatch: the gem rescues CldrError and
    // LoadError alike, and the table answers.
    useRhoellaNumberFormat(() => {
      throw Object.assign(new Error("no CLDR data available"), { name: "CldrError" });
    });
    expectTheTableAnswers();
  });

  it("lets any other error propagate", () => {
    useRhoellaNumberFormat(() => {
      throw new TypeError("not rhoella's to swallow");
    });
    expect(() => localeSymbols("en")).toThrow("not rhoella's to swallow");
  });

  it("reads the record as the gem does: stated symbols kept, nil and false skipped", () => {
    // `table_keys.filter_map { |key, value| if symbols[key] }`: an empty string
    // is a symbol in Ruby and stays; nil and false go. `grouping_config` states
    // the primary size always, the secondary and the minimum when present.
    useRhoellaNumberFormat(() => ({
      symbols: { decimal: "", group: false, plusSign: "+", minusSign: null, percentSign: "%" },
      grouping: { primary: null, secondary: 2 },
      // biome-ignore lint/style/useNamingConvention: rhoella's record keys are the gem's.
      minimum_grouping_digits: "2",
    }));
    const symbols: Symbols = localeSymbols("en");
    expect(symbols).toEqual({
      decimal: "",
      plusSign: "+",
      percentSign: "%",
      groupDigits: null,
      secondaryGroupDigits: 2,
      minimumGroupingDigits: 2,
    });
  });
});
