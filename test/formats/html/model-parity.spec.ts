/**
 * HTML parse parity against the oracle: for every fixture input,
 * normalise → grammar → transform → `normalize` must deep-equal the model the
 * gem recorded for `Plurimath::Math.parse(input, :html)`, and the normalised
 * text must match `Html::Parser#normalized_text` byte for byte.
 *
 * The fixtures are generated, never hand-written
 * (`scripts/generate-html-model-fixtures.rb`), mainly from two sources: the round trip
 * the gem's own `to_html_round_trip_spec.rb` performs over every pinned corpus
 * case — parse, `to_html`, strip whitespace, parse back — plus a rule-coverage
 * list for the constructs that round trip never reaches.
 * `transform-coverage.spec.ts` is what proves the second list is doing its job.
 *
 * A `locale` group adds rows parsed under the gem's `locale:` parse option
 * (`Math.parse(input, :html, locale:)`); each records its locale, and this suite
 * passes it back as `{ locale }`. A row with no `locale` ran under the default.
 *
 * Refusals are pinned as first-class outcomes: a row with `raises` must throw
 * here too, and a row with a `model` must not.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalize, ParseError, RenderError } from "../../../src/core/index";
import { toAsciimath } from "../../../src/formats/asciimath/renderer";
import { parseHtmlNormalized } from "../../../src/formats/html/grammar";
import { parseHtml } from "../../../src/formats/html/parser";
import { preprocess } from "../../../src/formats/html/preprocess";
import { toLatex } from "../../../src/formats/latex/renderer";
import { toMathml } from "../../../src/formats/mathml/renderer";
import { toUnicodemath } from "../../../src/formats/unicodemath/renderer";
import { ParseFailed, type ParseValue, Slice } from "../../../src/pegkit/index";

const HERE = dirname(fileURLToPath(import.meta.url));

import {
  FIXTURE_DIVERGENCE_REASONS,
  FIXTURE_TEXT_DIVERGENCES,
  type FixtureTextDivergence,
} from "../text-target-divergences";

interface FixtureCase {
  readonly group: string;
  readonly input: string;
  /** The `locale:` parse option the gem ran under; absent for the default. */
  readonly locale?: string;
  readonly normalized?: string;
  readonly model?: unknown;
  readonly raises?: string;
  readonly raisedIn?: string;
  /** The gem's render of the parsed formula per target, or the class it raised. */
  /** The gem's grammar tree for `normalized`, flattened; `null` where it refused. */
  readonly tree?: unknown;
  readonly rendered?: { readonly [target: string]: string | { readonly raises: string } };
}

interface Fixtures {
  readonly schema: string;
  readonly caseCount: number;
  readonly parsedCount: number;
  readonly raisedCount: number;
  readonly corpusHtmlCount: number;
  readonly cases: readonly FixtureCase[];
}

const fixtures = JSON.parse(readFileSync(join(HERE, "model-fixtures.json"), "utf8")) as Fixtures;

const parsed = fixtures.cases.filter((entry) => entry.model !== undefined);
const raised = fixtures.cases.filter((entry) => entry.raises !== undefined);

/** The renderers the generator's `RENDER_TARGETS` names, in the same spelling. */
const RENDERERS = {
  asciimath: toAsciimath,
  latex: toLatex,
  mathml: toMathml,
  unicodemath: toUnicodemath,
} as const;

type Target = keyof typeof RENDERERS;

/** Every (row, target) pair the gem rendered or refused, from the no-locale rows. */
const renders = fixtures.cases.flatMap((entry) =>
  Object.entries(entry.rendered ?? {}).map(([target, outcome]) => ({
    entry,
    target: target as Target,
    outcome,
  })),
);
const renderedBytes = renders.filter(
  (row): row is typeof row & { outcome: string } => typeof row.outcome === "string",
);
const renderRefused = renders.filter((row) => typeof row.outcome !== "string");
const htmlDivergences = FIXTURE_TEXT_DIVERGENCES["html/model-fixtures"];
const htmlDivergence = (row: (typeof renders)[number]) =>
  htmlDivergences.get(`${row.entry.group}|${row.entry.input}|${row.target}`);
/** The rendered rows this port reproduces, and the ones it does not. */
const renderedMatching = renderedBytes.filter((row) => htmlDivergence(row) === undefined);
const renderedDivergent = renderedBytes.filter((row) => htmlDivergence(row) !== undefined);

