// biome-ignore-all lint/style/useNamingConvention: normalized model nodes carry the Ruby ivar names.
// MathML 4 makes mathvariant global, so it can sit on an <mrow> (the shape
// plurimath#477 emits). plurimath/mml#98 added the attribute to Mml::V4::Mrow
// so the Ruby reader keeps it; this reader keeps every unprefixed attribute
// and reaches the same font-style wrapper. Expected bytes were measured from
// the Ruby oracle with plurimath/mml#98 merged.
import { describe, expect, it } from "vitest";
import Plurimath from "../../../src/compat/index";
import { normalize } from "../../../src/core/index";
import { parseMathml } from "../../../src/formats/mathml/parser";

const NS = 'xmlns="http://www.w3.org/1998/Math/MathML"';

// The fourteen mathvariant values MathML 4 defines.
const MATHVARIANT_VALUES: readonly string[] = [
  "normal",
  "bold",
  "italic",
  "bold-italic",
  "double-struck",
  "bold-fraktur",
  "script",
  "bold-script",
  "fraktur",
  "sans-serif",
  "bold-sans-serif",
  "sans-serif-italic",
  "sans-serif-bold-italic",
  "monospace",
];

function roundTrip(variant: string): string {
  return (
    '<math xmlns="http://www.w3.org/1998/Math/MathML" display="block" displaystyle="true">\n' +
    `  <mrow mathvariant="${variant}">\n` +
    "    <mrow>\n" +
    "      <mi>R</mi>\n" +
    "      <mi>N</mi>\n" +
    "    </mrow>\n" +
    "  </mrow>\n" +
    "</math>\n"
  );
}

describe("MathML 4 mathvariant on mrow (plurimath/mml#98)", () => {
  it("keeps script on the mrow through a round-trip and converts both ways", () => {
    const formula = new Plurimath(
      `<math ${NS}><mrow mathvariant="script"><mi>R</mi><mi>N</mi></mrow></math>`,
      "mathml",
    );
    const mathml = formula.toMathml();
    expect(mathml).toContain('<mrow mathvariant="script">');
    expect(mathml).toBe(roundTrip("script"));
    expect(formula.toLatex()).toBe("\\mathcal{R N}");
    expect(formula.toAsciimath()).toBe("mathcal(R N)");
  });

  it("wraps the row's children in the named font style in the reader model", () => {
    const model = normalize(
      parseMathml(`<math ${NS}><mrow mathvariant="script"><mi>R</mi><mi>N</mi></mrow></math>`),
    );
    expect(model).toMatchObject({
      class: "Math::Formula",
      fields: {
        value: [
          {
            class: "Math::Function::FontStyle::Script",
            fields: {
              parameter_one: {
                class: "Math::Formula",
                fields: {
                  value: [
                    { class: "Math::Symbols::Symbol", fields: { value: "R" } },
                    { class: "Math::Symbols::Symbol", fields: { value: "N" } },
                  ],
                },
              },
              parameter_two: "script",
            },
          },
        ],
      },
    });
  });

  it("preserves every MathML 4 mathvariant value on the mrow", () => {
    for (const variant of MATHVARIANT_VALUES) {
      const formula = new Plurimath(
        `<math ${NS}><mrow mathvariant="${variant}"><mi>R</mi><mi>N</mi></mrow></math>`,
        "mathml",
      );
      expect(formula.toMathml(), variant).toBe(roundTrip(variant));
    }
  });

  it("converts bold and double-struck rows like the oracle", () => {
    const bold = new Plurimath(
      `<math ${NS}><mrow mathvariant="bold"><mi>R</mi><mi>N</mi></mrow></math>`,
      "mathml",
    );
    expect(bold.toLatex()).toBe("\\mathbf{R N}");
    expect(bold.toAsciimath()).toBe("mathbf(R N)");

    const doubleStruck = new Plurimath(
      `<math ${NS}><mrow mathvariant="double-struck"><mi>R</mi><mi>N</mi></mrow></math>`,
      "mathml",
    );
    expect(doubleStruck.toLatex()).toBe("\\mathbb{R N}");
    expect(doubleStruck.toAsciimath()).toBe("mathbb(R N)");
  });

  it("nests mathcolor inside the mrow's mathvariant wrapper", () => {
    const formula = new Plurimath(
      `<math ${NS}><mrow mathvariant="script" mathcolor="red"><mi>R</mi><mi>N</mi></mrow></math>`,
      "mathml",
    );
    expect(formula.toMathml()).toBe(
      '<math xmlns="http://www.w3.org/1998/Math/MathML" display="block" displaystyle="true">\n' +
        '  <mrow mathvariant="script">\n' +
        '    <mrow mathcolor="red">\n' +
        "      <mrow>\n" +
        "        <mi>R</mi>\n" +
        "        <mi>N</mi>\n" +
        "      </mrow>\n" +
        "    </mrow>\n" +
        "  </mrow>\n" +
        "</math>\n",
    );
    expect(formula.toLatex()).toBe('\\mathcal{{\\color{"red"} R N}}');
    expect(formula.toAsciimath()).toBe('mathcal(color("red")(R N))');
  });
});
