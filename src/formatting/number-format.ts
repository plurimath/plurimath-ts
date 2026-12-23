/**
 * The per-call `formatter:` render option — a 1:1 port of the gem's two
 * number-formatter entry points, `Formatter::Standard.new(locale:,
 * string_format:, options:, precision:)` (the `standard` profile, the default)
 * and `Plurimath::NumberFormatter.new(locale, localize_number:, symbols:,
 * precision:, authority:, format:)` (the `base` profile, `profile: "base"`),
 * each with `localized_number`'s per-call keywords (`NumberFormatCall`).
 * `resolveNumberFormat` below is construction and call fused, because a render
 * resolves its formatter once and applies it to every number.
 *
 * **The option vocabulary** is `Formatter::Standard::DEFAULT_OPTIONS`
 * (`standard.rb` — the SSOT every engine mirrors): the decimal and group
 * markers, integer- and fraction-side grouping (`Integer#format_groups`,
 * `Fraction#format_groups`), the digit-shaping keys (`precision`, `significant`,
 * `digitCount`, padding, `numberSign`), the notation keys (`notation`, `e`,
 * `times`, `exponentSign`), and since the number-authority work
 * `hanging`, `secondaryGroupDigits` and `minimumGroupingDigits` (CLDR grouping
 * config, `numbers/integer.ts`). Base notation (`base`, `basePrefix`,
 * `basePostfix`, `hexCapital`) is accepted as the gem's `FormatOptions` takes
 * it. The two reserved keys — `authority` (a number authority) and `format`
 * (the name of one of its formats) — travel in the `options` hash for the
 * standard profile and as their own keywords for the base one, exactly as the
 * gem's two constructors take them.
 *
 * **The symbol layers**, low → high (`SymbolResolver#resolve`,
 * `numbers/symbol-resolver.ts`): the locale's CLDR number config (generated
 * from the Ruby SSOT's export, `generated/locale-number-config.ts`) ⊕ the
 * profile's defaults (`Formatter::Standard`'s own values, `defaults:` —
 * nothing under the base profile) ⊕ the number authority (`numbers/
 * authorities.ts`: its `inherits` parents, its `languages[locale]`, its own
 * options, then the named format with its `extends` chain) ⊕ the caller's
 * symbols ⊕ the `stringFormat` template ⊕ the per-call inline `format` options.
 * Every layer is validated as one merged set, as `FormatOptions` does.
 *
 * **Refusals.** The formatter-option family — an invalid value for a
 * formatter option, the padding conflict, an unknown authority or format —
 * is the gem's `ConfigurationError`, text for text (`./errors.ts`), because
 * every engine must refuse the same way. The port's own `RenderError` wording
 * stays for what the gem does not raise: an option KEY this port does not
 * accept (`assertKnownOptions`), a typed value the gem would coerce (a numeric
 * String for a count, a non-Boolean non-String for a separator), an
 * unsupported base (`UnsupportedBase`), a non-numeric number value.
 *
 * **Locale.** `NumberFormatter#supported_locale` falls back to `en` for
 * anything the table lacks (unknown strings, `null`, non-strings) and never
 * raises, so this port never refuses a `locale` value either. Under the
 * standard profile the locale's `decimal`/`group`/grouping are still INERT —
 * byte-exact with the gem: `Formatter::Standard`'s defaults layer states all
 * of them, so `Standard.new(locale: "de")` renders `1234567.891` as
 * `"1,234,567.891"`, exactly like `"en"` (the gem's defect is logged in
 * TODO.plan/deferred.md, "Formatter::Standard ignores locale"). Under the base
 * profile the locale layer is live: `hi` groups `1234567` as `12,34,567` and
 * `es` leaves `1234` ungrouped (`minimumGroupingDigits` 2). `formatter.locale`
 * names a locale of the generated table — the 96 `SupportedLocales` entries;
 * the gem, reading rhoella at runtime, accepts every CLDR locale it carries.
 */

import { RenderError } from "../core/errors";
import { assertKnownOptions } from "../core/render-options";
import { conflictingFormatterOptions, invalidFormatterOption } from "./errors";
import { STANDARD_DEFAULT_OPTIONS } from "./generated/default-options";
import { LOCALE_NUMBER_CONFIGS } from "./generated/locale-number-config";
import { authorityOptionsFor } from "./numbers/authorities";
import {
  DEFAULT_BASE,
  DEFAULT_BASE_PREFIXES,
  type HexCapital,
  isSupportedBase,
  type NumberBase,
  resolveBaseNotation,
} from "./numbers/base-notation";
import { type FormattedNumber, formattedNumberText } from "./numbers/formatted-number";
import { formatFractionGroups } from "./numbers/fraction";
import { formatIntegerGroups, HANGING_MODES, type Hanging } from "./numbers/integer";
import {
  type FormattedNotation,
  formattedExponent,
  formattedNotationText,
  isFormattedNotation,
  NOTATIONS,
  type Notation,
  type NotationFormat,
  renderNotation,
} from "./numbers/notation";
import { formatNumber, type NumericOptions } from "./numbers/number-renderer";
import { Source } from "./numbers/source";
import {
  mergeSymbols,
  resolveSymbols,
  type SymbolHash,
  type SymbolLayers,
} from "./numbers/symbol-resolver";
import { renderNumberText, semanticBaseParts, type TextTarget } from "./numbers/text-renderer";

