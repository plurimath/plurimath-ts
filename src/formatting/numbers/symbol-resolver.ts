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
 * **The locale layer** is the generated table `../generated/locale-number-
 * config.ts`: every supported locale's CLDR number config as the Ruby engine
 * resolves it (rhoella's `number_format`, or the hand table where rhoella has
 * none — the resolver's own order), exported from the Ruby SSOT. The gem reads
 * rhoella at runtime; this port reads the same config as data, which is what
 * the gem's no-rhoella runtimes (Opal) do with `SupportedLocales::LOCALES` —
 * the fallback law the formatter shares with the logifos renderer. The locale
 * symbols are `decimal`, `group`, `plusSign`, `minusSign` and `percentSign`
 * (`table_keys`), plus the grouping the decimal pattern states: `groupDigits`
 * (the primary size), `secondaryGroupDigits` when the pattern has one and
 * `minimumGroupingDigits` when it is above the CLDR default of 1.
 *
 * **The defaults layer** is the profile's own values (`Formatter::Standard`'s,
 * `number-format.ts`): above the locale, below any authority.
 */

import { LOCALE_NUMBER_CONFIGS } from "../generated/locale-number-config";
import { parseStringFormat } from "../string-format";

/** One symbol layer: option keys (`groupDigits`, `hanging`, ...) with `null` for Ruby's nil. */
export type SymbolHash = Readonly<Record<string, unknown>>;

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
 * `SymbolResolver#rhoella_locale_symbols` / `#locale_symbols` (`symbol_resolver.rb:50`):
 * the locale's resolved number config, projected onto the symbol keys. An
 * unsupported locale reaches nothing here (`NumberFormatter#supported_locale`
 * has already fallen back to `en`), so a missing entry is the empty layer.
 */
export function localeSymbols(locale: string): SymbolHash {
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
