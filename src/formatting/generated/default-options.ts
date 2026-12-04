/**
 * GENERATED FILE — do not edit, regenerate.
 *
 * Emitted by scripts/generate-formatting-data.rb from the Plurimath Ruby gem, the oracle
 * (ARCHITECTURE.md §1).
 * What it was generated from is in `src/formatting/generated/provenance.ts`.
 *
 * `Formatter::Standard::DEFAULT_OPTIONS` (`standard.rb`) — the option
 * vocabulary every engine mirrors, with the standard profile's own
 * values. Read from the Ruby engine's export (`exports/number-formatter.json`,
 * its `default_options` section), re-derived through the loaded gem
 * before emission (`verify_export!`).
 *
 * The profile's `defaults:` layer — the values `Formatter::Standard`
 * places above the locale config and below any authority — is this
 * vocabulary minus `precision` and `digitCount` (`apply_default_symbols`,
 * `standard.rb:65`; `DEFAULTS_LAYER_KEYS` in `src/formatting/number-format.ts`
 * selects them). The base profile (`NumberFormatter`) has no defaults:
 * its `fractionGroup`/`fractionGroupDigits` fallbacks are none, where
 * this profile states `"'"` and 3.
 *
 * Keys are the port's option names; a value that was a Ruby Symbol
 * (`:isolate`, `:basic`) travels as its string, a nil as `null`.
 */

/**
 * `Formatter::Standard::DEFAULT_OPTIONS`, 17 keys, in the export's order.
 */
export const STANDARD_DEFAULT_OPTIONS: Readonly<Record<string, string | number | null>> = {
  decimal: ".",
  digitCount: 0,
  e: "e",
  exponentSign: null,
  fractionGroup: "'",
  fractionGroupDigits: 3,
  group: ",",
  groupDigits: 3,
  hanging: "isolate",
  minimumGroupingDigits: 1,
  notation: "basic",
  numberSign: null,
  padding: "0",
  precision: 0,
  secondaryGroupDigits: 0,
  significant: 0,
  times: "x",
};