/** The parse options a row was recorded under: its `locale`, when it has one. */
function optionsFor(entry: FixtureCase): { locale: string } | undefined {
  return entry.locale === undefined ? undefined : { locale: entry.locale };
}

/** A test label: the row's group, plus the locale it was parsed under. */
function label(entry: FixtureCase): string {
  return entry.locale === undefined ? entry.group : `${entry.group} ${entry.locale}`;
}

describe("the HTML fixture set", () => {
  it("is the schema this suite reads", () => {
    expect(fixtures.schema).toBe("plurimath-corpus/html-model/1");
  });

  // A suite that quietly ran zero cases has happened in this repository before.
  // This alone only checks the counts against each other and the header's OWN
  // fields, so a regeneration that empties a category and edits the header to
  // match still passes it — the two checks below anchor `raised` and the
  // normalisation-refusal subset to a literal instead, so emptying either
  // fails here regardless of what the header says.
  it("has the counts its header records", () => {
    expect(fixtures.cases.length).toBe(fixtures.caseCount);
    expect(parsed.length).toBe(fixtures.parsedCount);
    expect(raised.length).toBe(fixtures.raisedCount);
    expect(parsed.length + raised.length).toBe(fixtures.caseCount);
  });

  it("actually has refusals, not merely a header count that says so", () => {
    expect(raised.length).toBeGreaterThan(0);
  });

  it("actually has a case that fails during normalisation, not merely a header count that says so", () => {
    const normalisationRefused = fixtures.cases.filter((entry) => entry.normalized === undefined);
    expect(normalisationRefused.length).toBeGreaterThan(0);
  });

  it("draws most of its inputs from the corpus's own HTML round trip", () => {
    const fromCorpus = fixtures.cases.filter((entry) => entry.group === "corpus-html");
    expect(fromCorpus.length).toBe(fixtures.corpusHtmlCount);
    expect(fromCorpus.length).toBeGreaterThan(50);
  });
});

describe("normalisation", () => {
  it.each(
    fixtures.cases
      .filter((entry) => entry.normalized !== undefined)
      .map((entry) => [label(entry), entry.input, entry] as const),
  )("%s %j: matches Html::Parser#normalized_text", (_group, _input, entry) => {
    expect(preprocess(entry.input).text).toBe(entry.normalized);
  });

  // The rows that have no `normalized` are the ones where the gem raised
  // BEFORE producing a string. Nothing else may land in that bucket, and the
  // port has to raise there too.
  it.each(
    fixtures.cases
      .filter((entry) => entry.normalized === undefined)
      .map((entry) => [entry.input, entry] as const),
  )("%j: raises where the gem's normalisation raised", (_input, entry) => {
    expect(entry.raisedIn).toBe("normalize");
    expect(() => preprocess(entry.input)).toThrow();
  });
});

describe("the parsed model", () => {
  it.each(parsed.map((entry) => [label(entry), entry.input, entry] as const))(
    "%s %j: deep-equals the gem's",
    (_group, _input, entry) => {
      expect(normalize(parseHtml(entry.input, optionsFor(entry)))).toStrictEqual(entry.model);
    },
  );
});

type PlainTree = string | null | PlainTree[] | { [key: string]: PlainTree };

/** The tree with slices flattened to their text, as the generator serializes it. */
function plain(value: ParseValue): PlainTree {
  if (value === null) return null;
  if (typeof value === "string") return value;
  if (value instanceof Slice) return value.text;
  if (Array.isArray(value)) return value.map(plain);
  const result: Record<string, PlainTree> = {};
  for (const [key, nested] of Object.entries(value)) result[key] = plain(nested);
  return result;
}

const withTree = fixtures.cases.filter(
  (entry): entry is FixtureCase & { normalized: string } =>
    entry.tree !== undefined && entry.normalized !== undefined,
);

describe("the parse tree", () => {
  it("has the rows it was generated with", () => {
    expect(withTree.length).toBe(276);
    expect(withTree.filter((entry) => entry.tree === null).length).toBe(13);
  });

  it.each(withTree.map((entry) => [entry.group, entry.input, entry] as const))(
    "%s %j: matches the tree Html::Parse built",
    (_group, _input, entry) => {
      if (entry.tree === null) {
        expect(() => parseHtmlNormalized(entry.normalized)).toThrow(ParseFailed);
      } else {
        expect(plain(parseHtmlNormalized(entry.normalized))).toStrictEqual(entry.tree);
      }
    },
  );
});

