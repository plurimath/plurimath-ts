/**
 * The MathML element layer's own rules (`src/formats/mathml/mml.ts`), where it
 * reads MathML differently from the gem's lutaml mapping on purpose. Each case
 * here is one entry of `MATHML_INPUT_DIFFERENCES`; parity with the gem on
 * ordinary MathML is `./model-parity.spec.ts`.
 */

import { describe, expect, it } from "vitest";
import { type NormalizedNode, normalize, ParseError } from "../../../src/core/index";
import {
  MATHML_INPUT_DIFFERENCES,
  type MmlNode,
  MmlParseError,
  parseMml,
} from "../../../src/formats/mathml/mml";
import { parseMathml } from "../../../src/formats/mathml/parser";

const NS = 'xmlns="http://www.w3.org/1998/Math/MathML"';

function first(text: string): MmlNode {
  const child = parseMml(text).children[0];
  if (child === undefined || typeof child === "string") throw new Error("no element child");
  return child;
}

describe("the documented differences", () => {
  it("lists each one with a reason", () => {
    expect(MATHML_INPUT_DIFFERENCES.length).toBe(8);
    for (const [what, why] of MATHML_INPUT_DIFFERENCES) {
      expect(what.length).toBeGreaterThan(0);
      expect(why.length).toBeGreaterThan(0);
    }
  });

  it("refuses a root other than math", () => {
    expect(() => parseMml(`<foo ${NS}><mi>a</mi></foo>`)).toThrow(MmlParseError);
    expect(() => parseMathml(`<foo ${NS}><mi>a</mi></foo>`)).toThrow(ParseError);
  });

  it("skips an element in a non-MathML namespace, and reads a document without one", () => {
    expect(parseMml(`<math ${NS}><mi xmlns="urn:x">a</mi></math>`).children).toStrictEqual([]);
    expect(first("<math><mi>a</mi></math>").kind).toBe("Mi");
  });

  it("keeps children and text wherever they appear", () => {
    const mn = first(`<math ${NS}><mn>1<mi>z</mi>2</mn></math>`);
    expect(mn.value).toStrictEqual(["1", "2"]);
    expect(mn.children.map((c) => (typeof c === "string" ? c : c.kind))).toStrictEqual([
      "1",
      "Mi",
      "2",
    ]);
  });

  it("skips prefixed attributes", () => {
    const mi = first(
      `<math ${NS}><mi mathvariant="normal" xmlns:e="urn:e" e:mathvariant="bold">x</mi></math>`,
    );
    expect([...mi.attributes]).toStrictEqual([["mathvariant", "normal"]]);
  });

  it('reads xmlns="" as no namespace', () => {
    expect(first('<math xmlns=""><mi xmlns="">x</mi></math>').kind).toBe("Mi");
  });

  it("reads CDATA as text", () => {
    expect(first(`<math ${NS}><mi><![CDATA[x]]></mi></math>`).value).toStrictEqual(["x"]);
  });

  it("reads index and length only as plain decimal integers", () => {
    const glyph = (index: string) => first(`<math ${NS}><mglyph index="${index}"/></math>`);
    expect(glyph(" 4 ").attributes.get("index")).toBe(4);
    expect(glyph("010").attributes.get("index")).toBe(10);
    expect(glyph("1.5").attributes.has("index")).toBe(false);
    expect(glyph("1e2").attributes.has("index")).toBe(false);
  });

  it("keeps a token's value as a list of its text nodes", () => {
    expect(first(`<math ${NS}><annotation>q</annotation></math>`).value).toStrictEqual(["q"]);
  });
});

describe("annotation-xml inside semantics", () => {
  it("records its content as text, not an object address", () => {
    const model = normalize(
      parseMathml(
        `<math ${NS}><semantics><mi>x</mi><annotation-xml encoding="MathML-Content">\n` +
          `  <mrow>\n    <mi>a</mi>\n    <mo>+</mo>\n    <mn>1</mn>\n  </mrow>\n` +
          `</annotation-xml></semantics></math>`,
      ),
    );
    const semantics = (model.fields.value as NormalizedNode[])[0] as NormalizedNode;
    expect(semantics.class).toBe("Math::Function::Semantics");
    expect(semantics.fields.parameter_two).toStrictEqual([
      {
        "annotation-xml": [{ class: "Math::Symbols::Symbol", fields: { value: "a+1" } }],
      },
    ]);
  });
});

describe("text cost", () => {
  it("stays linear on a long run of inner whitespace", () => {
    const text = `a${" ".repeat(32_000)}b`;
    const started = performance.now();
    parseMathml(`<math ${NS}><mi>${text}</mi></math>`);
    // The anchored-regex strip this replaced took tens of seconds at 32 000 spaces.
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe("maction", () => {
  const value = (inner: string) =>
    normalize(parseMathml(`<math ${NS}>${inner}</math>`)).fields.value;
  const child = (symbol: string) => value(`<mi>${symbol}</mi>`);

  it("reads the selected child (MathML 3 §3.7.1)", () => {
    expect(value("<maction><mi>x</mi><mi>y</mi></maction>")).toStrictEqual(child("x"));
    expect(value('<maction selection="2"><mi>x</mi><mi>y</mi></maction>')).toStrictEqual(
      child("y"),
    );
    expect(value('<maction selection=" 2 "><mi>x</mi><mi>y</mi></maction>')).toStrictEqual(
      child("y"),
    );
  });

  it("falls back to the first child for a non-digit or out-of-range selection", () => {
    expect(value('<maction selection="0"><mi>x</mi><mi>y</mi></maction>')).toStrictEqual(
      child("x"),
    );
    expect(value('<maction selection="99"><mi>x</mi><mi>y</mi></maction>')).toStrictEqual(
      child("x"),
    );
    expect(value('<maction selection="abc"><mi>x</mi><mi>y</mi></maction>')).toStrictEqual(
      child("x"),
    );
  });

  it("skips alignment markers and counts text children", () => {
    expect(
      value('<maction selection="2"><mi>x</mi><malignmark/><mi>y</mi></maction>'),
    ).toStrictEqual(child("y"));
    expect(value('<maction selection="2"><mi>x</mi>tail<mi>y</mi></maction>')).toStrictEqual(
      child("tail"),
    );
  });

  it("yields nil for an empty maction", () => {
    expect(value("<maction></maction>")).toStrictEqual(value(""));
  });
});