/** `FormatOptions::DEFAULT_GROUP_DIGITS` (`format_options.rb:12`) — the fallback when no layer states `group_digits`. */
const DEFAULT_GROUP_DIGITS = 3;
/** `FormatOptions::DEFAULT_PADDING` (`format_options.rb:13`). */
const DEFAULT_PADDING = "0";
/** `FormatOptions::DEFAULT_DECIMAL` (`format_options.rb:9`). */
const DEFAULT_DECIMAL_MARKER = ".";
/** `FormatOptions::DEFAULT_GROUP` (`format_options.rb:11`). */
const DEFAULT_GROUP_MARKER = ",";

/**
 * `Formatter::Standard#apply_default_symbols` (`standard.rb:65`): the
 * `DEFAULT_OPTIONS` keys that form the profile's `defaults:` layer — every
 * key of the vocabulary but `precision` and `digitCount`, which the profile
 * leaves to the caller and to the resolver. The values are the generated
 * `STANDARD_DEFAULT_OPTIONS` (`Formatter::Standard::DEFAULT_OPTIONS`), which is
 * why fraction-side grouping is ON by default under this profile and OFF under
 * the base one (`fraction_group`/`fraction_group_digits` have no `FormatOptions`
 * fallback of their own).
 */
export const DEFAULTS_LAYER_KEYS = [
  "fractionGroupDigits",
  "fractionGroup",
  "exponentSign",
  "groupDigits",
  "secondaryGroupDigits",
  "minimumGroupingDigits",
  "hanging",
  "padding",
  "numberSign",
  "significant",
  "notation",
  "decimal",
  "group",
  "times",
  "e",
] as const;

function standardDefaults(): SymbolHash {
  const defaults: Record<string, unknown> = {};
  for (const key of DEFAULTS_LAYER_KEYS) defaults[key] = STANDARD_DEFAULT_OPTIONS[key];
  return defaults;
}

/**
 * The `formatter.options` fields the numeric pipeline implements —
 * `Formatter::Standard::DEFAULT_OPTIONS`' vocabulary (`FormatterSymbolOptions`'s
 * members) and the base keys `base`, `basePrefix`, `basePostfix` and
 * `hexCapital`. Every key the hash accepts is accepted here; an unknown key is
 * refused by `assertKnownOptions` below, never silently accepted and ignored.
 */
export interface FormatterSymbolOptions {
  readonly decimal?: string;
  readonly group?: string;
  readonly groupDigits?: number;
  /**
   * CLDR `secondaryGroupingSize`: the width of every integer group above the
   * least-significant one (the Indian 3-2-2 pattern); `0`, the default, is none.
   */
  readonly secondaryGroupDigits?: number;
  /**
   * CLDR `minimumGroupingDigits` (UTS #35): a number with fewer than this many
   * digits plus `groupDigits` is not grouped at all; `1`, the default, is the
   * CLDR default.
   */
  readonly minimumGroupingDigits?: number;
  /**
   * `Formatter::Standard::DEFAULT_OPTIONS[:hanging]` — `"isolate"` (the
   * default) keeps a lone leading digit on its own (`1 234`); `"fold"` merges
   * it into the next group (`1234`, BIPM SI Brochure §5.4.4). Anything else is
   * the gem's `invalid_formatter_option` refusal.
   */
  readonly hanging?: string | null;
  readonly fractionGroup?: string;
  readonly fractionGroupDigits?: number;
  readonly precision?: number | null;
  readonly significant?: number;
  readonly digitCount?: number;
  readonly padding?: string | null;
  readonly paddingDigits?: number;
  readonly paddingGroupDigits?: number;
  readonly numberSign?: string | null;
  readonly notation?: string | null;
  readonly e?: string | null;
  readonly times?: string | null;
  readonly exponentSign?: string | null;
  /** 2, 8, 10 or 16; anything else is refused (the gem raises `UnsupportedBase`). */
  readonly base?: number | null;
  /** Given, even as `null`, it makes the base render as literal text (`base_prefix?`). */
  readonly basePrefix?: string | null;
  readonly basePostfix?: string | null;
  /** `true`, `"numbers_only"`, or anything else for none (`false`, `null`). */
  readonly hexCapital?: boolean | string | null;
  /**
   * Reserved (`Formatter::Standard#initialize`): the number authority the
   * profile typesets under — `metanorma`, `iso-80000-1`, `iso-2533`, `itu`,
   * `si-brochure`, `plain` (`numbers/authorities.ts`). `null` is none.
   */
  readonly authority?: string | null;
  /**
   * Reserved (`Formatter::Standard#initialize`): the name of one of the
   * authority's formats (`"iso-5"`, `"iso_5"` — names normalize `_` to `-`),
   * resolved under every call's inline options. A name without an authority
   * names nothing and is refused, as `NumberFormatter#named_format` does.
   */
  readonly format?: string | null;
}

/**
 * The `formatter:` render option — `Formatter::Standard.new(locale:,
 * string_format:, options:, precision:)`'s keyword shape (the default
 * profile), or `NumberFormatter.new`'s under `profile: "base"` (TODO.plan/
 * open-decisions.md, "plain options object", not a class instance). The two
 * profiles' members are the facade contract's: `locale`, `precision`,
 * `stringFormat` and `options` for the standard one; `locale`, `precision`,
 * `localizeNumber`, `localizerSymbols`, `authority` and `format` for the base
 * one. A key of the other profile is refused by name.
 */