describe("the rendered output of the parsed model", () => {
  // Pinned as literals, so a regeneration that drops the `rendered` field, or
  // a target, fails here rather than leaving the two blocks below vacuous.
  it("has the rows and targets it was generated with", () => {
    expect(fixtures.cases.filter((entry) => entry.rendered !== undefined).length).toBe(263);
    expect(Object.keys(RENDERERS).length).toBe(4);
    expect(renderedBytes.length).toBe(899);
    expect(renderRefused.length).toBe(153);
    expect(renderedDivergent.length).toBe(htmlDivergences.size);
  });

  it.each(
    renderedMatching.map((row) => [row.entry.group, row.entry.input, row.target, row] as const),
  )("%s %j to %s: reproduces the gem's bytes", (_group, _input, _target, row) => {
    expect(RENDERERS[row.target](parseHtml(row.entry.input))).toBe(row.outcome);
  });

  it.each(
    renderedDivergent.map((row) => [row.entry.group, row.entry.input, row.target, row] as const),
  )(
    "%s %j to %s: a known divergence, the port's exact bytes and not the recorded ones",
    (_group, _input, _target, row) => {
      const { port, gem, why } = htmlDivergence(row) as FixtureTextDivergence;
      expect(
        gem,
        `${row.entry.input} to ${row.target}: the recorded bytes moved under the divergence`,
      ).toBe(row.outcome);
      expect(
        RENDERERS[row.target](parseHtml(row.entry.input)),
        `${row.entry.input} to ${row.target}: ${FIXTURE_DIVERGENCE_REASONS[why]}`,
      ).toBe(port);
      expect(
        port,
        `${row.entry.input} to ${row.target} now writes the recorded bytes — drop the divergence (${FIXTURE_DIVERGENCE_REASONS[why]})`,
      ).not.toBe(gem);
    },
  );

  it.each(renderRefused.map((row) => [row.entry.group, row.entry.input, row.target, row] as const))(
    "%s %j to %s: is refused at render, as the gem refuses it",
    (_group, _input, _target, row) => {
      // The gem's renderer fails with a NoMethodError that `Formula#to_<target>`
      // reports as `Math::ParseError`; the port reports a render failure as
      // `RenderError`, so the class is the port's own and
      // the phase, after a successful parse, is what is compared.
      expect(row.outcome).toStrictEqual({ raises: "Plurimath::Math::ParseError" });
      const formula = parseHtml(row.entry.input);
      expect(() => RENDERERS[row.target](formula)).toThrow(RenderError);
    },
  );
});

describe("the inputs the gem refuses", () => {
  it.each(raised.map((entry) => [label(entry), entry.input, entry] as const))(
    "%s %j: is refused here too",
    (_group, _input, entry) => {
      // Every refusal reaches `Plurimath::Math.parse`'s boundary as a
      // `ParseError`, whichever stage raised — including the normalisation
      // `RangeError`, which `math.rb:48-49` funnels into one. `parseHtml` stands
      // at the same boundary, so the type is required on every row rather than
      // only on the `raisedIn: "parse"` ones.
      expect(entry.raises).toBe("Plurimath::Math::ParseError");
      expect(() => parseHtml(entry.input, optionsFor(entry))).toThrow(ParseError);
    },
  );
});

/**
 * The shapes the GEM's own transform leaves unmatched, RE-DERIVED here from the
 * gem's recorded models rather than read from anywhere.
 *
 * This is an observation, not a gate. Nothing refuses on it: the transform
 * keeps an unmatched hash exactly as the gem does, and what actually holds the
 * port to the gem is the deep-equality above, which compares against the model
 * the gem produced. Recording the set still earns its place — it says out loud
 * which constructs the gem answers with a raw hash, and it fails if a fixture
 * regeneration changes that set without anyone noticing.
 */
