/**
 * The number formatter's shared cases (plurimath#664 §3), replayed from the
 * Ruby engine's export: `test/fixtures/number-formatter/number-formatter.json`
 * — a byte-identical copy of plurimath-testsuite's `exports/number-
 * formatter.json` (the sidecar beside it records the testsuite commit and the
 * payload digests, `scripts/generate-formatting-data.rb` checks them before
 * generating from the copy). Every engine replays the same table, so a
 * behaviour that differs from the Ruby oracle fails here with the case's id.
 *
 * The replay mirrors `scripts/export-number-formatter.rb`'s `build_formatter`
 * and call shape exactly: the `number_formatter` profile is
 * `NumberFormatter.new(locale, localize_number:, symbols:, authority:)` with
 * `localized_number(input, format: inline || format)`, the `standard` one is
 * `Formatter::Standard.new(locale:, string_format:, options: symbols ⊕
 * { authority:, format: })` with `localized_number(input, format: inline)`.
 * The expected value is the recorded string, or the recorded
 * `ConfigurationError` message byte for byte (every engine refuses the same
 * way).
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyNumberFormat,
  ConfigurationError,
  type FormatterOptions,
  type NumberFormatCall,
  OPTION_VOCABULARY,
  resolveNumberFormat,
} from "../../src/formatting/index";

const EXPORT_PATH = join(__dirname, "../fixtures/number-formatter/number-formatter.json");
const SIDECAR_PATH = join(__dirname, "../fixtures/number-formatter/provenance.json");

interface ExportedCase {
  readonly id: string;
  readonly profile: string;
  readonly locale: string;
  // biome-ignore lint/style/useNamingConvention: the export's keys are the gem's.
  readonly localize_number: string | null;
  readonly symbols: Readonly<Record<string, string | number>>;
  readonly authority: string | null;
  readonly format: string | null;
  readonly inline: Readonly<Record<string, string | number>> | string | null;
  readonly input: string;
  readonly expected?: string;
  readonly error?: { readonly class: string; readonly message: string };
}

interface ExportDocument {
  readonly schema: string;
  readonly provenance: {
    readonly commit: string;
    readonly version: string;
    // biome-ignore lint/style/useNamingConvention: the export's keys are the gem's.
    readonly case_table_sha256: string;
  };
  readonly cases: readonly ExportedCase[];
}

/** The case table's input keys, sorted — the order the recorded digest's JSON has them. */
const INPUT_KEYS = [
  "authority",
  "format",
  "id",
  "inline",
  "input",
  "locale",
  "localize_number",
  "profile",
  "symbols",
] as const;

const bytes = readFileSync(EXPORT_PATH);
const EXPORT = JSON.parse(bytes.toString("utf8")) as ExportDocument;
const SIDECAR = JSON.parse(readFileSync(SIDECAR_PATH, "utf8")) as {
  readonly source: { readonly commit: string };
  readonly payload: {
    readonly sha256: string;
    // biome-ignore lint/style/useNamingConvention: the sidecar's keys are as written.
    readonly case_table_sha256: string;
  };
};

/**
 * The case table's digest, as the export's provenance records it: the table's
 * INPUTS (never the expectations the export adds), every hash with its keys
 * sorted, written without spaces — Ruby's `JSON.generate(deep_stringify(inputs))`.
 */
function caseTableDigest(cases: readonly ExportedCase[]): string {
  const inputs = cases.map((kase) => {
    const input = Object.fromEntries(
      INPUT_KEYS.map((key) => [key, kase[key as keyof ExportedCase]]),
    );
    return JSON.stringify(input, sortNestedKeys);
  });
  return createHash("sha256")
    .update(`[${inputs.join(",")}]`)
    .digest("hex");
}

/** JSON.stringify visits objects in insertion order; sort each one like Ruby does. */
function sortNestedKeys(this: Record<string, unknown>, key: string): unknown {
  const value = this[key];
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((k) => [k, record[k]]),
    );
  }
  return value;
}

/** `build_formatter` on the export script, per profile. */
function resolveCase(kase: ExportedCase): string {
  const call = kase.inline ?? (kase.profile === "number_formatter" ? kase.format : null) ?? {};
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
  const format = resolveNumberFormat(formatter, "asciimath", callFormat);
  if (format === null) throw new Error(`${kase.id}: the port answered no format at all`);
  return applyNumberFormat(kase.input, format);
}

/** The export's keys are the gem's; the port's are its own (`option-vocabulary.ts`). */
function translateKeys(hash: Readonly<Record<string, string | number>>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(hash).map(([key, value]) => {
      const name = OPTION_VOCABULARY.get(key);
      if (name === undefined)
        throw new Error(`the export key ${JSON.stringify(key)} has no port name`);
      return [name, value];
    }),
  );
}

describe("the number-formatter export, replayed", () => {
  it("is the export the sidecar records, from the testsuite commit the sidecar names", () => {
    expect(EXPORT.schema).toBe("plurimath-export/number-formatter/1");
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(SIDECAR.payload.sha256);
    expect(EXPORT.provenance.case_table_sha256).toBe(SIDECAR.payload.case_table_sha256);
    expect(caseTableDigest(EXPORT.cases)).toBe(EXPORT.provenance.case_table_sha256);
    expect(SIDECAR.source.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("replays every case as the Ruby oracle answers it", () => {
    expect(EXPORT.cases).toHaveLength(42);
    const refusals = EXPORT.cases.filter((kase) => kase.error !== undefined);
    expect(refusals).toHaveLength(4);
    for (const kase of EXPORT.cases) {
      if (kase.error === undefined) {
        expect(resolveCase(kase), kase.id).toBe(kase.expected);
        continue;
      }
      let error: unknown;
      try {
        resolveCase(kase);
      } catch (caught) {
        error = caught;
      }
      expect(error, kase.id).toBeInstanceOf(ConfigurationError);
      expect((error as ConfigurationError).message, kase.id).toBe(kase.error.message);
    }
  });
});