export type FormatterOptions = StandardFormatterOptions | BaseFormatterOptions;

export interface StandardFormatterOptions {
  /** Omitted is the standard profile. */
  readonly profile?: "standard" | null;
  /** A locale of the generated table; anything else is `en`. See the module header ("Locale"). */
  readonly locale?: unknown;
  readonly options?: FormatterSymbolOptions | null;
  readonly precision?: number | null;
  /**
   * The gem's `string_format:` template (`./string-format.ts`). A String or
   * `null`; `NumberFormatter#validated_localize_number` raises
   * `ConfigurationError` for anything else, and so does this port.
   */
  readonly stringFormat?: string | null;
}

export interface BaseFormatterOptions {
  readonly profile: "base";
  readonly locale?: unknown;
  readonly precision?: number | null;
  /** `NumberFormatter` `localize_number:` — the template. */
  readonly localizeNumber?: string | null;
  /** `NumberFormatter` `symbols:` — the caller's override symbols. */
  readonly localizerSymbols?: FormatterSymbolOptions | null;
  /** `NumberFormatter` `authority:`. */
  readonly authority?: string | null;
  /** `NumberFormatter` `format:` — a named format of the authority. */
  readonly format?: string | null;
}

/**
 * `NumberFormatter#localized_number(number, locale:, precision:, format:,
 * authority:)` — the per-call keywords. An omitted keyword is the formatter's
 * own. `format` is the inline options hash or, with an authority selected, the
 * name of one of its formats; a String without an authority is refused.
 */
export interface NumberFormatCall {
  readonly locale?: unknown;
  readonly precision?: number | null;
  readonly format?: FormatterSymbolOptions | string | null;
  readonly authority?: string | null;
}

/** What a text renderer's `Number` kind file needs to render one value. */
export interface NumberFormat extends NumericOptions, NotationFormat {
  readonly decimal: string;
  readonly group: string;
  readonly groupDigits: number;
  readonly hanging: Hanging;
  readonly secondaryGroupDigits: number;
  readonly minimumGroupingDigits: number;
  readonly fractionGroup: string;
  readonly fractionGroupDigits: number;
}

/** The standard profile's members (`Formatter::Standard.new`'s keywords, plus the profile itself). */
const ACCEPTED_FORMATTER_KEYS: readonly string[] = [
  "profile",
  "locale",
  "options",
  "precision",
  "stringFormat",
];
/** The base profile's members (`NumberFormatter.new`'s keywords, plus the profile itself). */
const ACCEPTED_BASE_FORMATTER_KEYS: readonly string[] = [
  "profile",
  "locale",
  "precision",
  "localizeNumber",
  "localizerSymbols",
  "authority",
  "format",
];
const ACCEPTED_SYMBOL_KEYS: readonly string[] = [
  "decimal",
  "group",
  "groupDigits",
  "secondaryGroupDigits",
  "minimumGroupingDigits",
  "hanging",
  "fractionGroup",
  "fractionGroupDigits",
  "precision",
  "significant",
  "digitCount",
  "padding",
  "paddingDigits",
  "paddingGroupDigits",
  "numberSign",
  "notation",
  "e",
  "times",
  "exponentSign",
  "base",
  "basePrefix",
  "basePostfix",
  "hexCapital",
  "authority",
  "format",
];

/**
 * The port-only refusals: a value the gem would coerce or stringify (`Integer`
 * from a numeric String, `to_s` from a non-Boolean non-String separator) but
 * this port's typed options do not carry. Not a `ConfigurationError` — the gem
 * raises nothing for these.
 */
function untypedOption(
  camelKey: string,
  value: unknown,
  expected: string,
  format: string,
): RenderError {
  return new RenderError(
    `formatter.options.${camelKey}: ${JSON.stringify(value)} is not ${expected} — the gem coerces it; ` +
      "this port's options are typed, so it is refused rather than coerced",
    format,
    "unknown",
  );
}

/**
 * `NumberFormatter#validated_symbols` / `Formatter::Standard#validated_options`
 * (`number_formatter.rb:214`, `standard.rb:55`): nil or a Hash — anything
 * else is `ConfigurationError` (`invalid_formatter_option`, `expected "a Hash"`).
 * Every key of the Hash is then checked by name, like every other option.
 */
function hashOption(
  value: unknown,
  rubyKey: string,
  expected: string,
  format: string,
): SymbolHash | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw invalidFormatterOption(rubyKey, value, expected, format);
  }
  assertKnownOptions(value, ACCEPTED_SYMBOL_KEYS, format);
  return value as SymbolHash;
}

/**
 * `NumberFormatter#validated_localize_number` (`number_formatter.rb:206`): nil
 * or a String; anything else is `ConfigurationError` (`invalid_formatter_option`).
 */
function stringFormatOption(value: unknown, format: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw invalidFormatterOption("localize_number", value, "a String", format);
  }
  return value;
}

/**
 * `FormatOptions#integer_option` (`format_options.rb:201`): a count must be a
 * non-negative Integer — a Float is refused plain, a negative one with the
 * "non-negative integer" expectation; a Boolean or any other type the gem
 * cannot `Integer()` is refused plain. A numeric String the gem coerces
 * (`Integer("3")`) is this port's own refusal (`untypedOption`).
 */