const GEM_UNMATCHED_SIGNATURES: readonly string[] = [
  "binary=simple,first_value=sequence,second_value=simple,sequence=simple",
  "binary=simple,first_value=simple",
  "binary_number=simple,expression=sequence",
  "binary_number=simple,expression=simple",
  "binary_number=simple,parse_parenthesis=simple",
  "expression=other,sequence=simple",
  "expression=other,sub_sup=simple,sub_value=sequence,sup_value=simple",
  "expression=other,symbol=simple",
  "expression=sequence,hex_number=simple",
  "expression=sequence,octal_number=simple",
  "expression=sequence,sequence=sequence",
  "expression=sequence,sum_prod=simple",
  "expression=simple,hex_number=simple",
  "expression=simple,lparen=simple,rparen=simple,sequence=simple",
  "expression=simple,octal_number=simple",
  "expression=simple,sum_prod=simple",
  "expression=simple,tr_value=sequence",
  "first_value=sequence,unary=simple",
  "hex_number=simple,parse_parenthesis=simple",
  "number=simple,parse_parenthesis=simple",
  "octal_number=simple,parse_parenthesis=simple",
  "parse_parenthesis=other",
  "parse_parenthesis=simple,sequence=sequence",
  "parse_parenthesis=simple,td_value=simple",
  "parse_parenthesis=simple,tr_value=simple",
  "sequence=other",
  "sub_sup=other,sup_value=simple",
  "sub_sup=sequence,sub_value=sequence",
  "sub_sup=sequence,sub_value=simple",
  "sub_sup=sequence,sub_value=simple,sup_value=simple",
  "sub_sup=sequence,sup_value=sequence",
  "sub_sup=sequence,sup_value=simple",
  "table_value=other",
  "unary_function=other",
];

describe("the signatures the gem leaves unmatched", () => {
  const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

  // A serialized node is `{class, fields}` and stands for a real model object,
  // so it is a LEAF here — the same thing `shapeOf` sees when the transform
  // hands it a draft rather than a plain hash.
  const isSerializedNode = (value: unknown): boolean =>
    isPlainObject(value) &&
    Object.keys(value).length === 2 &&
    "class" in value &&
    "fields" in value;

  const isRawHash = (value: unknown): boolean => isPlainObject(value) && !isSerializedNode(value);

  const serializedShapeOf = (value: unknown): "simple" | "sequence" | "other" => {
    if (Array.isArray(value)) {
      return value.every((item) => !Array.isArray(item) && !isRawHash(item)) ? "sequence" : "other";
    }
    return isRawHash(value) ? "other" : "simple";
  };

  const signatureOf = (hash: Record<string, unknown>): string =>
    Object.entries(hash)
      .map(([key, value]) => `${key}=${serializedShapeOf(value)}`)
      .sort()
      .join(",");

  const measured = new Set<string>();
  const collect = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) collect(item);
      return;
    }
    if (!isPlainObject(value)) return;
    if (isSerializedNode(value)) {
      for (const field of Object.values(value.fields as Record<string, unknown>)) collect(field);
      return;
    }
    // The only EMPTY hashes in these models are `Math::Function::Table#options`
    // and `Math::Function::Linebreak#attributes` — model fields that happen to
    // hold a Hash, not Parslet nodes that failed to match. A node that failed
    // to match always carries at least the key it was captured under.
    if (Object.keys(value).length > 0) measured.add(signatureOf(value));
    for (const entry of Object.values(value)) collect(entry);
  };
  for (const entry of parsed) collect(entry.model);

  it("found some, so this check is not passing on an empty walk", () => {
    expect(measured.size).toBeGreaterThan(20);
  });

  it("is exactly the set recorded above", () => {
    expect([...measured].sort()).toStrictEqual([...GEM_UNMATCHED_SIGNATURES].sort());
  });
});

/**
 * P1 item 8's malformed-input classes, probed for HTML by the generator's
 * `MALFORMED_COVERAGE` and pinned here as `[group, accepted, refused]`. A
 * refused row is checked by "the inputs the gem refuses" above and an accepted
 * one by "the parsed model", so this only guards that every class was probed
 * and that a regeneration cannot quietly move or drop a row. A candidate that
 * an earlier group already holds is deduplicated into that group, which is why
 * some classes count fewer rows than the generator lists.
 */
describe("the malformed-input classes", () => {
  const Classes: readonly (readonly [group: string, accepted: number, refused: number])[] = [
    ["malformed-entities", 6, 1],
    ["malformed-fences", 0, 4],
    ["malformed-fraction", 3, 0],
    ["malformed-power", 1, 3],
    ["malformed-trailing", 0, 2],
  ];

  it("probes all five classes", () => {
    expect(Classes.map(([group]) => group)).toStrictEqual([
      "malformed-entities",
      "malformed-fences",
      "malformed-fraction",
      "malformed-power",
      "malformed-trailing",
    ]);
  });

  it.each(Classes)("%s: %i accepted, %i refused", (group, accepted, refused) => {
    const rows = fixtures.cases.filter((entry) => entry.group === group);
    expect(rows.filter((entry) => entry.model !== undefined).length).toBe(accepted);
    expect(rows.filter((entry) => entry.raises !== undefined).length).toBe(refused);
  });
});
