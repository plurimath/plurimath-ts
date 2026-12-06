/**
 * `Formatter::Numbers::SymbolResolver` (`symbol_resolver.rb`) — merges the
 * symbol layers for one formatter call into a fresh symbol hash, later layers
 * winning:
 *
 *   locale config ⊕ profile defaults ⊕ number authority ⊕ caller symbols ⊕
 *   `localize_number` template
 *
 * (the per-call inline options are merged over the result by the caller, as
 * `NumberFormatter#symbols_for` does with `format`).
 *
 * **The locale layer** is `SymbolResolver#locale_symbols`'s own law
 * (`symbol_resolver.rb:45`): rhoella first, the table as the fallback —
 *
 *   rhoella_locale_symbols || SupportedLocales::LOCALES[locale]
 *
 * CLDR 49 through rhoella is the locale-symbol authority (plurimath#641). When
 * a rhoella `numberFormat` is attached (`useRhoellaNumberFormat`, below — the
 * runtime the Ruby engine reaches with `require "rhoella"`), the locale's
 * symbols come from it, with the grouping its decimal pattern states, read off
 * the record exactly as the gem reads `Rhoella.number_format`. Without one —
 * the runtimes that cannot load rhoella, and every bundle that attaches none —
 * the generated table `../generated/locale-number-config.ts` answers: every
 * supported locale's CLDR number config as the Ruby engine resolved it through
 * rhoella, exported from the Ruby SSOT. `test/formatting/number-formatter-
 * rhoella.spec.ts` holds the two paths to the same answer for every locale.
 * The locale symbols are `decimal`, `group`, `plusSign`, `minusSign` and
 * `percentSign` (`table_keys`), plus the grouping the decimal pattern states:
 * `groupDigits` (the primary size), `secondaryGroupDigits` when the pattern
 * has one and `minimumGroupingDigits` when it is above the CLDR default of 1.
 *
 * **The defaults layer** is the profile's own values (`Formatter::Standard`'s,
 * `number-format.ts`): above the locale, below any authority.
 */

import { LOCALE_NUMBER_CONFIGS } from "../generated/locale-number-config";
import { parseStringFormat } from "../string-format";

/** One symbol layer: option keys (`groupDigits`, `hanging`, ...) with `null` for Ruby's nil. */
export type SymbolHash = Readonly<Record<string, unknown>>;

/**
 * The surface this leaf needs of rhoella's `numberFormat(locale)`: the number
 * config record — `symbols`, `grouping`, `minimum_grouping_digits` — or `null`
 * for a locale the data lacks.
 */
export type RhoellaNumberFormat = (locale: string) => Record<string, unknown> | null;

/** `table_keys`: the symbol keys a locale config contributes. */
const LOCALE_SYMBOL_KEYS = ["decimal", "group", "plusSign", "minusSign", "percentSign"] as const;

let rhoellaNumberFormat: RhoellaNumberFormat | null = null;

/**
 * Attaches rhoella's `numberFormat` as the locale-symbol authority, or
 * detaches it with `null` so the generated table answers again. The runtime
 * is the caller's to construct — `rhoella`'s `useCldrData` fed by the
 * `rhoella-cldr` reader, as the parser stages are initialized by their callers.
 */
export function useRhoellaNumberFormat(source: RhoellaNumberFormat | null): void {
  rhoellaNumberFormat = source;
}

export interface SymbolLayers {
  /** `NumberFormatter` `symbols:` — the caller's override symbols. */
  readonly symbols: SymbolHash | null;
  /** `NumberFormatter` `localize_number:` — the `string_format:` template, or `null`. */
  readonly localizeNumber: string | null;
  /** `NumberFormatter` `defaults:` — the profile's own values (`Formatter::Standard`), or `null`. */
  readonly defaults: SymbolHash | null;
}

/**
 * `Hash#merge` over symbol layers: own enumerable keys, later layers winning;
 * a key holding `null` is a stated nil and wins too (an explicit `decimal: nil`
 * renders without a separator), where `undefined` is "not given" and does not.
 */