function countOption(
  value: unknown,
  camelKey: string,
  rubyKey: string,
  fallback: number,
  format: string,
): number {
  if (value === undefined || value === null) return fallback;
  if (typeof value === "number") {
    if (!Number.isInteger(value)) throw invalidFormatterOption(rubyKey, value, null, format);
    if (value < 0) throw invalidFormatterOption(rubyKey, value, "a non-negative integer", format);
    return value;
  }
  if (typeof value === "string") {
    throw untypedOption(camelKey, value, "a non-negative integer", format);
  }
  throw invalidFormatterOption(rubyKey, value, null, format);
}

/**
 * Equal positive `padding_digits` and `padding_group_digits` widths agree and
 * may be combined; anything else (including zero widths) stays the gem's
 * `conflicting_formatter_options` refusal.
 */
function matchingPaddingWidths(merged: SymbolHash): boolean {
  const digits = merged.paddingDigits;
  const group = merged.paddingGroupDigits;
  return (
    typeof digits === "number" &&
    typeof group === "number" &&
    Number.isInteger(digits) &&
    Number.isInteger(group) &&
    digits > 0 &&
    digits === group
  );
}

/**
 * `FormatOptions#padding` (`format_options.rb:140`): the first character of
 * the given string; absent, `null` and `""` all mean `"0"`. A Boolean is the
 * gem's `invalid_formatter_option` (`separator_option`); any other type the gem
 * stringifies is this port's own refusal.
 */
function paddingOption(value: unknown, format: string): string {
  if (value === undefined || value === null) return DEFAULT_PADDING;
  if (typeof value === "boolean") throw invalidFormatterOption("padding", value, null, format);
  if (typeof value !== "string") throw untypedOption("padding", value, "a string", format);
  return value === "" ? DEFAULT_PADDING : ([...value][0] as string);
}

/**
 * `FormatOptions#symbol_option` (`format_options.rb:240`): a String or Symbol,
 * or absent; anything else raises `invalid_formatter_option`. `null` is the
 * gem's nil and reads as absent.
 */
function symbolOption(value: unknown, rubyKey: string, format: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw invalidFormatterOption(rubyKey, value, null, format);
  return value;
}

/**
 * `FormatOptions#hanging` (`format_options.rb:91`): `:isolate` by default;
 * the value is read as a Symbol, and one outside `Integer::HANGING_MODES` is
 * refused with the "one of isolate, fold" expectation — in the gem's symbol
 * inspect form (`:drop`).
 */
function hangingOption(value: unknown, format: string): Hanging {
  if (value === undefined || value === null) return "isolate";
  const name = symbolOption(value, "hanging", format) as string | null;
  if (name === null) return "isolate";
  if (!(HANGING_MODES as readonly string[]).includes(name)) {
    throw invalidFormatterOption("hanging", Symbol(name), "one of isolate, fold", format);
  }
  return name as Hanging;
}

/**
 * `FormatOptions#separator_option` (`format_options.rb:233`) for the
 * decimal, group and fraction-group markers. `undefined` (key absent) takes
 * the default; an explicit `null` is the gem's nil, whose meaning differs per
 * marker (`nullValue`): `decimal` and `fraction_group` render no marker at
 * all, `group` falls back to the default. A Boolean raises the gem's
 * `ConfigurationError` (`invalid_formatter_option`); any other type the gem
 * stringifies (`to_s`) is this port's own refusal.
 */
function separatorOption(
  value: unknown,
  camelKey: string,
  rubyKey: string,
  fallback: string,
  nullValue: string,
  format: string,
): string {
  if (value === undefined) return fallback;
  if (value === null) return nullValue;
  if (typeof value === "boolean") throw invalidFormatterOption(rubyKey, value, null, format);
  if (typeof value !== "string") throw untypedOption(camelKey, value, "a string", format);
  return value;
}

/**
 * `FormatOptions#notation_supported?`: only the three notation names switch
 * the render path. Any other string (`"basic"`, a typo, a different case)
 * renders as a plain number, as the gem does — measured on the oracle,
 * `notation: "foo"` and `"Scientific"` both answer `"1,234.5"` for `1234.5`.
 */
function notationOption(value: unknown, format: string): Notation | null {
  const notation = symbolOption(value, "notation", format);
  return (NOTATIONS as readonly string[]).includes(notation as string)
    ? (notation as Notation)
    : null;
}

/**
 * `FormatOptions#times` (`format_options.rb:28`): `symbol_option(:times) ||
 * "×"` — an absent or nil `times` is the multiplication sign; the
 * standard profile's defaults layer states `"x"` above it.
 */
function timesOption(value: unknown, format: string): string {
  return symbolOption(value, "times", format) ?? "×";
}

/**
 * `FormatOptions#base` + `BaseNotation.validate!` (`base_notation.rb:87`): the
 * base is 2, 8, 10 or 16, `null`/absent meaning 10. The gem raises
 * `Plurimath::Errors::UnsupportedBase` for anything else on the call that
 * renders the number; this refuses when the formatter is resolved. It also
 * coerces a numeric String (`"16"`); this port's options are typed, so a
 * string is refused, as `countOption` does.
 */
