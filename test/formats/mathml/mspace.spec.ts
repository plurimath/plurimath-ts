// biome-ignore-all lint/style/useNamingConvention: normalized nodes carry the Ruby ivar names.
/**
 * The MathML reader and every writer for the `<mspace>` token (plurimath#837):
 * a non-breaking `<mspace>` keeps its authored width, height and depth on a
 * `Math::Function::Mspace` node; an authored `mathbackground` wraps it in a
 * `Color` panel; a breaking `<mspace linebreak="…"/>` keeps its `Linebreak`
 * node.
 */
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

describe("MathML mspace in the model", () => {
  it("keeps a plain mspace with its authored extents", () => {
    expect(firstValue('<math><mspace width="50px" height="20px" depth="5px"/></math>')).toEqual({
      class: "Math::Function::Mspace",
      fields: { depth: "5px", height: "20px", width: "50px" },
    });
  });

  it("leaves absent extents nil and keeps an authored empty string, as the gem does", () => {
    expect(firstValue('<math><mspace width="1em"/></math>')).toEqual({
      class: "Math::Function::Mspace",
      fields: { depth: null, height: null, width: "1em" },
    });
    // `node_options` skips only a nil attribute; measured on the mspace oracle,
    // `<mspace width="" height="2ex"/>` carries `width: ""`.
    expect(firstValue('<math><mspace width="" height="2ex"/></math>')).toEqual({
      class: "Math::Function::Mspace",
      fields: { depth: null, height: "2ex", width: "" },
    });
    expect(firstValue("<math><mspace/></math>")).toEqual({
      class: "Math::Function::Mspace",
      fields: { depth: null, height: null, width: null },
    });
  });

  it("wraps a mathbackground panel the way mstyle builds one", () => {
    expect(firstValue('<math><mspace width="50px" mathbackground="red"/></math>')).toEqual({
      class: "Math::Function::Color",
      fields: {
        options: { backgroundcolor: true },
        parameter_one: {
          class: "Math::Function::Text",
          fields: { lang: null, parameter_one: "red" },
        },
        parameter_two: {
          class: "Math::Function::Mspace",
          fields: { depth: null, height: null, width: "50px" },
        },
      },
    });
  });

  it("keeps the linebreak node of a breaking mspace", () => {
    expect(firstValue('<math><mspace linebreak="newline"/></math>')).toEqual({
      class: "Math::Function::Linebreak",
      fields: { attributes: { linebreak: "newline" }, parameter_one: null },
    });
  });
});

describe("MathML mspace writers", () => {
  it("spells the extents back as a self-closing mspace, present attributes only", () => {
    const full = new Plurimath(
      '<math><mspace width="50px" height="20px" depth="5px"/></math>',
      "mathml",
    );
    expect(full.toMathml()).toContain('<mspace width="50px" height="20px" depth="5px"/>');

    const bare = new Plurimath('<math><mspace width="1em"/></math>', "mathml");
    expect(bare.toMathml()).toContain('<mspace width="1em"/>');
    expect(bare.toMathml()).not.toContain("height=");
    expect(bare.toMathml()).not.toContain("depth=");
  });

  it("writes the background panel around the mspace", () => {
    const panel = new Plurimath(
      '<math><mspace width="50px" mathbackground="red"/></math>',
      "mathml",
    );
    expect(panel.toMathml()).toContain('<mrow mathbackground="red">');
    expect(panel.toMathml()).toContain('<mspace width="50px"/>');
  });

  it("spells LaTeX hspace only for an authored width", () => {
    const wide = new Plurimath('<math><mspace width="50px" height="20px"/></math>', "mathml");
    expect(wide.toLatex()).toBe("\\hspace{50px}");
    const tall = new Plurimath('<math><mspace height="3ex"/></math>', "mathml");
    expect(tall.toLatex()).not.toContain("hspace");
  });

  it("writes nothing in the text formats", () => {
    const space = new Plurimath('<math><mspace width="50px"/></math>', "mathml");
    expect(space.toAsciimath()).toBe("");
    expect(space.toUnicodemath()).toBe("");
    expect(space.toHtml()).toBe("");
  });

  it("writes the OMML zero-width-space run", () => {
    const space = new Plurimath('<math><mspace width="50px"/></math>', "mathml");
    expect(space.toOmml()).toMatch(/<m:r>\s*<m:t>&#8203;<\/m:t>\s*<\/m:r>/);
  });
});
