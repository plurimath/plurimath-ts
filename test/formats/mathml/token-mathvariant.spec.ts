/** biome-ignore-all lint/style/useNamingConvention: expected models carry the gem's
 * field names (`parameter_one`). */
// MathML 3 gives mathvariant to every token element: mn, mtext and ms wrap
// their token in the FontStyle class the way mi and mo do.
import { describe, expect, it } from "vitest";
import { normalize } from "../../../src/core/index";
import { parseMathml } from "../../../src/formats/mathml/index";

const MATH = (body: string) => `<math xmlns="http://www.w3.org/1998/Math/MathML">${body}</math>`;

type Node = {
  class: string;
  fields: Record<string, unknown>;
};

function first(input: string): Node {
  const model = normalize(parseMathml(input)) as unknown as {
    fields: { value: Node[] };
  };
  const [node] = model.fields.value;
  if (node === undefined) throw new Error(`${input}: no top-level value`);
  return node;
}

describe("token mathvariant", () => {
  it("wraps mtext in its mathvariant font style", () => {
    expect(first(MATH('<mtext mathvariant="bold-fraktur">A</mtext>'))).toStrictEqual({
      class: "Math::Function::FontStyle::BoldFraktur",
      fields: {
        parameter_one: {
          class: "Math::Function::Text",
          fields: { lang: null, parameter_one: "A" },
        },
        parameter_two: "bold-fraktur",
      },
    });
  });

  it("wraps mn in its mathvariant font style", () => {
    expect(first(MATH('<mn mathvariant="bold">1</mn>'))).toStrictEqual({
      class: "Math::Function::FontStyle::Bold",
      fields: {
        parameter_one: {
          class: "Math::Number",
          fields: { base: null, mini_sub_sized: false, mini_sup_sized: false, value: "1" },
        },
        parameter_two: "bold",
      },
    });
  });

  it("wraps ms in its mathvariant font style, keeping its quotes", () => {
    const ms = first(MATH('<ms mathvariant="italic" lquote="[" rquote="]">x</ms>'));
    expect(ms.class).toBe("Math::Function::FontStyle::Italic");
    expect(ms.fields.parameter_two).toBe("italic");
    const inner = ms.fields.parameter_one as Node;
    expect(inner.class).toBe("Math::Function::Ms");
    expect(inner.fields.parameter_one).toBe("x");
    expect(inner.fields.options).toStrictEqual({ lquote: "[", rquote: "]" });
  });

  it("leaves tokens without mathvariant unwrapped", () => {
    expect(first(MATH("<mtext>A</mtext>")).class).toBe("Math::Function::Text");
    expect(first(MATH("<mn>1</mn>")).class).toBe("Math::Number");
    expect(first(MATH("<ms>x</ms>")).class).toBe("Math::Function::Ms");
  });
});