function baseOption(value: unknown, format: string): NumberBase {
  if (value === undefined || value === null) return DEFAULT_BASE;
  if (isSupportedBase(value)) return value;
  if (typeof value === "string") throw untypedOption("base", value, "one of 2, 8, 10, 16", format);
  throw new RenderError(
    `formatter.options.base: ${JSON.stringify(value)} is not one of ` +
      `${Object.keys(DEFAULT_BASE_PREFIXES).join(", ")} — the gem raises ` +
      "Plurimath::Errors::UnsupportedBase (base_notation.rb)",
    format,
    "unknown",
  );
}

/**
 * `FormatOptions#hex_capital` (`format_options.rb:115`): nil, `true`, `false`,
 * or a String/Symbol; `"true"` is `true`, `"numbers_only"` is `:numbers_only`,
 * everything else (`false` included) is nil. Any other type raises
 * `ConfigurationError`.
 */
function hexCapitalOption(value: unknown, format: string): HexCapital {
  if (value === undefined || value === null) return null;
  if (typeof value !== "boolean" && typeof value !== "string") {
    throw invalidFormatterOption("hex_capital", value, null, format);
  }
  const text = String(value);
  if (text === "true") return true;
  return text === "numbers_only" ? "numbers_only" : null;
}

/**
 * `FormatOptions#base_prefix`/`#base_postfix` (`separator_option`): a string
 * or nil, never a Boolean. `undefined` (the key absent) stays `undefined`: the
 * gem tells "not given" (`symbols.key?`) from "given as nil", and only the
 * first leaves the default prefix and the semantic form in place. Any other
 * type the gem stringifies is this port's own refusal.
 */
function affixOption(
  value: unknown,
  camelKey: string,
  rubyKey: string,
  format: string,
): string | null | undefined {
  if (value === undefined || value === null || typeof value === "string") return value;
  if (typeof value === "boolean") throw invalidFormatterOption(rubyKey, value, null, format);
  throw untypedOption(camelKey, value, "a string", format);
}

/**
 * `FormatOptions#resolve_precision` (`format_options.rb:173`): the keyword
 * wins over the symbol layers' `precision`, and either must be a non-negative
 * integer. `null`/absent is the gem's nil — the resolver then infers it from
 * the value.
 */
function explicitPrecision(keyword: unknown, option: unknown, format: string): number | null {
  const value = keyword === undefined || keyword === null ? option : keyword;
  if (value === undefined || value === null) return null;
  if (typeof value === "string")
    throw untypedOption("precision", value, "a non-negative integer", format);
  if (typeof value !== "number") throw invalidFormatterOption("precision", value, null, format);
  if (!Number.isInteger(value)) throw invalidFormatterOption("precision", value, null, format);
  if (value < 0) throw invalidFormatterOption("precision", value, "a non-negative integer", format);
  return value;
}

/**
 * `NumberFormatter#supported_locale` (`number_formatter.rb:160`): a String the
 * table carries, else `en` — never a refusal.
 */
function supportedLocale(locale: unknown): string {
  return typeof locale === "string" && LOCALE_NUMBER_CONFIGS.has(locale) ? locale : "en";
}

/**
 * `NumberFormatter#named_format` (`number_formatter.rb:194`): the formatter's
 * own named format — a String or Symbol naming one of the authority's formats,
 * which needs an authority; anything else is `invalid_formatter_option`.
 */
function namedFormat(format: unknown, authority: string | null, caller: string): string | null {
  if (format === undefined || format === null) return null;
  if (typeof format !== "string" || authority === null) {
    throw invalidFormatterOption(
      "format",
      format,
      "a String naming a format of the authority, with authority: set",
      caller,
    );
  }
  return format;
}

/**
 * `NumberFormatter#validated_format` (`number_formatter.rb:177`): the per-call
 * `format:` is nil or a Hash of formatter options; a String here is the legacy
 * `:invalid_formatter_option` refusal (a named format needs an authority, which
 * `resolvedFormat` has already checked).
 */
function validatedFormat(format: unknown, caller: string): SymbolHash {
  return hashOption(format, "format", "a Hash of formatter options", caller) ?? {};
}

/**
 * `NumberFormatter#resolved_format` (`number_formatter.rb:94`): a String
 * `format:` with an authority names one of its formats (the inline options are
 * then empty); without one it is `validated_format`'s refusal. Anything else is
 * the inline options, and the named format is the formatter's own.
 */
function resolvedFormat(
  format: unknown,
  authority: string | null,
  own: string | null,
  caller: string,
): { readonly inline: SymbolHash; readonly named: string | null } {
  if (typeof format === "string" && authority !== null) return { inline: {}, named: format };
  return { inline: validatedFormat(format, caller), named: own };
}

/** `Formatter::Standard#validated_options`: `options` is nil or a Hash (`:options` is the refused key). */
function standardOptions(
  options: FormatterSymbolOptions | null | undefined,
  format: string,
): SymbolHash {
  return hashOption(options, "options", "a Hash", format) ?? {};
}

