/**
 * `resolveExactNumberFormat` + `applyExactNumber` — the port of
 * `NumberFormatter#exact_number` (plurimath#694): a number whose digits are a
 * statement, an uncertainty payload, rendered as typed through the symbol
 * layers only. Every expectation below was measured on the Ruby gem
 * (plurimath 0.12.13) with the same inputs. The locale-driven cases use the
 * `base` profile (`NumberFormatter.new`), whose symbols do not override the
 * locale's; the `standard` profile's own defaults sit above the locale.
 */

import { describe, expect, it } from "vitest";
import {
  applyExactNumber,
  applyNumberFormat,
  ConfigurationError,
  type FormatterOptions,
  resolveExactNumberFormat,
  resolveNumberFormat,
} from "../../src/formatting/index";

function exact(
  value: string,
  formatter: FormatterOptions,
  call: { readonly [key: string]: unknown } = {},
): string {
  const format = resolveExactNumberFormat(formatter, "asciimath", call);
  if (format === null) throw new Error("no format");
  return applyExactNumber(value, format);
}

function normal(value: string, formatter: FormatterOptions): string {
  const format = resolveNumberFormat(formatter, "asciimath");
  if (format === null) throw new Error("no format");
  return applyNumberFormat(value, format);
}

describe("resolveExactNumberFormat + applyExactNumber", () => {
  it("renders the digits as given, leading and trailing zeros included", () => {
    // the basic pipeline folds a leading zero (`Parts` normalization) and
    // keeps the stated trailing zeros; the exact path reads the mantissa's
    // own digit strings
    expect(normal("007.500", { locale: "en" })).toBe("7.500");
    expect(exact("1.230", { locale: "en" })).toBe("1.230");
    expect(exact("007.500", { locale: "en" })).toBe("007.500");
    expect(exact("0", { locale: "en" })).toBe("0");
    expect(exact("1.", { locale: "en" })).toBe("1");
  });

  it("ignores every digit-affecting option of the call, from whichever key", () => {
    const budgets = [
      { significant: 1 },
      { precision: 1 },
      { digitCount: 2 },
      { notation: "e" },
      { base: 16 },
      { paddingDigits: 6 },
    ];
    for (const format of budgets) {
      expect(exact("1.230", { locale: "en" }, { format }), JSON.stringify(format)).toBe("1.230");
    }
    expect(exact("1230.004", { locale: "en" }, { format: { notation: "e" } })).toBe("1,230.004");
  });

  it("ignores the digit options of the formatter's own symbols and of the profile defaults", () => {
    expect(
      exact("1.230", {
        profile: "base",
        locale: "en",
        localizerSymbols: { significant: 1, precision: 1 },
      }),
    ).toBe("1.230");
    expect(exact("1.230", { locale: "en", options: { significant: 1 } })).toBe("1.230");
    expect(
      exact("1.230", {
        locale: "en",
        options: { authority: "iso-2533", format: "iso-5" },
      }),
    ).toBe("1,230");
    expect(
      exact("1.230", {
        locale: "en",
        options: { authority: "iso-2533", format: "nodecimal" },
      }),
    ).toBe("1,230");
  });

  it("answers a per-call named format through the same symbol layers", () => {
    expect(
      exact("1.230", { profile: "base", locale: "en", authority: "iso-2533" }, { format: "iso-5" }),
    ).toBe("1,230");
  });

  it("applies the locale's symbols, the call's above the formatter's", () => {
    expect(exact("1230.004", { profile: "base", locale: "de" })).toBe("1.230,004");
    expect(exact("1230.004", { profile: "base", locale: "en" }, { locale: "de" })).toBe(
      "1.230,004",
    );
    expect(exact("1234567.891", { profile: "base", locale: "en-IN" })).toBe("12,34,567.891");
    expect(exact("1234567.891", { profile: "base", locale: "en", authority: "itu" })).toBe(
      "1'234'567.891",
    );
  });

  it("applies the template and the call's symbol options", () => {
    // the template states its own separators, above the locale's
    expect(exact("1230.004", { profile: "base", locale: "de", localizeNumber: "#,##0.###" })).toBe(
      "1,230.004",
    );
    expect(exact("1230.004", { locale: "en" }, { format: { decimal: "|", group: "." } })).toBe(
      "1.230|004",
    );
    expect(
      exact(
        "1234567.123456789",
        {
          locale: "en",
        },
        {
          format: { group: " ", decimal: ",", fractionGroup: " ", fractionGroupDigits: 4 },
        },
      ),
    ).toBe("1 234 567,1234 5678 9");
  });

  it("keeps the sign, the positive sign and the exponent text", () => {
    expect(exact("-1.230", { locale: "en" }, { format: { numberSign: "plus" } })).toBe("-1.230");
    expect(exact("1.230", { locale: "en" }, { format: { numberSign: "plus" } })).toBe("+1.230");
    expect(exact("1.23E-5", { locale: "en" })).toBe("1.23E-5");
    expect(exact("1.23e5", { profile: "base", locale: "de" })).toBe("1,23e5");
  });

  it("refuses a nil decimal marker with the gem's wording", () => {
    expect(() => exact("1.230", { locale: "en" }, { format: { decimal: null } })).toThrow(
      ConfigurationError,
    );
    expect(() => exact("1.230", { locale: "en" }, { format: { decimal: null } })).toThrow(
      "invalid value nil for formatter option :decimal " +
        "(expected a String; without its decimal marker the number reads as another number)",
    );
  });

  it("refuses a precision in the call: that keyword belongs to localized_number", () => {
    expect(() => exact("1.230", { locale: "en" }, { format: {}, precision: 1 })).toThrow(
      /unknown option "precision"/,
    );
  });

  it("validates the digit options it does not apply", () => {
    // a numeric String the gem would Integer() is the port's own refusal
    // (untypedOption); the invalid value still refuses, as in the gem
    expect(() => exact("1.230", { locale: "en" }, { format: { significant: "abc" } })).toThrow(
      /refused rather than coerced/,
    );
    expect(() => exact("1.230", { locale: "en" }, { format: { significant: true } })).toThrow(
      ConfigurationError,
    );
  });
});
