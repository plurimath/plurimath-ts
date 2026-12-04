/**
 * GENERATED FILE — do not edit, regenerate.
 *
 * Emitted by scripts/generate-formatting-data.rb from the Plurimath Ruby gem, the oracle
 * (ARCHITECTURE.md §1).
 * What it was generated from is in `src/formatting/generated/provenance.ts`.
 *
 * The option-key mapping between the Ruby engine's export (the gem's
 * snake_case option keys) and this port's option vocabulary
 * (`FormatterSymbolOptions`' camelCase members, number-format.ts), one
 * entry per key. Emitted from the mapping the generator itself applies
 * when it reads the export — `mapped_options` refuses an export key it
 * does not name, and `verify_export!` re-derives the export through the
 * loaded gem before emission, so the file cannot go stale against the
 * gem's vocabulary.
 *
 * `scripts/export-number-formatter.rb` writes hashes with the export's
 * keys; every engine translating them to its own vocabulary is exactly
 * the mapping this file states — a key the export carries and this file
 * does not name is a vocabulary change to make deliberately.
 */

/**
 * Export key -> port option name (24 keys). A `Map`, like every
 * other keyed table here: Biome unquotes a PascalCase key and
 * `useNamingConvention` then rejects it, so a keyed object literal cannot be
 * both formatted and linted.
 */
export const OPTION_VOCABULARY: ReadonlyMap<string, string> = new Map([
  ["base", "base"],
  ["base_postfix", "basePostfix"],
  ["base_prefix", "basePrefix"],
  ["decimal", "decimal"],
  ["digit_count", "digitCount"],
  ["e", "e"],
  ["exponent_sign", "exponentSign"],
  ["extends", "extends"],
  ["fraction_group", "fractionGroup"],
  ["fraction_group_digits", "fractionGroupDigits"],
  ["group", "group"],
  ["group_digits", "groupDigits"],
  ["hanging", "hanging"],
  ["hex_capital", "hexCapital"],
  ["minimum_grouping_digits", "minimumGroupingDigits"],
  ["notation", "notation"],
  ["number_sign", "numberSign"],
  ["padding", "padding"],
  ["padding_digits", "paddingDigits"],
  ["padding_group_digits", "paddingGroupDigits"],
  ["precision", "precision"],
  ["secondary_group_digits", "secondaryGroupDigits"],
  ["significant", "significant"],
  ["times", "times"],
]);