/** The profile's own layers and reserved keys (`...#initialize`). */
function resolveOwnProfile(
  formatter: FormatterOptions,
  format: string,
): { layers: SymbolLayers; authority: string | null; named: unknown } {
  if (formatter.profile === "base") {
    return {
      layers: {
        symbols: hashOption(formatter.localizerSymbols, "symbols", "a Hash", format),
        localizeNumber: stringFormatOption(formatter.localizeNumber, format),
        defaults: null,
      },
      authority: formatter.authority ?? null,
      named: formatter.format,
    };
  }
  const { authority, format: named, ...symbols } = standardOptions(formatter.options, format);
  return {
    layers: {
      symbols,
      localizeNumber: stringFormatOption(formatter.stringFormat, format),
      defaults: standardDefaults(),
    },
    authority: (authority as string | null | undefined) ?? null,
    named,
  };
}

/**
 * `Formatter::Standard.new(...)` + `NumberFormatter#localized_number(...)`,
 * validated by name at every level — the same "refuse, never silently ignore"
 * contract `assertKnownOptions` gives every other renderer option
 * (`core/render-options.ts`). `formatter` absent or `null` means no formatter
 * at all: a node renders its raw value, exactly as the whole pinned corpus was
 * generated (ARCHITECTURE.md §3).
 *
 * @throws {ConfigurationError} the gem's formatter-option refusals (`./errors.ts`).
 * @throws {RenderError} the port's own refusals (see the module header).
 */
export function resolveNumberFormat(
  formatter: FormatterOptions | null | undefined,
  format: string,
  call: NumberFormatCall | null | undefined = null,
): NumberFormat | null {
  if (formatter === null || formatter === undefined) return null;
  return resolveFormatOptions(
    resolveFormatterSymbols(formatter, format, call),
    format,
    call,
    formatter,
  );
}

/**
 * `NumberFormatter#exact_number` (`number_formatter.rb`, plurimath#694): the
 * digits as given, through the symbol layers only. Resolves exactly the symbol
 * layers `resolveNumberFormat` does — locale, profile defaults, authority and
 * its named format, the formatter's symbols, a `localize_number` template,
 * then the call's `format:` — validates the merged set as in every call, and
 * then drops every digit decision (`FormatOptions#symbols_only`): the result
 * can only group, mark and sign the digits. A `decimal` of `nil` is refused,
 * as in the gem: without its marker the payload would read as another number.
 *
 * The call carries no `precision`: that keyword belongs to `localized_number`.
 *
 * @throws {ConfigurationError} the gem's formatter-option refusals.
 */
export function resolveExactNumberFormat(
  formatter: FormatterOptions | null | undefined,
  format: string,
  call: ExactNumberFormatCall | null | undefined = null,
): NumberFormat | null {
  if (formatter === null || formatter === undefined) return null;
  assertKnownOptions(call ?? {}, ACCEPTED_EXACT_CALL_KEYS, format);
  // The full merged set is validated as in every call — an invalid digit
  // option raises here, exactly as it does for `localized_number` — and the
  // digit decisions are then dropped: the exact rendering reads none of them
  // (`FormatOptions#symbols_only`, `ExactRenderer`).
  const resolved = resolveFormatOptions(
    resolveFormatterSymbols(formatter, format, call),
    format,
    {
      precision: null,
    },
    null,
  );
  const exact: NumberFormat = {
    ...resolved,
    precision: null,
    significant: 0,
    effectiveSignificant: 0,
    digitCount: 0,
    paddingDigits: 0,
    paddingGroupDigits: 0,
    notation: null,
    baseNotation: resolveBaseNotation(DEFAULT_BASE, undefined, undefined, null),
  };
  if (exact.decimal === "") {
    throw invalidFormatterOption(
      "decimal",
      null,
      "a String; without its decimal marker the number reads as another number",
      format,
    );
  }
  return exact;
}

/** The exact entry point's keywords: `localized_number`'s minus `precision`. */
export interface ExactNumberFormatCall {
  readonly locale?: unknown;
  readonly format?: FormatterSymbolOptions | string | null;
  readonly authority?: string | null;
}

const ACCEPTED_EXACT_CALL_KEYS: readonly string[] = ["locale", "format", "authority"];

/**
 * The formatter's own layers, the call's keywords and the merged symbol set —
 * every validation both entry points share (`#initialize`'s profile checks,
 * `symbols_for`'s layering, `FormatOptions#validate_padding_options!`).
 */
function resolveFormatterSymbols(
  formatter: FormatterOptions,
  format: string,
  call: NumberFormatCall | ExactNumberFormatCall | null | undefined,
): SymbolHash {
  const profile =
    formatter.profile === undefined || formatter.profile === null ? "standard" : formatter.profile;
  if (profile !== "standard" && profile !== "base") {
    throw new RenderError(
      `formatter.profile: ${JSON.stringify(formatter.profile)} is not one of "standard", "base"`,
      format,
      "unknown",
    );
  }
  assertKnownOptions(
    formatter,
    profile === "standard" ? ACCEPTED_FORMATTER_KEYS : ACCEPTED_BASE_FORMATTER_KEYS,
    format,
  );

  // The formatter's own layers (`Formatter::Standard#initialize` forwards
  // `options` minus the two reserved keys as `symbols:`, its DEFAULT_OPTIONS
  // as `defaults:`; the base profile has no defaults).
  const own = resolveOwnProfile(formatter, format);
  const { layers, authority: ownAuthority, named: ownFormat } = own;
  const ownNamedFormat = namedFormat(ownFormat, ownAuthority, format);

  // `localized_number`'s per-call keywords, each defaulting to the formatter's own.
  const locale = supportedLocale(call?.locale === undefined ? formatter.locale : call.locale);
  const authority = call?.authority === undefined ? ownAuthority : (call.authority ?? null);
  const { inline, named } = resolvedFormat(call?.format, authority, ownNamedFormat, format);

  // `symbols_for`: locale ⊕ defaults ⊕ authority (inherits, languages, named
  // format) ⊕ symbols ⊕ template, then the inline options over everything.
  const merged = mergeSymbols(
    resolveSymbols(locale, layers, authorityOptionsFor(authority, locale, named, format)),
    inline,
  );

  // `FormatOptions#validate_padding_options!`: both width keys may be set
  // only when they state the same positive width.
  if (
    Object.hasOwn(merged, "paddingDigits") &&
    Object.hasOwn(merged, "paddingGroupDigits") &&
    !matchingPaddingWidths(merged)
  ) {
    throw conflictingFormatterOptions(format);
  }

  return merged;
}

