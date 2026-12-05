/**
 * Parity against the corpus's own `omml` and `html` targets.
 *
 * Since plurimath-testsuite#22 every AsciiMath, LaTeX and UnicodeMath group
 * declares `omml` and `html` targets, so the gem's bytes for those two formats
 * are in the shared corpus itself, beside `mathml` and the rest. This is the
 * same two-layer check the four P1 formats get from their own
 * `render-parity.spec.ts`:
 *
 *  1. **Corpus layer** — rebuild each case's recorded `model:` and require the
 *     renderer to reproduce `expected.<format>` byte for byte. A parser bug
 *     cannot hide or cause a failure here.
 *  2. **Round-trip layer** — parse `input` with the parser for the notation the
 *     case is written in, render, and compare. That is what a caller runs.
 *
 * A `cases/2` case may record that the gem REFUSED this target. A refusal has
 * no bytes, so it is asserted the other way round: the port must refuse it too,
 * at render, after the parse succeeds.
 *
 * "Reachable" is `readCorpusCases()`: every pinned case except the one
 * `corpus/exclusions.yaml` withholds, `text-unitsml-valid` (UnitsML is
 * deferred). Its output is pinned as a known divergence in the fixture half of
 * each `render-parity.spec.ts`, not here.
 *
 * The generated `parity-fixtures.json` beside each spec sweeps the same inputs
 * and is kept: it also carries the corpus rejections and records the phase each
 * refusal happens in. The two are cross-checked below, so a fixture and a pin
 * that drift apart fail in a test that names the case.
 */
import { describe, expect, it } from "vitest";
import { RenderError } from "../../src/core/index";
import { parseAsciimath } from "../../src/formats/asciimath/index";
import { parseLatex } from "../../src/formats/latex/index";
import { parseMathml } from "../../src/formats/mathml/parser";
import { parseOmml } from "../../src/formats/omml/parser";
import { parseUnicodemath } from "../../src/formats/unicodemath/index";
import { aliasIndex, buildNode, readCensus, readCorpusCases } from "../core/model-builder";

/** The parser for each notation, keyed by the corpus's `input_format` spelling. */
const PARSERS: Readonly<Record<string, (input: string) => unknown>> = {
  asciimath: parseAsciimath,
  latex: parseLatex,
  mathml: parseMathml,
  omml: parseOmml,
  unicode: parseUnicodemath,
};

export interface CorpusTargetPins {
  /** The corpus target key: `omml` or `html`. */
  readonly format: "html" | "omml";
  /** Renders a whole formula, as the gem's `Formula#to_<format>` does. */
  readonly renderFormula: (formula: never) => string;
  /** How many reachable cases carry `expected.<format>` bytes. */
  readonly rendered: number;
  /** The ids whose `<format>` target the gem refused, in pin order. */
  readonly refused: readonly string[];
  /**
   * The message every refusal must carry: one for all of them, or one per id.
   * Required when `refused` is not empty: a bare `RenderError` check would
   * also pass a refusal raised for an unrelated reason somewhere else in the
   * tree.
   */
  readonly refusedWith?: RegExp | ReadonlyMap<string, RegExp>;
  /**
   * Cases the gem renders that the port refuses, with the message it refuses
   * with: known renderer gaps, each logged in TODO.plan/deferred.md. A gap
   * that starts rendering, or refuses for another reason, fails here.
   */
  readonly renderGaps?: ReadonlyMap<string, RegExp>;
  /**
   * Cases where the port deliberately differs from the gem's bytes, keyed by
   * corpus id and logged in TODO.plan/deferred.md: `port` is the port's exact
   * bytes today, `gem` the bytes the fixture records for the gem. Pinned both
   * ways, as `KNOWN_DIVERGENCES` is: a port whose bytes move, or one that
   * starts matching the gem, fails here and the entry is revisited.
   */
  readonly divergences?: ReadonlyMap<string, CorpusDivergence>;
  /** The generated parity fixture's rows, for the cross-check. */
  readonly fixtureRows: readonly {
    readonly id: string;
    readonly expected?: string;
    readonly raisedIn?: string;
  }[];
}

export interface CorpusDivergence {
  readonly port: string;
  readonly gem: string;
  readonly reason: string;
}

