/**
 * GENERATED FILE — do not edit, regenerate.
 *
 * Emitted by scripts/generate-formatting-data.rb from the Plurimath Ruby gem, the oracle
 * (ARCHITECTURE.md §1).
 * What it was generated from is in `src/formatting/generated/provenance.ts`.
 *
 * Every supported locale's resolved CLDR number config — the formatter's
 * locale layer (`SymbolResolver#rhoella_locale_symbols` /
 * `#locale_symbols`, `symbol_resolver.rb`): rhoella's `number_format` as
 * the Ruby engine resolves it, or the hand table where rhoella has none
 * (the resolver's own order). Read from the Ruby engine's export
 * (`exports/number-formatter.json`, plurimath-testsuite — its `locales`
 * section IS `SymbolResolver.new(locale, symbols: {}, localize_number:
 * nil).resolve` for every `SupportedLocales` key), re-derived through the
 * loaded gem before emission (`verify_export!`).
 *
 * This is the FORMATTER's table, not the grammars' (`./locale-decimals.ts`
 * is the hand table's decimal marker): the two disagree for `ar` and `fa`
 * (`٫`/`٬` by hand, `.`/`,` by rhoella) and for `it-CH` (U+2019 by hand,
 * `'` by rhoella). The gem reads rhoella at runtime and accepts every
 * CLDR locale it carries; this port reads the same config as data for the
 * 96 `SupportedLocales` entries — the fallback law the gem's no-rhoella
 * runtimes (Opal) follow with the hand table.
 *
 * Each tuple is one locale's config, positional: `decimal`, `group`,
 * `group_digits` (the primary grouping size), `secondary_group_digits`
 * (`null` when the pattern states none — the Indian 3-2-2 pattern carries
 * 2), `minimum_grouping_digits` (`null` when it is the CLDR default of
 * 1; `es`, `pt-PT` and `it-CH` carry 2), then the `plusSign`, `minusSign`
 * and `percentSign` the config states (`null` when absent).
 */

/**
 * One locale's resolved number config, positional — see the module doc for
 * the column order.
 */
export type LocaleNumberConfig = readonly [
  decimal: string,
  group: string,
  groupDigits: number,
  secondaryGroupDigits: number | null,
  minimumGroupingDigits: number | null,
  plusSign: string | null,
  minusSign: string | null,
  percentSign: string | null,
];

/**
 * Locale key -> its config: 96 entries, the gem's `SupportedLocales`
 * declaration order. A `Map`, like every other keyed table here: Biome
 * unquotes a PascalCase key and `useNamingConvention` then rejects it, so a
 * keyed object literal cannot be both formatted and linted.
 */
