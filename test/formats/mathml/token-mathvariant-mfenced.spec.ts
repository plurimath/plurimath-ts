// biome-ignore-all lint/style/useNamingConvention: normalized nodes carry the Ruby ivar names.
import { describe, expect, it } from "vitest";
import Plurimath from "../../../src/compat/index";
import { type NormalizedNode, normalize } from "../../../src/core/index";
import { parseMathml } from "../../../src/formats/mathml/parser";

function firstValue(xml: string): NormalizedNode {
  const model = normalize(parseMathml(xml));
  const value = model.fields.value;
  if (!Array.isArray(value) || value.length !== 1) throw new Error(`${xml}: unexpected value`);
  return value[0] as NormalizedNode;
}

describe("MathML token mathvariant", () => {
  it("wraps mn, mtext and ms in the named font style", () => {
    expect(firstValue('<math><mn mathvariant="bold">123</mn></math>')).toMatchObject({
      class: "Math::Function::FontStyle::Bold",
      fields: {
        parameter_one: { class: "Math::Number", fields: { value: "123" } },
        parameter_two: "bold",
      },
    });
    expect(firstValue('<math><mtext mathvariant="bold-fraktur">A</mtext></math>')).toMatchObject({
      class: "Math::Function::FontStyle::BoldFraktur",
      fields: {
        parameter_one: { class: "Math::Function::Text", fields: { parameter_one: "A" } },
        parameter_two: "bold-fraktur",
      },
    });
    expect(firstValue('<math><ms mathvariant="italic">abc</ms></math>')).toMatchObject({
      class: "Math::Function::FontStyle::Italic",
      fields: {
        parameter_one: { class: "Math::Function::Ms", fields: { parameter_one: "abc" } },
        parameter_two: "italic",
      },
    });
  });

  it("leaves a token bare without a known variant", () => {
    expect(firstValue("<math><mn>123</mn></math>")).toMatchObject({ class: "Math::Number" });
    expect(firstValue("<math><mtext>A</mtext></math>")).toMatchObject({
      class: "Math::Function::Text",
    });
    expect(firstValue("<math><ms>abc</ms></math>")).toMatchObject({ class: "Math::Function::Ms" });
    expect(firstValue('<math><mn mathvariant="unknown">123</mn></math>')).toMatchObject({
      class: "Math::Number",
    });
  });

  it("spells the wrapper through the existing writers", () => {
    const mn = new Plurimath('<math><mn mathvariant="bold">123</mn></math>', "mathml");
    expect(mn.toMathml()).toContain('<mrow mathvariant="bold">');
    expect(mn.toLatex()).toBe("\\mathbf{123}");
    expect(mn.toAsciimath()).toBe("mathbf(123)");
    expect(mn.toOmml()).toContain('<m:sty m:val="b"/>');

    const mtext = new Plurimath(
      '<math><mtext mathvariant="bold-fraktur">A</mtext></math>',
      "mathml",
    );
    expect(mtext.toMathml()).toContain('<mrow mathvariant="bold-fraktur">');
    expect(mtext.toOmml()).toContain('<m:scr m:val="fraktur"/>');
    expect(mtext.toOmml()).toContain('<m:sty m:val="b"/>');

    const ms = new Plurimath('<math><ms mathvariant="italic">abc</ms></math>', "mathml");
    expect(ms.toMathml()).toContain('<mrow mathvariant="italic">');
    expect(ms.toLatex()).toBe("\\mathit{\\text{“abc”}}");
    expect(ms.toAsciimath()).toBe('ii("“abc”")');
    expect(ms.toOmml()).toContain('<m:sty m:val="i"/>');
  });
});

describe("MathML mfenced default separators", () => {
  it("carries the default comma when no separators attribute is authored", () => {
    expect(firstValue("<math><mfenced><mi>x</mi><mn>1</mn></mfenced></math>")).toMatchObject({
      class: "Math::Function::Fenced",
      fields: { options: { separators: "," } },
    });
  });

  it("keeps an authored empty separator and an authored list", () => {
    expect(
      firstValue('<math><mfenced separators=""><mi>x</mi><mn>1</mn></mfenced></math>'),
    ).toMatchObject({
      class: "Math::Function::Fenced",
      fields: { options: { separators: "" } },
    });
    expect(
      firstValue('<math><mfenced separators=";"><mi>x</mi><mn>1</mn></mfenced></math>'),
    ).toMatchObject({
      class: "Math::Function::Fenced",
      fields: { options: { separators: ";" } },
    });
  });
});