export function describeCorpusTargets(pins: CorpusTargetPins): void {
  const { format, renderFormula } = pins;
  const cases = readCorpusCases();
  const aliases = aliasIndex(readCensus());
  const rendered = cases.filter((entry) => entry.expected.has(format));
  const refused = cases.filter((entry) => entry.refusals.has(format));
  const refusedWith = pins.refusedWith;
  if (refused.length > 0 && refusedWith === undefined) {
    throw new Error(`${format} corpus target: refusals are pinned without a refusedWith message`);
  }
  const refusalMessage = (id: string): RegExp => {
    const message = refusedWith instanceof RegExp ? refusedWith : refusedWith?.get(id);
    if (message === undefined)
      throw new Error(`${format} corpus target: no refusal message for ${id}`);
    return message;
  };
  const gaps = pins.renderGaps ?? new Map<string, RegExp>();
  const divergences = pins.divergences ?? new Map<string, CorpusDivergence>();
  const renderedHere = rendered.filter(
    (entry) => !gaps.has(entry.id) && !divergences.has(entry.id),
  );
  const gapCases = rendered.filter((entry) => gaps.has(entry.id));
  const divergentCases = rendered.filter((entry) => divergences.has(entry.id));
  const fixtureById = new Map(pins.fixtureRows.map((row) => [row.id, row] as const));

  const expectedBytes = (entry: (typeof cases)[number]): string => {
    const bytes = entry.expected.get(format);
    if (bytes === undefined) throw new Error(`case ${entry.id}: no expected.${format} recorded`);
    return bytes;
  };
  const parse = (entry: (typeof cases)[number]): unknown => {
    const parser = PARSERS[entry.inputFormat];
    if (parser === undefined) {
      throw new Error(`case ${entry.id}: no parser for input format ${entry.inputFormat}`);
    }
    return parser(entry.input);
  };

  describe(`${format} corpus target: what the pin carries`, () => {
    it(`has ${pins.rendered} cases with ${format} bytes and ${pins.refused.length} refusals`, () => {
      expect(rendered.length).toBe(pins.rendered);
      expect(refused.map((entry) => entry.id)).toStrictEqual(pins.refused);
    });

    it("accounts for every case, as a rendering or as a refusal", () => {
      for (const entry of cases) {
        expect(entry.expected.has(format) || entry.refusals.has(format), entry.id).toBe(true);
      }
    });

    it("records every refusal as a parse_error", () => {
      for (const entry of refused) {
        expect(entry.refusals.get(format), entry.id).toBe("parse_error");
      }
    });

    it("pins only render gaps the gem renders", () => {
      expect(gapCases.map((entry) => entry.id).sort()).toStrictEqual([...gaps.keys()].sort());
    });

    it("pins only divergences of cases the gem renders", () => {
      expect(divergentCases.map((entry) => entry.id).sort()).toStrictEqual(
        [...divergences.keys()].sort(),
      );
    });

    it("has a parser for every case's input format", () => {
      for (const entry of cases) {
        expect(Object.hasOwn(PARSERS, entry.inputFormat), entry.id).toBe(true);
      }
    });

    it("agrees with the generated parity fixture on every case", () => {
      // The fixture and the pin were written by different generators from the
      // same oracle. A rendering must carry the same bytes in both; a refusal
      // must be a render-phase refusal in the fixture.
      for (const entry of rendered) {
        // A divergence's gem bytes are the fixture's: the fixture holds what
        // the gem writes, and the pin holds what the port writes instead.
        expect(fixtureById.get(entry.id)?.expected, entry.id).toBe(
          divergences.get(entry.id)?.gem ?? expectedBytes(entry),
        );
      }
      for (const entry of refused) {
        const row = fixtureById.get(entry.id);
        expect(row?.expected, entry.id).toBeUndefined();
        expect(row?.raisedIn, entry.id).toBe("render");
      }
    });
  });

  describe(`${format} corpus target, corpus layer (recorded model -> bytes)`, () => {
    it.each(renderedHere.map((entry) => [entry.id, entry] as const))(
      "%s: rendering the gem's model reproduces the gem's bytes",
      (_id, entry) => {
        expect(renderFormula(buildNode(entry.model, aliases) as never)).toBe(expectedBytes(entry));
      },
    );

    it.each(refused.map((entry) => [entry.id, entry] as const))(
      "%s: rendering the gem's model is refused, as the gem refuses it",
      (_id, entry) => {
        const node = buildNode(entry.model, aliases);
        expect(() => renderFormula(node as never)).toThrow(RenderError);
        expect(() => renderFormula(node as never)).toThrow(refusalMessage(entry.id));
      },
    );

    it.each(gapCases.map((entry) => [entry.id, entry] as const))(
      "%s: a known render gap, refused where the gem renders",
      (_id, entry) => {
        const node = buildNode(entry.model, aliases);
        expect(() => renderFormula(node as never)).toThrow(gaps.get(entry.id) as RegExp);
      },
    );

    it.each(divergentCases.map((entry) => [entry.id, entry] as const))(
      "%s: a known divergence, the port's exact bytes and not the gem's",
      (_id, entry) => {
        const { port, gem, reason } = divergences.get(entry.id) as CorpusDivergence;
        expect(
          renderFormula(buildNode(entry.model, aliases) as never),
          `${entry.id}: ${reason}`,
        ).toBe(port);
        expect(port, `${entry.id} now matches the gem — drop the divergence (${reason})`).not.toBe(
          gem,
        );
      },
    );
  });

  describe(`${format} corpus target, round-trip layer (input -> parse -> render)`, () => {
    it.each(renderedHere.map((entry) => [entry.id, entry] as const))(
      "%s: parse + render reproduces the gem's bytes",
      (_id, entry) => {
        expect(renderFormula(parse(entry) as never)).toBe(expectedBytes(entry));
      },
    );

    it.each(refused.map((entry) => [entry.id, entry] as const))(
      "%s: parses, then refuses to render, as the gem does",
      (_id, entry) => {
        // Parsed outside the assertion: a parser that refused instead would be
        // a different divergence, and must fail as such.
        const tree = parse(entry);
        expect(() => renderFormula(tree as never)).toThrow(RenderError);
        expect(() => renderFormula(tree as never)).toThrow(refusalMessage(entry.id));
      },
    );

    it.each(gapCases.map((entry) => [entry.id, entry] as const))(
      "%s: parses, then hits the known render gap",
      (_id, entry) => {
        const tree = parse(entry);
        expect(() => renderFormula(tree as never)).toThrow(gaps.get(entry.id) as RegExp);
      },
    );

    it.each(divergentCases.map((entry) => [entry.id, entry] as const))(
      "%s: parses, then renders the known divergence",
      (_id, entry) => {
        const { port, gem, reason } = divergences.get(entry.id) as CorpusDivergence;
        const actual = renderFormula(parse(entry) as never);
        expect(actual, `${entry.id}: ${reason}`).toBe(port);
        expect(
          actual,
          `${entry.id} now matches the gem — drop the divergence (${reason})`,
        ).not.toBe(gem);
      },
    );
  });
}