/** The resolved options: every field the renderers read, from one merged symbol set. */
function resolveFormatOptions(
  merged: SymbolHash,
  format: string,
  call: NumberFormatCall | null | undefined,
  formatter: FormatterOptions | null,
): NumberFormat {
  const significant = countOption(merged.significant, "significant", "significant", 0, format);
  const paddingDigits = countOption(
    merged.paddingDigits,
    "paddingDigits",
    "padding_digits",
    0,
    format,
  );
  const paddingGroupDigits = countOption(
    merged.paddingGroupDigits,
    "paddingGroupDigits",
    "padding_group_digits",
    0,
    format,
  );
  // Integer padding fixes the digit width: it takes precedence over
  // `significant` rounding, so the digits stay exact.
  const effectiveSignificant = paddingDigits > 0 || paddingGroupDigits > 0 ? 0 : significant;
  const resolved: NumberFormat = {
    decimal: separatorOption(
      merged.decimal,
      "decimal",
      "decimal",
      DEFAULT_DECIMAL_MARKER,
      "",
      format,
    ),
    group: separatorOption(
      merged.group,
      "group",
      "group",
      DEFAULT_GROUP_MARKER,
      DEFAULT_GROUP_MARKER,
      format,
    ),
    groupDigits: countOption(
      merged.groupDigits,
      "groupDigits",
      "group_digits",
      DEFAULT_GROUP_DIGITS,
      format,
    ),
    hanging: hangingOption(merged.hanging, format),
    secondaryGroupDigits: countOption(
      merged.secondaryGroupDigits,
      "secondaryGroupDigits",
      "secondary_group_digits",
      0,
      format,
    ),
    minimumGroupingDigits: countOption(
      merged.minimumGroupingDigits,
      "minimumGroupingDigits",
      "minimum_grouping_digits",
      1,
      format,
    ),
    // `fraction_group`/`fraction_group_digits` have no `FormatOptions`
    // fallback: nil is no fraction grouping at all (the standard profile's
    // defaults layer states "'" and 3).
    fractionGroup: separatorOption(
      merged.fractionGroup,
      "fractionGroup",
      "fraction_group",
      "",
      "",
      format,
    ),
    fractionGroupDigits: countOption(
      merged.fractionGroupDigits,
      "fractionGroupDigits",
      "fraction_group_digits",
      0,
      format,
    ),
    precision: explicitPrecision(
      call?.precision === undefined ? (formatter?.precision ?? null) : call.precision,
      merged.precision,
      format,
    ),
    significant,
    effectiveSignificant,
    digitCount: countOption(merged.digitCount, "digitCount", "digit_count", 0, format),
    padding: paddingOption(merged.padding, format),
    paddingDigits,
    paddingGroupDigits,
    numberSign: symbolOption(merged.numberSign, "number_sign", format),
    notation: notationOption(merged.notation, format),
    exponentSeparator: symbolOption(merged.e, "e", format) ?? "e",
    times: timesOption(merged.times, format),
    exponentSign: symbolOption(merged.exponentSign, "exponent_sign", format),
    baseNotation: resolveBaseNotation(
      baseOption(merged.base, format),
      affixOption(merged.basePrefix, "basePrefix", "base_prefix", format),
      affixOption(merged.basePostfix, "basePostfix", "base_postfix", format),
      hexCapitalOption(merged.hexCapital, format),
    ),
  };
  return resolved;
}

/**
 * `Formatter::Numbers::Source::NUMERIC_PATTERN` (`source.rb:18`), verbatim —
 * signed, optionally-fractional, optionally-exponential digit strings. This is
 * what a `Number` node's value must match to be formatted at all
 * (`Source#validate_numeric!`'s test); a value that fails it is refused below.
 */
const GEM_NUMERIC_PATTERN = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

/**
 * `Formatter::Numbers::Source#validate_numeric!` (`source.rb:93-98`): a value
 * given to an active formatter must be `Numeric` or a `String` matching
 * `NUMERIC_PATTERN` (base-10 only — this port's `Number` slot never carries a
 * base other than 10, so the gem's `non_decimal_base?` escape hatch does not
 * apply here); anything else raises `Plurimath::Errors::InvalidNumber`. This
 * port's `Number` slot is always `string | null` (never a JS number), so the
 * `Numeric` half of the gem's check has no counterpart to test — a `null`
 * value renders as `""` before reaching the gem's formatter (`number.rb:85`,
 * `nil.to_s`), which `NUMERIC_PATTERN` also refuses, so `null` refuses too.
 */
