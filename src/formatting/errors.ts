/**
 * Errors this leaf service raises.
 *
 * `code` is the discriminator, not `instanceof` — the same reasoning as
 * `core/errors.ts`: the package ships ESM and CJS, and an application loading
 * both holds two copies of every class, so cross-copy `instanceof` silently
 * fails. Message text is never API.
 *
 * This class deliberately does **not** extend `core`'s `PlurimathError`.
 * ARCHITECTURE.md §3's module map says `formatting/` imports nothing internal,
 * and `PlurimathError#code` is typed as the closed `PlurimathErrorCode` union,
 * which has no locale member. Adding one is a `core` edit; until it happens
 * this class matches the shape (string `code`, `name` from the constructor)
 * without the inheritance.
 */

import { RenderError } from "../core/errors";

/** Ruby: `Plurimath::Errors::UnsupportedLocale`. */
export type FormattingErrorCode = "UNSUPPORTED_LOCALE";

/** Ruby: the `type` `Plurimath::ConfigurationError.new(type, ...)` is raised with. */
export type ConfigurationErrorType =
  | "invalid_formatter_option"
  | "conflicting_formatter_options"
  | "unknown_number_authority"
  | "unknown_number_format";

/**
 * Renders a rejected locale for the message the way Ruby's `inspect` does for
 * the common case, so `"xx"` and `xx` are distinguishable in a report.
 */
function describeLocale(locale: unknown): string {
  return typeof locale === "string" ? JSON.stringify(locale) : String(locale);
}

/**
 * Thrown when a caller asks to parse under a locale the gem's table does not
 * contain. Mirrors `Plurimath::Errors::UnsupportedLocale`, which the gem raises
 * from `Math.parse` → `SupportedLocales.key_for!` **before** parsing starts —
 * so it is not wrapped in a `ParseError`, and neither is this.
 *
 * Verified against the oracle (v0.11.6, `00c52783`):
 * `Plurimath::Math.parse("1.5", :asciimath, locale: "xx")` raises
 * `Plurimath::Errors::UnsupportedLocale`, `e.is_a?(Plurimath::Math::ParseError)`
 * is `false` and `e.cause` is `nil`.
 */
export class UnsupportedLocaleError extends Error {
  readonly code: FormattingErrorCode = "UNSUPPORTED_LOCALE";

  constructor(
    /** Exactly what the caller passed, including non-string values. */
    readonly locale: unknown,
    readonly supportedLocales: readonly string[],
  ) {
    super(
      `Unsupported locale ${describeLocale(locale)}. ` +
        `Supported locales are: ${supportedLocales.join(", ")}.`,
    );
    this.name = "UnsupportedLocaleError";
  }
}

/**
 * Ruby: `Plurimath::ConfigurationError` (`errors/configuration_error.rb`) for
 * the formatter-option family — `:invalid_formatter_option`,
 * `:conflicting_formatter_options`, `:unknown_number_authority` and
 * `:unknown_number_format`.
 *
 * The message is Ruby's `ConfigurationError#message`, byte for byte, and
 * `configurationType` is the Ruby `type`: every engine refuses a formatter
 * option the same way, so the shared number-formatter cases
 * (`test/fixtures/number-formatter/`) assert on the exact text. The port's
 * own `RenderError` wording stays for everything that is not a formatter
 * option — an unknown render-option key, a non-numeric number value, an
 * unsupported base.
 *
 * A `RenderError`, deliberately: it is raised while resolving the `formatter:`
 * render option, inside a render entry point whose contract is "RenderError or
 * pass, never a raw throw" (ARCHITECTURE.md §5), so a caller catching that
 * boundary keeps catching this.
 */
export class ConfigurationError extends RenderError {
  readonly configurationType: ConfigurationErrorType;

  constructor(configurationType: ConfigurationErrorType, message: string, format: string) {
    super(message, format, "unknown");
    this.configurationType = configurationType;
  }
}

/**
 * Ruby's `inspect`, for the values `ConfigurationError#message` interpolates:
 * `"iso-9999"`, `:drop`, `1.5`, `nil`, `true`, `["metanorma", "plain"]`. A
 * JavaScript symbol stands for a Ruby one — the form an invalid enumerated
 * option's value takes after `FormatOptions#symbol_option`'s `to_sym` — and is
 * spelled by `rubySymbol`.
 */
export function rubyInspect(value: unknown): string {
  if (value === null || value === undefined) return "nil";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "symbol") return rubySymbol(value.description ?? "");
  if (typeof value === "number") {
    // A whole-valued number is an Integer to Ruby (`Integer::HANGING_MODES`
    // aside, `coerce_integer` takes it); a Float spells itself the same way
    // for every non-integral value.
    if (Number.isNaN(value)) return "NaN";
    if (value === Number.POSITIVE_INFINITY) return "Infinity";
    if (value === Number.NEGATIVE_INFINITY) return "-Infinity";
    return String(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(rubyInspect).join(", ")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return "{}";
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)} => ${rubyInspect(v)}`).join(", ")}}`;
  }
  return String(value);
}

/** A Ruby Symbol's `inspect` (`:drop`; `:"a b"` when the name is not a bare identifier). */
export function rubySymbol(name: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? `:${name}` : `:${JSON.stringify(name)}`;
}

/** `FormatOptions#invalid_option!` (`format_options.rb:254`): `ConfigurationError.new(:invalid_formatter_option, option:, value:, supported:)`. */
export function invalidFormatterOption(
  option: string,
  value: unknown,
  supported: string | null,
  format: string,
): ConfigurationError {
  const expected = supported === null ? "" : ` (expected ${supported})`;
  return new ConfigurationError(
    "invalid_formatter_option",
    `invalid value ${rubyInspect(value)} for formatter option ${rubySymbol(option)}${expected}`,
    format,
  );
}

/** `FormatOptions#validate_padding_options!` (`format_options.rb:263`). */
export function conflictingFormatterOptions(format: string): ConfigurationError {
  return new ConfigurationError(
    "conflicting_formatter_options",
    "formatter options cannot be used together: choose either :padding_digits or :padding_group_digits",
    format,
  );
}

/** `Authorities.fetch` (`authorities.rb:70`): `ConfigurationError.new(:unknown_number_authority, value:, supported: ids)`. */
export function unknownNumberAuthority(
  id: string,
  known: readonly string[],
  format: string,
): ConfigurationError {
  return new ConfigurationError(
    "unknown_number_authority",
    `unknown number authority ${rubyInspect(id)}; known authorities: ${rubyInspect(known)}`,
    format,
  );
}

/** `Authority#format` (`authorities.rb:108`): `ConfigurationError.new(:unknown_number_format, value:, option: @id, supported: @formats.keys)`. */
export function unknownNumberFormat(
  name: string,
  authority: string,
  known: readonly string[],
  format: string,
): ConfigurationError {
  return new ConfigurationError(
    "unknown_number_format",
    `unknown number format ${rubyInspect(name)} for authority ${rubyInspect(authority)}; ` +
      `known formats: ${rubyInspect(known)}`,
    format,
  );
}
