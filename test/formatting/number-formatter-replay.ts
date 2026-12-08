/**
 * The number formatter export's replay (`test/fixtures/number-formatter/
 * number-formatter.json`, a byte-identical copy of plurimath-testsuite's
 * `exports/number-formatter.json`), shared by the specs that hold the port to
 * it: the default table path (`number-formatter-export.spec.ts`) and the
 * rhoella runtime path (`number-formatter-rhoella.spec.ts`).
 *
 * The replay mirrors `scripts/export-number-formatter.rb`'s `build_formatter`
 * and call shape exactly: the `number_formatter` profile is
 * `NumberFormatter.new(locale, localize_number:, symbols:, authority:)` with
 * `localized_number(input, format: inline || format)`, the `standard` one is
 * `Formatter::Standard.new(locale:, string_format:, options: symbols ⊕
 * { authority:, format: })` with `localized_number(input, format: inline)`,
 * and the `exact` one is the same construction as `number_formatter` with
 * `exact_number(input, format: inline || format)` (plurimath#694).
 */

import {
  applyExactNumber,
  applyNumberFormat,
  type FormatterOptions,
  type NumberFormatCall,
  OPTION_VOCABULARY,
  resolveExactNumberFormat,
  resolveNumberFormat,
} from "../../src/formatting/index";

export interface ExportedCase {
  readonly id: string;
  readonly profile: string;
  readonly locale: string;
  // biome-ignore lint/style/useNamingConvention: the export's keys are the gem's.
  readonly localize_number: string | null;
  readonly symbols: Readonly<Record<string, string | number>>;
  readonly authority: string | null;
  readonly format: string | null;
  readonly inline: Readonly<Record<string, string | number | null>> | string | null;
  readonly input: string;
  readonly expected?: string;
  readonly error?: { readonly class: string; readonly message: string };
}

/** The export's keys are the gem's; the port's are its own (`option-vocabulary.ts`). */
export function translateKeys(
  hash: Readonly<Record<string, string | number | null>>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(hash).map(([key, value]) => {
      const name = OPTION_VOCABULARY.get(key);
      if (name === undefined)
        throw new Error(`the export key ${JSON.stringify(key)} has no port name`);
      return [name, value];
    }),
  );
}

/** `build_formatter` on the export script, per profile: one case's answer through the port. */
export function resolveCase(kase: ExportedCase): string {
  const call = kase.inline ?? (kase.profile === "standard" ? null : kase.format) ?? {};
  const callFormat: NumberFormatCall = {
    format: typeof call === "string" ? call : translateKeys(call),
  };
  const formatter: FormatterOptions =
    kase.profile === "standard"
      ? {
          locale: kase.locale,
          stringFormat: kase.localize_number,
          options: {
            ...translateKeys(kase.symbols),
            ...(kase.authority === null ? {} : { authority: kase.authority }),
            ...(kase.format === null ? {} : { format: kase.format }),
          },
        }
      : {
          profile: "base",
          locale: kase.locale,
          localizeNumber: kase.localize_number,
          localizerSymbols: translateKeys(kase.symbols),
          authority: kase.authority,
        };
  if (kase.profile === "exact") {
    const exact = resolveExactNumberFormat(formatter, "asciimath", callFormat);
    if (exact === null) throw new Error(`${kase.id}: the port answered no format at all`);
    return applyExactNumber(kase.input, exact);
  }
  const format = resolveNumberFormat(formatter, "asciimath", callFormat);
  if (format === null) throw new Error(`${kase.id}: the port answered no format at all`);
  return applyNumberFormat(kase.input, format);
}