export function isGemNumericValue(value: unknown): value is string {
  return typeof value === "string" && GEM_NUMERIC_PATTERN.test(value);
}

/**
 * Call once a `context.numberFormat` is active and `isGemNumericValue` has
 * already said no: refuses exactly what `Source#validate_numeric!` does,
 * matching the gem's `Plurimath::Errors::InvalidNumber` refusal
 * (`[plurimath] Invalid number ... for number formatting`) with this port's
 * own `RenderError` boundary (`core/render-options.ts`'s convention — the
 * port's own error, never the gem's wording). A value that passes is
 * formatted by `applyNumberFormat`; this returns for it.
 */
export function refuseNonNumericUnderFormatter(value: unknown, format: string, kind: string): void {
  if (isGemNumericValue(value)) return;
  throw new RenderError(
    `number.value: ${JSON.stringify(value)} is not a numeric string under an active ` +
      "formatter — Formatter::Numbers::Source#validate_numeric! (source.rb) raises " +
      "Plurimath::Errors::InvalidNumber for a value that is not Numeric/String, or a " +
      "String failing NUMERIC_PATTERN",
    format,
    kind,
  );
}

/**
 * What `Formatter::Numbers::MathmlRenderer.render` draws for one value: one
 * `<mn>` of plain text (a plain number, a base with a literal affix, an `e`
 * notation — all `to_s`); the `<msub>` parts when the number has a semantic
 * base (`base` set, no prefix or postfix given); or a `scientific`/
 * `engineering` notation's `<mrow>` parts (`render_notation`).
 */
export type MathmlNumber =
  | { readonly kind: "plain"; readonly text: string }
  | {
      readonly kind: "base";
      /** `FormattedNumber#sign_text`, `null` when there is none. */
      readonly sign: string | null;
      readonly digits: string;
      readonly base: number;
    }
  | {
      readonly kind: "notation";
      /** The coefficient's `to_s` (a semantic base is NOT drawn as `<msub>` here). */
      readonly coefficient: string;
      readonly times: string;
      /** `FormattedNotation#formatted_exponent`. */
      readonly exponent: string;
    };

/** The pipeline (or the notation branch), then `MathmlRenderer.render`'s choice. `value` must satisfy `isGemNumericValue`. */
export function formatNumberForMathml(value: string, format: NumberFormat): MathmlNumber {
  const formatted = formatNumberValue(value, format);
  if (isFormattedNotation(formatted)) {
    if (formatted.style === "e") return { kind: "plain", text: formattedNotationText(formatted) };
    return {
      kind: "notation",
      coefficient: formattedNumberText(formatted.coefficient),
      times: formatted.timesSymbol,
      exponent: formattedExponent(formatted),
    };
  }
  const semantic = semanticBaseParts(formatted);
  return semantic === null
    ? { kind: "plain", text: formattedNumberText(formatted) }
    : { kind: "base", ...semantic };
}

/**
 * `NumberFormatter#formatted_number`: the structured result — a
 * `FormattedNotation` when `notation` names a supported one (the gem branches
 * before the numeric pipeline), else the pipeline's `FormattedNumber`.
 * `value` must satisfy `isGemNumericValue`.
 */
export function formatNumberValue(
  value: string,
  format: NumberFormat,
): FormattedNumber | FormattedNotation {
  if (format.notation !== null) return renderNotation(value, format.notation, format);
  return formatNumber(value, format);
}

/**
 * `Formatter::Numbers::TextRenderer.render` for one of the four text targets.
 * A notation is `FormattedNotation#to_s` whatever the target (the gem's
 * `structured_number?` is false for it, so a base coefficient keeps its
 * literal prefix and postfix and never takes a semantic template). A plain
 * number takes the target's text (`numbers/text-renderer.ts` — a semantic
 * base takes the target's template); without a `target` it is
 * `FormattedNumber#to_s`, the flat text. `value` must satisfy
 * `isGemNumericValue`.
 */
export function applyNumberFormat(
  value: string,
  format: NumberFormat,
  target?: TextTarget,
): string {
  const result = formatNumberValue(value, format);
  if (isFormattedNotation(result)) return formattedNotationText(result);
  return target === undefined ? formattedNumberText(result) : renderNumberText(result, target);
}

/**
 * `NumberFormatter#exact_number`'s rendering: the digits as given — the
 * mantissa's own digit strings (`Source#integer_digits`/`#fraction_digits`,
 * leading zeros and stated trailing zeros included, which the basic
 * pipeline's `Parts` normalization would fold), grouped and marked, the sign
 * from the value and `number_sign`, and the exponent suffix kept verbatim
 * (`ExactRenderer#render`). `value` must satisfy `isGemNumericValue`.
 */
export function applyExactNumber(value: string, format: NumberFormat): string {
  const source = new Source(value);
  const number: FormattedNumber = {
    sign: source.sign,
    integerPart: formatIntegerGroups(source.integerDigits, format),
    fractionPart:
      source.fractionDigits === "" ? "" : formatFractionGroups(source.fractionDigits, format),
    decimalSeparator: format.decimal,
    baseNotation: format.baseNotation,
    numberSign: format.numberSign,
  };
  return `${formattedNumberText(number)}${value.match(/[eE][+-]?\d+$/)?.[0] ?? ""}`;
}