export function mergeSymbols(...layers: readonly (SymbolHash | null | undefined)[]): SymbolHash {
  const merged: Record<string, unknown> = {};
  for (const layer of layers) {
    if (layer === null || layer === undefined) continue;
    for (const [key, value] of Object.entries(layer)) {
      if (value !== undefined) merged[key] = value;
    }
  }
  return merged;
}

/**
 * `SymbolResolver#locale_symbols` (`symbol_resolver.rb:45`): the locale's
 * resolved number config, projected onto the symbol keys — rhoella's when a
 * source is attached and answers, else the table's. An unsupported locale
 * reaches nothing here (`NumberFormatter#supported_locale` has already fallen
 * back to `en`), so a missing table entry is the empty layer.
 */
export function localeSymbols(locale: string): SymbolHash {
  return rhoellaLocaleSymbols(locale) ?? tableLocaleSymbols(locale);
}

/**
 * `SymbolResolver#rhoella_locale_symbols` (`symbol_resolver.rb:50`): the
 * attached rhoella's config for the locale, its symbols projected onto
 * `table_keys` and the grouping its decimal pattern states (`grouping_config`).
 * `null` when no source is attached, when it answers `null`, when it carries
 * no symbols, and when it raises its `CldrError` (no data installed, a seal
 * mismatch) — the gem rescues that, and `LoadError`, the same way, and the
 * table answers. Any other error is not rhoella's to swallow and propagates.
 */
function rhoellaLocaleSymbols(locale: string): SymbolHash | null {
  if (rhoellaNumberFormat === null) return null;
  let config: Record<string, unknown> | null;
  try {
    config = rhoellaNumberFormat(locale);
  } catch (error) {
    if (error instanceof Error && error.name === "CldrError") return null;
    throw error;
  }
  if (config === null) return null;
  const symbols = config.symbols;
  if (symbols === null || typeof symbols !== "object") return null;
  const record = symbols as Record<string, unknown>;
  const projected: Record<string, unknown> = {};
  for (const key of LOCALE_SYMBOL_KEYS) {
    const value = record[key];
    // `if symbols[key.to_s]`: only Ruby's nil and false are skipped — an
    // empty string is a stated symbol and stays.
    if (value !== null && value !== undefined && value !== false) projected[key] = value;
  }
  return mergeSymbols(projected, groupingConfig(config));
}

/**
 * `grouping_config`: the primary size always (a stated nil when the pattern
 * groups nothing), the secondary size when the config states one, and the
 * minimum-grouping rule when it is above the CLDR default of 1.
 */
function groupingConfig(config: Record<string, unknown>): SymbolHash {
  const grouping = (config.grouping ?? {}) as Record<string, unknown>;
  const resolved: Record<string, unknown> = { groupDigits: grouping.primary ?? null };
  if (grouping.secondary) resolved.secondaryGroupDigits = grouping.secondary;
  const minimum = Number(config.minimum_grouping_digits ?? 0);
  if (minimum > 1) resolved.minimumGroupingDigits = minimum;
  return resolved;
}

function tableLocaleSymbols(locale: string): SymbolHash {
  const config = LOCALE_NUMBER_CONFIGS.get(locale);
  if (config === undefined) return {};

  const [decimal, group, groupDigits, secondary, minimum, plus, minus, percent] = config;
  return mergeSymbols({
    decimal,
    group,
    plusSign: plus,
    minusSign: minus,
    percentSign: percent,
    groupDigits,
    secondaryGroupDigits: secondary ?? undefined,
    minimumGroupingDigits: minimum ?? undefined,
  });
}

/**
 * `SymbolResolver#resolve` (`symbol_resolver.rb:23`), with the authority's
 * options (already resolved for the locale and the named format) as the layer
 * between the defaults and the caller's symbols. The template's overrides come
 * last, over everything (`localize_number_symbols` — the template states the
 * grouping completely).
 */
export function resolveSymbols(
  locale: string,
  layers: SymbolLayers,
  authority: SymbolHash,
): SymbolHash {
  return mergeSymbols(
    localeSymbols(locale),
    layers.defaults,
    authority,
    layers.symbols,
    layers.localizeNumber === null
      ? null
      : (parseStringFormat(layers.localizeNumber) as SymbolHash | null),
  );
}
