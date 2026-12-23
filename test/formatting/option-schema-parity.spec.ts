/**
 * The number-formatter option schema (plurimath#747): the Ruby engine's
 * export carries `option_schema` (`Plurimath::Formatter::OptionSchema`) —
 * the one machine-readable definition of the formatter options: type,
 * standard-profile default, FormatOptions fallback, defaults layer, enum
 * values, digit-affecting flag and description. This spec holds the port's
 * mirrored option metadata and validation to that schema.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STANDARD_DEFAULT_OPTIONS } from "../../src/formatting/generated/default-options";
import {
  ConfigurationError,
  type FormatterSymbolOptions,
  OPTION_VOCABULARY,
  resolveNumberFormat,
} from "../../src/formatting/index";
import { DEFAULTS_LAYER_KEYS } from "../../src/formatting/number-format";
import { NOTATIONS } from "../../src/formatting/numbers/notation";

interface OptionSchemaEntry {
  readonly type: "separator" | "integer" | "symbol" | "enum" | "base" | "hex_capital";
  readonly default?: string | number | boolean | null;
  readonly fallback: string | number | boolean | null;
  // biome-ignore lint/style/useNamingConvention: the export's keys are the gem's.
  readonly defaults_layer: boolean;
  readonly values?: readonly string[];
  readonly recognized?: readonly string[];
  // biome-ignore lint/style/useNamingConvention: the export's keys are the gem's.
  readonly digit_affecting: boolean;
  readonly description: string;
}

interface ExportDocument {
  // biome-ignore lint/style/useNamingConvention: the export's keys are the gem's.
  readonly option_schema: Readonly<Record<string, OptionSchemaEntry>>;
}

const EXPORT = JSON.parse(
  readFileSync(join(__dirname, "../fixtures/number-formatter/number-formatter.json"), "utf8"),
) as ExportDocument;

const SCHEMA = EXPORT.option_schema;
const KEYS = Object.keys(SCHEMA);

function entry(key: string): OptionSchemaEntry {
  const value = SCHEMA[key];
  if (value === undefined) throw new Error(`option_schema has no ${key}`);
  return value;
}

function camelName(key: string): string {
  const name = OPTION_VOCABULARY.get(key);
  if (name === undefined) throw new Error(`no port vocabulary for ${key}`);
  return name;
}

function withOptions(options: Record<string, unknown>) {
  return { options: options as unknown as FormatterSymbolOptions };
}

describe("the option schema, mirrored by the port", () => {
  it("names every schema option in the port's vocabulary", () => {
    expect(KEYS).toHaveLength(23);
    for (const key of KEYS) expect(OPTION_VOCABULARY.get(key), key).toBeDefined();
    // `extends` is an authority-format key, not a format option.
    expect([...OPTION_VOCABULARY.keys()].filter((key) => !(key in SCHEMA))).toEqual(["extends"]);
  });

  it("mirrors the standard profile defaults and the defaults layer", () => {
    const withDefault = KEYS.filter((key) => "default" in entry(key));
    expect(withDefault.map(camelName).sort()).toEqual(Object.keys(STANDARD_DEFAULT_OPTIONS).sort());
    for (const key of withDefault) {
      expect(STANDARD_DEFAULT_OPTIONS[camelName(key)], key).toEqual(entry(key).default);
    }
    const layer = KEYS.filter((key) => entry(key).defaults_layer)
      .map(camelName)
      .sort();
    expect(layer).toEqual([...DEFAULTS_LAYER_KEYS].sort());
  });

  it("mirrors the recognized notation values", () => {
    const recognized = entry("notation").recognized ?? [];
    expect(recognized.filter((value) => value !== "basic").sort()).toEqual([...NOTATIONS].sort());
  });

  it("restricts hanging to the schema's values, with the schema's message", () => {
    const hanging = entry("hanging");
    for (const value of hanging.values ?? []) {
      expect(resolveNumberFormat(withOptions({ hanging: value }), "asciimath")).not.toBeNull();
    }
    expect(() => resolveNumberFormat(withOptions({ hanging: "drop" }), "asciimath")).toThrow(
      `one of ${(hanging.values ?? []).join(", ")}`,
    );
  });

  it("refuses invalid values per the schema's types", () => {
    const refusals = new Map<string, unknown>([
      ["integer", -1],
      ["separator", true],
      ["symbol", 5],
      ["hex_capital", 5],
    ]);
    for (const key of KEYS) {
      const spec = entry(key);
      const value = refusals.get(spec.type);
      if (value === undefined) continue;
      let caught: unknown;
      try {
        resolveNumberFormat(withOptions({ [camelName(key)]: value }), "asciimath");
      } catch (error) {
        caught = error;
      }
      expect(caught, `${key} (${spec.type})`).toBeInstanceOf(ConfigurationError);
      expect((caught as ConfigurationError).message, key).toContain(`:${key}`);
    }
  });
});