export const LOCALE_NUMBER_CONFIGS: ReadonlyMap<string, LocaleNumberConfig> = new Map([
  ["sr-Cyrl-ME", [",", ".", 3, null, null, "+", "-", "%"]],
  ["sr-Latn-ME", [",", ".", 3, null, null, "+", "-", "%"]],
  ["zh-Hant", [".", ",", 3, null, null, "+", "-", "%"]],
  ["en-001", [".", ",", 3, null, null, "+", "-", "%"]],
  ["en-150", [".", ",", 3, null, null, "+", "-", "%"]],
  ["pt-PT", [",", "\u00a0", 3, null, 2, "+", "-", "%"]],
  ["nl-BE", [",", ".", 3, null, null, "+", "-", "%"]],
  ["it-CH", [".", "'", 3, null, 2, "+", "-", "%"]],
  ["fr-BE", [",", "\u202f", 3, null, null, "+", "-", "%"]],
  ["fr-CA", [",", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["fr-CH", [",", "'", 3, null, null, "+", "-", "%"]],
  ["de-AT", [",", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["de-CH", [".", "'", 3, null, null, "+", "-", "%"]],
  ["en-AU", [".", ",", 3, null, null, "+", "-", "%"]],
  ["en-CA", [".", ",", 3, null, null, "+", "-", "%"]],
  ["en-GB", [".", ",", 3, null, null, "+", "-", "%"]],
  ["en-IE", [".", ",", 3, null, null, "+", "-", "%"]],
  ["en-IN", [".", ",", 3, 2, null, "+", "-", "%"]],
  ["en-NZ", [".", ",", 3, null, null, "+", "-", "%"]],
  ["en-SG", [".", ",", 3, null, null, "+", "-", "%"]],
  ["en-US", [".", ",", 3, null, null, "+", "-", "%"]],
  ["en-ZA", [",", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["es-419", [".", ",", 3, null, null, "+", "-", "%"]],
  ["es-AR", [",", ".", 3, null, null, "+", "-", "%"]],
  ["es-CO", [",", ".", 3, null, null, "+", "-", "%"]],
  ["es-MX", [".", ",", 3, null, null, "+", "-", "%"]],
  ["es-US", [".", ",", 3, null, null, "+", "-", "%"]],
  ["fil", [".", ",", 3, null, null, "+", "-", "%"]],
  ["af", [",", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["ar", [".", ",", 3, null, null, "\u200e+", "\u200e-", "\u200e%\u200e"]],
  ["az", [",", ".", 3, null, null, "+", "-", "%"]],
  ["be", [",", "\u00a0", 3, null, 2, "+", "-", "%"]],
  ["bg", [",", "\u00a0", 3, null, 2, "+", "-", "%"]],
  ["bn", [".", ",", 3, 2, null, "+", "-", "%"]],
  ["bo", [".", ",", 3, null, null, "+", "-", "%"]],
  ["bs", [",", ".", 3, null, null, "+", "-", "%"]],
  ["ca", [",", ".", 3, null, null, "+", "-", "%"]],
  ["cs", [",", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["cy", [".", ",", 3, null, null, "+", "-", "%"]],
  ["da", [",", ".", 3, null, null, "+", "-", "%"]],
  ["de", [",", ".", 3, null, null, "+", "-", "%"]],
  ["el", [",", ".", 3, null, null, "+", "-", "%"]],
  ["en", [".", ",", 3, null, null, "+", "-", "%"]],
  ["eo", [",", "\u202f", 3, null, null, "+", "-", "%"]],
  ["es", [",", ".", 3, null, 2, "+", "-", "%"]],
  ["et", [",", "\u00a0", 3, null, 2, "+", "−", "%"]],
  ["eu", [",", ".", 3, null, null, "+", "−", "%"]],
  ["fa", [".", ",", 3, null, null, "\u200e+", "\u200e−", "%"]],
  ["fi", [",", "\u00a0", 3, null, null, "+", "−", "%"]],
  ["fr", [",", "\u202f", 3, null, null, "+", "-", "%"]],
  ["ga", [".", ",", 3, null, null, "+", "-", "%"]],
  ["gl", [",", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["gu", [".", ",", 3, 2, null, "+", "-", "%"]],
  ["he", [".", ",", 3, null, null, "\u200e+", "\u200e-", "%"]],
  ["hi", [".", ",", 3, 2, null, "+", "-", "%"]],
  ["hr", [",", ".", 3, null, null, "+", "−", "%"]],
  ["hu", [",", "\u00a0", 3, null, 2, "+", "-", "%"]],
  ["hy", [",", "\u00a0", 3, null, 2, "+", "-", "%"]],
  ["id", [",", ".", 3, null, null, "+", "-", "%"]],
  ["is", [",", ".", 3, null, null, "+", "-", "%"]],
  ["it", [",", ".", 3, null, 2, "+", "-", "%"]],
  ["ja", [".", ",", 3, null, null, "+", "-", "%"]],
  ["ka", [",", "\u00a0", 3, null, 2, "+", "-", "%"]],
  ["kk", [",", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["km", [".", ",", 3, null, null, "+", "-", "%"]],
  ["kn", [".", ",", 3, null, null, "+", "-", "%"]],
  ["ko", [".", ",", 3, null, null, "+", "-", "%"]],
  ["lo", [",", ".", 3, null, null, "+", "-", "%"]],
  ["lt", [",", "\u00a0", 3, null, null, "+", "−", "%"]],
  ["lv", [",", "\u00a0", 3, null, 2, "+", "-", "%"]],
  ["mk", [",", ".", 3, null, null, "+", "-", "%"]],
  ["mr", [".", ",", 3, 2, null, "+", "-", "%"]],
  ["ms", [".", ",", 3, null, null, "+", "-", "%"]],
  ["mt", [".", ",", 3, null, null, "+", "-", "%"]],
  ["my", [".", ",", 3, null, null, "+", "-", "%"]],
  ["nb", [",", "\u00a0", 3, null, null, "+", "−", "%"]],
  ["nl", [",", ".", 3, null, null, "+", "-", "%"]],
  ["pl", [",", "\u00a0", 3, null, 2, "+", "-", "%"]],
  ["pt", [",", ".", 3, null, null, "+", "-", "%"]],
  ["ro", [",", ".", 3, null, null, "+", "-", "%"]],
  ["ru", [",", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["sk", [",", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["sl", [",", ".", 3, null, 2, "+", "−", "%"]],
  ["sq", [",", "\u00a0", 3, null, 2, "+", "-", "%"]],
  ["sr", [",", ".", 3, null, null, "+", "-", "%"]],
  ["sv", [",", "\u00a0", 3, null, null, "+", "−", "%"]],
  ["sw", [".", ",", 3, null, null, "+", "-", "%"]],
  ["ta", [".", ",", 3, 2, null, "+", "-", "%"]],
  ["th", [".", ",", 3, null, null, "+", "-", "%"]],
  ["tr", [",", ".", 3, null, null, "+", "-", "%"]],
  ["uk", [",", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["ur", [".", ",", 3, null, null, "\u200e+", "\u200e-", "٪"]],
  ["vi", [",", ".", 3, null, null, "+", "-", "%"]],
  ["xh", [".", "\u00a0", 3, null, null, "+", "-", "%"]],
  ["zh", [".", ",", 3, null, null, "+", "-", "%"]],
  ["zu", [".", ",", 3, null, null, "+", "-", "%"]],
]);
