/**
 * Oracle-backed OMML first-slice pins measured by
 * `.codex-context/tasks/omml-slice1/oracle_probe.rb` in the clean, detached
 * oracle at 00c52783. The canonical probe command and its exit code are
 * recorded in the task handoff. The XML constants below are the probe's exact
 * Ox serializations, including their final newlines.
 */

import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { MissingSymbolDataError, RenderError } from "../../../src/core/errors";
import type { MathNode, NodeParameter } from "../../../src/core/nodes";
import {
  AbsNode,
  BarNode,
  BaseNode,
  BinaryFunctionNode,
  CeilNode,
  ColorNode,
  DdotNode,
  DotNode,
  FencedNode,
  FloorNode,
  FontStyleNode,
  FormulaNode,
  FracNode,
  HatNode,
  IntNode,
  LinebreakNode,
  MpaddedNode,
  MrowNode,
  NaryNode,
  NormNode,
  NumberNode,
  ObraceNode,
  OintNode,
  OverleftrightarrowNode,
  OversetNode,
  ProdNode,
  SqrtNode,
  SumNode,
  SymbolNode,
  TableNode,
  TernaryFunctionNode,
  TextNode,
  TildeNode,
  UbraceNode,
  UlNode,
  UnaryFunctionNode,
  UndersetNode,
  VecNode,
} from "../../../src/core/nodes";
import { parseAsciimath } from "../../../src/formats/asciimath/index";
import { createRenderContext, ROOT_CONTEXT } from "../../../src/formats/omml/render";
import { serializeRendered } from "../../../src/formats/omml/render-shared";
import { toOmml, toOmmlWithoutMathTag } from "../../../src/formats/omml/renderer";

const xml = (...lines: readonly string[]): string => `${lines.join("\n")}\n`;
// plurimath 0.12.7: a text's own fragment is a run (`Text#to_omml_without_math_tag`
// is `insert_t_tag`), with `m:rPr/m:sty` for every lang but "omml".
const textRun = (body: string): string =>
  xml(
    "<m:r>",
    "  <m:rPr>",
    '    <m:sty m:val="p"/>',
    "  </m:rPr>",
    `  <m:t>${body}</m:t>`,
    "</m:r>",
  );

const symbol = (value = "x") => new SymbolNode({ value });
const nestedOverset = () =>
  new OversetNode({ options: {}, parameterOne: symbol("x"), parameterTwo: symbol("y") });

const nestedSlice2Containers = {
  sum: () =>
    new SumNode({
      options: {},
      parameterOne: symbol("a"),
      parameterTwo: symbol("b"),
      parameterThree: nestedOverset(),
    }),
  prod: () =>
    new ProdNode({
      options: {},
      parameterOne: symbol("a"),
      parameterTwo: symbol("b"),
      parameterThree: nestedOverset(),
    }),
  int: () =>
    new IntNode({
      options: {},
      parameterOne: symbol("a"),
      parameterTwo: symbol("b"),
      parameterThree: nestedOverset(),
    }),
  oint: () =>
    new OintNode({
      options: {},
      parameterOne: symbol("a"),
      parameterTwo: symbol("b"),
      parameterThree: nestedOverset(),
    }),
  overset: () =>
    new OversetNode({ options: {}, parameterOne: nestedOverset(), parameterTwo: symbol("z") }),
  underset: () =>
    new UndersetNode({ options: {}, parameterOne: nestedOverset(), parameterTwo: symbol("z") }),
  obrace: () => new ObraceNode({ attributes: {}, parameterOne: nestedOverset() }),
  ubrace: () => new UbraceNode({ attributes: {}, parameterOne: nestedOverset() }),
} as const;

const nestedSlice4Containers = {
  sqrt: () => new SqrtNode({ options: {}, parameterOne: nestedOverset() }),
  color: () =>
    new ColorNode({ options: {}, parameterOne: symbol("red"), parameterTwo: nestedOverset() }),
  fontStyle: () => new FontStyleNode({ name: "Bold", parameterOne: nestedOverset() }),
  mpadded: () => new MpaddedNode({ options: {}, parameterOne: nestedOverset() }),
  linebreak: () => new LinebreakNode({ attributes: {}, parameterOne: nestedOverset() }),
} as const;

interface Refusal {
  readonly kind: string;
  readonly message: string;
}

function expectRefusal(run: () => unknown, expected: Refusal): void {
  let thrown: unknown;
  try {
    run();
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toBeInstanceOf(RenderError);
  expect(thrown).toMatchObject({
    code: "RENDER_ERROR",
    format: "omml",
    kind: expected.kind,
    message: expected.message,
  });
}

const ROOT_OPEN =
  '<m:oMathPara xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" ' +
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' +
  'xmlns:mo="http://schemas.microsoft.com/office/mac/office/2008/main" ' +
  'xmlns:mv="urn:schemas-microsoft-com:mac:vml" ' +
  'xmlns:o="urn:schemas-microsoft-com:office:office" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:v="urn:schemas-microsoft-com:vml" ' +
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:w10="urn:schemas-microsoft-com:office:word" ' +
  'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" ' +
  'xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" ' +
  'xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing" ' +
  'xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" ' +
  'xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" ' +
  'xmlns:wpi="http://schemas.microsoft.com/office/word/2010/wordprocessingInk" ' +
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">';

const RUN_X = xml("<m:r>", "  <m:t>x</m:t>", "</m:r>");
const RUN_Y = xml("<m:r>", "  <m:t>y</m:t>", "</m:r>");
const PUBLIC_X = xml(
  ROOT_OPEN,
  "  <m:oMath>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:oMath>",
  "</m:oMathPara>",
);
const PUBLIC_EMPTY = xml(ROOT_OPEN, "  <m:oMath/>", "</m:oMathPara>");
const publicFragment = (fragment: string): string =>
  xml(
    ROOT_OPEN,
    "  <m:oMath>",
    ...fragment
      .trimEnd()
      .split("\n")
      .map((line) => `    ${line}`),
    "  </m:oMath>",
    "</m:oMathPara>",
  );

const publicText = (value: string): string =>
  xml(
    ROOT_OPEN,
    "  <m:oMath>",
    "    <m:r>",
    "      <m:rPr>",
    '        <m:sty m:val="p"/>',
    "      </m:rPr>",
    `      <m:t>${value}</m:t>`,
    "    </m:r>",
    "  </m:oMath>",
    "</m:oMathPara>",
  );

const UNARY_X = xml(
  "<m:func>",
  "  <m:funcPr>",
  "    <m:ctrlPr>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "        <w:i/>",
  "      </w:rPr>",
  "    </m:ctrlPr>",
  "  </m:funcPr>",
  "  <m:fName>",
  "    <m:r>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "      </w:rPr>",
  "      <m:t>unaryfunction</m:t>",
  "    </m:r>",
  "  </m:fName>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "</m:func>",
);

const BINARY_X = xml(
  "<m:r>",
  "  <m:r>",
  "    <m:t>x</m:t>",
  "  </m:r>",
  "  <m:r>",
  "    <m:t>x</m:t>",
  "  </m:r>",
  "</m:r>",
);

const BASE_X = xml(
  "<m:sSub>",
  "  <m:sSubPr>",
  "    <m:ctrlPr>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "        <w:i/>",
  "      </w:rPr>",
  "    </m:ctrlPr>",
  "  </m:sSubPr>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "  <m:sub>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:sub>",
  "</m:sSub>",
);

function contractSlot(tag: string, values: readonly string[]): readonly string[] {
  if (values.length === 0) return [`  <m:${tag}/>`];
  return [
    `  <m:${tag}>`,
    ...values.flatMap((value) => ["    <m:r>", `      <m:t>${value}</m:t>`, "    </m:r>"]),
    `  </m:${tag}>`,
  ];
}

function baseContractXml(base: readonly string[], sub: readonly string[]): string {
  return xml(
    "<m:sSub>",
    "  <m:sSubPr>",
    "    <m:ctrlPr>",
    "      <w:rPr>",
    '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
    "        <w:i/>",
    "      </w:rPr>",
    "    </m:ctrlPr>",
    "  </m:sSubPr>",
    ...contractSlot("e", base),
    ...contractSlot("sub", sub),
    "</m:sSub>",
  );
}

function lowLimitContractXml(base: readonly string[], limit: readonly string[]): string {
  return xml(
    "<m:limLow>",
    "  <m:limLowPr>",
    "    <m:ctrlPr>",
    "      <w:rPr>",
    '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
    "        <w:i/>",
    "      </w:rPr>",
    "    </m:ctrlPr>",
    "  </m:limLowPr>",
    ...contractSlot("e", base),
    ...contractSlot("lim", limit),
    "</m:limLow>",
  );
}

interface UndersetSlotCase {
  readonly displaystyle: boolean;
  readonly expectedOne: readonly string[];
  readonly expectedTwo: readonly string[];
  readonly name: string;
  readonly parameterOne: MathNode | readonly MathNode[] | null;
  readonly parameterTwo: MathNode | readonly MathNode[] | null;
}

const UNDERSET_SLOT_CASES: readonly UndersetSlotCase[] = ([true, false] as const).flatMap(
  (displaystyle) => [
    {
      displaystyle,
      expectedOne: ["&#8203;"],
      expectedTwo: ["&#8203;"],
      name: "nil / nil",
      parameterOne: null,
      parameterTwo: null,
    },
    {
      displaystyle,
      expectedOne: ["&#8203;"],
      expectedTwo: ["x"],
      name: "nil / node",
      parameterOne: null,
      parameterTwo: symbol(),
    },
    {
      displaystyle,
      expectedOne: ["x"],
      expectedTwo: ["&#8203;"],
      name: "node / nil",
      parameterOne: symbol(),
      parameterTwo: null,
    },
    {
      displaystyle,
      expectedOne: [],
      expectedTwo: ["x"],
      name: "empty array / node",
      parameterOne: [],
      parameterTwo: symbol(),
    },
    {
      displaystyle,
      expectedOne: ["x", "x"],
      expectedTwo: ["x"],
      name: "node array / node",
      parameterOne: [symbol(), symbol()],
      parameterTwo: symbol(),
    },
    {
      displaystyle,
      expectedOne: ["x"],
      expectedTwo: [],
      name: "node / empty array",
      parameterOne: symbol(),
      parameterTwo: [],
    },
    {
      displaystyle,
      expectedOne: ["x"],
      expectedTwo: ["x", "x"],
      name: "node / node array",
      parameterOne: symbol(),
      parameterTwo: [symbol(), symbol()],
    },
  ],
);

const POWER_X = xml(
  "<m:sSup>",
  "  <m:sSupPr>",
  "    <m:ctrlPr>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "        <w:i/>",
  "      </w:rPr>",
  "    </m:ctrlPr>",
  "  </m:sSupPr>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "  <m:sup>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:sup>",
  "</m:sSup>",
);

const POWER_BASE_X = xml(
  "<m:sSubSup>",
  "  <m:sSubSupPr>",
  "    <m:ctrlPr>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "        <w:i/>",
  "      </w:rPr>",
  "    </m:ctrlPr>",
  "  </m:sSubSupPr>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "  <m:sub>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:sub>",
  "  <m:sup>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:sup>",
  "</m:sSubSup>",
);

const FRAC_X = xml(
  "<m:f>",
  "  <m:fPr>",
  "    <m:ctrlPr>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "        <w:i/>",
  "      </w:rPr>",
  "    </m:ctrlPr>",
  "  </m:fPr>",
  "  <m:num>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:num>",
  "  <m:den>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:den>",
  "</m:f>",
);

const NARY_X = xml(
  "<m:nary>",
  "  <m:naryPr>",
  '    <m:chr m:val="x"/>',
  '    <m:limLoc m:val="subSup"/>',
  "    <m:ctrlPr>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "        <w:i/>",
  "      </w:rPr>",
  "    </m:ctrlPr>",
  "  </m:naryPr>",
  "  <m:sub>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:sub>",
  "  <m:sup>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:sup>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "</m:nary>",
);

const specializedNary = (operator: string, limitLocation: "subSup" | "undOvr"): string =>
  xml(
    "<m:nary>",
    "  <m:naryPr>",
    `    <m:chr m:val="${operator}"/>`,
    `    <m:limLoc m:val="${limitLocation}"/>`,
    '    <m:subHide m:val="off"/>',
    '    <m:supHide m:val="off"/>',
    "  </m:naryPr>",
    "  <m:sub>",
    "    <m:r>",
    "      <m:t>x</m:t>",
    "    </m:r>",
    "  </m:sub>",
    "  <m:sup>",
    "    <m:r>",
    "      <m:t>x</m:t>",
    "    </m:r>",
    "  </m:sup>",
    "  <m:e>",
    "    <m:r>",
    "      <m:t>x</m:t>",
    "    </m:r>",
    "  </m:e>",
    "</m:nary>",
  );

const limitXml = (position: "Low" | "Upp", limit: string, base = "x"): string =>
  xml(
    `<m:lim${position}>`,
    `  <m:lim${position}Pr>`,
    "    <m:ctrlPr>",
    "      <w:rPr>",
    '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
    "        <w:i/>",
    "      </w:rPr>",
    "    </m:ctrlPr>",
    `  </m:lim${position}Pr>`,
    "  <m:e>",
    "    <m:r>",
    `      <m:t>${base}</m:t>`,
    "    </m:r>",
    "  </m:e>",
    "  <m:lim>",
    "    <m:r>",
    `      <m:t>${limit}</m:t>`,
    "    </m:r>",
    "  </m:lim>",
    `</m:lim${position}>`,
  );

const UNDERSET_ACCENT = xml(
  "<m:groupChr>",
  "  <m:groupChrPr>",
  '    <m:chr m:val="_"/>',
  '    <m:pos m:val="bot"/>',
  "  </m:groupChrPr>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "</m:groupChr>",
);

const OBRACE_ACCENT = xml(
  "<m:acc>",
  "  <m:accPr>",
  '    <m:chr m:val="⏞"/>',
  "  </m:accPr>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "</m:acc>",
);

const indentFragment = (fragment: string, spaces: number): readonly string[] =>
  fragment
    .trimEnd()
    .split("\n")
    .map((line) => `${" ".repeat(spaces)}${line}`);

const literalLimitXml = (position: "Low" | "Upp", limit: string, base: string): string =>
  xml(
    `<m:lim${position}>`,
    `  <m:lim${position}Pr>`,
    "    <m:ctrlPr>",
    "      <w:rPr>",
    '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
    "        <w:i/>",
    "      </w:rPr>",
    "    </m:ctrlPr>",
    `  </m:lim${position}Pr>`,
    "  <m:e>",
    ...indentFragment(base, 4),
    "  </m:e>",
    "  <m:lim>",
    "    <m:r>",
    `      <m:t>${limit}</m:t>`,
    "    </m:r>",
    "  </m:lim>",
    `</m:lim${position}>`,
  );

const styledRun = (value: string): string =>
  xml(
    "<m:r>",
    "  <m:rPr>",
    '    <m:sty m:val="p"/>',
    "  </m:rPr>",
    `  <m:t>${value}</m:t>`,
    "</m:r>",
  );

const fencedXml = (
  open: string | null,
  close: string | null,
  body: string | null = RUN_X,
): string =>
  xml(
    "<m:d>",
    "  <m:dPr>",
    ...(open === null ? [] : [`    <m:begChr m:val="${open}"/>`]),
    '    <m:sepChr m:val=""/>',
    ...(close === null ? [] : [`    <m:endChr m:val="${close}"/>`]),
    "  </m:dPr>",
    ...(body === null ? ["  <m:e/>"] : ["  <m:e>", ...indentFragment(body, 4), "  </m:e>"]),
    "</m:d>",
  );

const absoluteXml = (includeOpen: boolean, includeClose: boolean, body = RUN_X): string =>
  xml(
    "<m:d>",
    "  <m:dPr>",
    ...(includeOpen ? ['    <m:begChr m:val="|"/>'] : []),
    '    <m:sepChr m:val=""/>',
    ...(includeClose ? ['    <m:endChr m:val="|"/>'] : []),
    "    <m:grow/>",
    // ECMA-376 CT_DPr: begChr?, sepChr?, endChr?, grow?, shp?, ctrlPr?.
    "    <m:ctrlPr>",
    "      <w:rPr>",
    '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
    "      </w:rPr>",
    "    </m:ctrlPr>",
    "  </m:dPr>",
    "  <m:e>",
    ...indentFragment(body, 4),
    "  </m:e>",
    "</m:d>",
  );

const barXml = (): string =>
  xml(
    "<m:bar>",
    "  <m:barPr>",
    '    <m:pos m:val="top"/>',
    "    <m:ctrlPr>",
    "      <w:rPr>",
    '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
    "        <w:i/>",
    "      </w:rPr>",
    "    </m:ctrlPr>",
    "  </m:barPr>",
    "  <m:e>",
    ...indentFragment(RUN_X, 4),
    "  </m:e>",
    "</m:bar>",
  );

const accentXml = (character: string): string =>
  xml(
    "<m:acc>",
    "  <m:accPr>",
    `    <m:chr m:val="${character}"/>`,
    "  </m:accPr>",
    "  <m:e>",
    ...indentFragment(RUN_X, 4),
    "  </m:e>",
    "</m:acc>",
  );

const scriptXml = (position: "Sub" | "Sup", value: string): string => {
  const slot = position === "Sup" ? "sup" : "sub";
  return xml(
    `<m:s${position}>`,
    `  <m:s${position}Pr>`,
    "    <m:ctrlPr>",
    "      <w:rPr>",
    '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
    "        <w:i/>",
    "      </w:rPr>",
    "    </m:ctrlPr>",
    `  </m:s${position}Pr>`,
    "  <m:e>",
    ...indentFragment(RUN_X, 4),
    "  </m:e>",
    `  <m:${slot}>`,
    "    <m:r>",
    `      <m:t>${value}</m:t>`,
    "    </m:r>",
    `  </m:${slot}>`,
    `</m:s${position}>`,
  );
};

function expectAtBothDisplayStyles(
  node: MathNode,
  displayed: string,
  inline: string = displayed,
): void {
  for (const [displaystyle, expected] of [
    [true, displayed],
    [false, inline],
  ] as const) {
    const context = createRenderContext(displaystyle);
    expect(serializeRendered(context.render(node))).toBe(expected);
    expect(serializeRendered(context.insert(node))).toBe(expected);
  }
}

function expectDirectAndInsertion(node: MathNode, expected: string): void {
  expect(toOmmlWithoutMathTag(node)).toBe(expected);
  expect(serializeRendered(ROOT_CONTEXT.insert(node))).toBe(expected);
}

/** A fully populated fixed n-ary carrying an arbitrary `hide_function_name` value. */
function naryWithHideFlag(
  kind: "int" | "oint" | "prod" | "sum",
  hideFunctionName: unknown,
): MathNode {
  const init = {
    hideFunctionName: hideFunctionName as boolean | undefined,
    options: {},
    parameterOne: symbol(),
    parameterThree: symbol(),
    parameterTwo: symbol(),
  };
  if (kind === "int") return new IntNode(init);
  if (kind === "oint") return new OintNode(init);
  if (kind === "prod") return new ProdNode(init);
  return new SumNode(init);
}

const TD_X = xml("<m:e>", "  <m:r>", "    <m:t>x</m:t>", "  </m:r>", "</m:e>");
const TR_X = xml(
  "<m:mr>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "</m:mr>",
);

const TABLE_X = xml(
  "<m:d>",
  "  <m:dPr>",
  '    <m:begChr m:val="["/>',
  '    <m:endChr m:val="]"/>',
  '    <m:sepChr m:val=""/>',
  "    <m:grow/>",
  "  </m:dPr>",
  "  <m:e>",
  "    <m:m>",
  "      <m:mPr>",
  "        <m:mcs>",
  "          <m:mc>",
  "            <m:mcPr>",
  '              <m:count m:val="2"/>',
  '              <m:mcJc m:val="center"/>',
  "            </m:mcPr>",
  "          </m:mc>",
  "        </m:mcs>",
  "        <m:ctrlPr>",
  "          <w:rPr>",
  '            <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "            <w:i/>",
  "          </w:rPr>",
  "        </m:ctrlPr>",
  "      </m:mPr>",
  "      <m:mr>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>x</m:t>",
  "          </m:r>",
  "        </m:e>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>x</m:t>",
  "          </m:r>",
  "        </m:e>",
  "      </m:mr>",
  "      <m:mr>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>x</m:t>",
  "          </m:r>",
  "        </m:e>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>x</m:t>",
  "          </m:r>",
  "        </m:e>",
  "      </m:mr>",
  "    </m:m>",
  "  </m:e>",
  "</m:d>",
);

function td(): BinaryFunctionNode {
  return new BinaryFunctionNode({ name: "Td", parameterOne: [symbol()] });
}

function tr(): UnaryFunctionNode {
  return new UnaryFunctionNode({ name: "Tr", parameterOne: [td(), td()] });
}

function table(): TableNode {
  return new TableNode({
    closeParen: symbol("]"),
    openParen: symbol("["),
    options: {},
    value: [tr(), tr()],
  });
}

function structuralContractXml(
  root: string,
  slots: readonly (readonly [tag: string, values: readonly string[]])[],
): string {
  return xml(
    `<m:${root}>`,
    `  <m:${root}Pr>`,
    "    <m:ctrlPr>",
    "      <w:rPr>",
    '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
    "        <w:i/>",
    "      </w:rPr>",
    "    </m:ctrlPr>",
    `  </m:${root}Pr>`,
    ...slots.flatMap(([tag, values]) => contractSlot(tag, values)),
    `</m:${root}>`,
  );
}

function naryContractXml(
  slots: readonly (readonly string[])[],
  values: readonly NodeParameter[],
  operator = "x",
): string {
  return xml(
    "<m:nary>",
    "  <m:naryPr>",
    `    <m:chr m:val="${operator}"/>`,
    '    <m:limLoc m:val="subSup"/>',
    ...(values[0] === null ? ['    <m:subHide m:val="on"/>'] : []),
    ...(values[1] === null ? ['    <m:supHide m:val="on"/>'] : []),
    "    <m:ctrlPr>",
    "      <w:rPr>",
    '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
    "        <w:i/>",
    "      </w:rPr>",
    "    </m:ctrlPr>",
    "  </m:naryPr>",
    ...contractSlot("sub", slots[0] ?? []),
    ...contractSlot("sup", slots[1] ?? []),
    ...contractSlot("e", slots[2] ?? []),
    "</m:nary>",
  );
}

interface ParameterShapeFixture {
  readonly expected: readonly string[];
  readonly name: string;
  readonly value: NodeParameter;
}

const PARAMETER_SHAPES: readonly ParameterShapeFixture[] = [
  { expected: ["&#8203;"], name: "nil", value: null },
  { expected: [], name: "empty array", value: [] },
  { expected: ["a", "b"], name: "node array", value: [symbol("a"), symbol("b")] },
];

interface ParameterCallerFixture {
  readonly build: (values: readonly NodeParameter[]) => MathNode;
  readonly expected: (
    slots: readonly (readonly string[])[],
    values: readonly NodeParameter[],
  ) => string;
  readonly kind: string;
  readonly slots: readonly string[];
}

const PARAMETER_CALLERS: readonly ParameterCallerFixture[] = [
  {
    build: ([parameterOne, parameterTwo]) => new BaseNode({ parameterOne, parameterTwo }),
    expected: (slots) =>
      structuralContractXml("sSub", [
        ["e", slots[0] ?? []],
        ["sub", slots[1] ?? []],
      ]),
    kind: "base",
    slots: ["parameterOne", "parameterTwo"],
  },
  {
    build: ([parameterOne, parameterTwo]) => new FracNode({ parameterOne, parameterTwo }),
    expected: (slots) =>
      structuralContractXml("f", [
        ["num", slots[0] ?? []],
        ["den", slots[1] ?? []],
      ]),
    kind: "frac",
    slots: ["parameterOne", "parameterTwo"],
  },
  {
    build: ([parameterOne, parameterTwo]) =>
      new BinaryFunctionNode({ name: "Power", parameterOne, parameterTwo }),
    expected: (slots) =>
      structuralContractXml("sSup", [
        ["e", slots[0] ?? []],
        ["sup", slots[1] ?? []],
      ]),
    kind: "power",
    slots: ["parameterOne", "parameterTwo"],
  },
  {
    build: ([parameterOne, parameterTwo, parameterThree]) =>
      new TernaryFunctionNode({
        name: "PowerBase",
        parameterOne,
        parameterTwo,
        parameterThree,
      }),
    expected: (slots) =>
      structuralContractXml("sSubSup", [
        ["e", slots[0] ?? []],
        ["sub", slots[1] ?? []],
        ["sup", slots[2] ?? []],
      ]),
    kind: "powerBase",
    slots: ["parameterOne", "parameterTwo", "parameterThree"],
  },
  {
    build: ([parameterTwo, parameterThree, parameterFour]) =>
      new NaryNode({
        options: {},
        parameterOne: symbol(),
        parameterTwo,
        parameterThree,
        parameterFour,
      }),
    expected: naryContractXml,
    kind: "nary",
    slots: ["parameterTwo", "parameterThree", "parameterFour"],
  },
];

describe("OMML first vertical slice", () => {
  it("pins the public Formula wrapper and Mrow inheritance", () => {
    expect(toOmml(new FormulaNode({ value: [symbol()] }))).toBe(PUBLIC_X);
    expect(toOmml(new MrowNode({ value: [symbol()] }))).toBe(PUBLIC_X);
  });

  it("pins Formula, Mrow, Symbol, Number, and Text fragments", () => {
    expect(toOmmlWithoutMathTag(new FormulaNode({ value: [symbol()] }))).toBe(RUN_X);
    expect(toOmmlWithoutMathTag(new MrowNode({ value: [symbol()] }))).toBe(RUN_X);
    expect(toOmmlWithoutMathTag(symbol())).toBe("x");
    expect(toOmmlWithoutMathTag(new NumberNode({ value: "1" }))).toBe(xml("<m:t>1</m:t>"));
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: "x" }))).toBe(textRun("x"));
  });

  it("pins Text's distinct insert_t_tag run properties", () => {
    expect(toOmml(new FormulaNode({ value: [new TextNode({ parameterOne: "x" })] }))).toBe(
      xml(
        ROOT_OPEN,
        "  <m:oMath>",
        "    <m:r>",
        "      <m:rPr>",
        '        <m:sty m:val="p"/>',
        "      </m:rPr>",
        "      <m:t>x</m:t>",
        "    </m:r>",
        "  </m:oMath>",
        "</m:oMathPara>",
      ),
    );
  });

  it("normalizes ordinary Text independently of unicode[:name] lookup", () => {
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: "a b" }))).toBe(textRun("a&#xa0;b"));
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: "π" }))).toBe(textRun("&#x3c0;"));
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: "&pi;" }))).toBe(textRun("&#x3c0;"));
    expect(toOmml(new FormulaNode({ value: [new TextNode({ parameterOne: "a b" })] }))).toBe(
      xml(
        ROOT_OPEN,
        "  <m:oMath>",
        "    <m:r>",
        "      <m:rPr>",
        '        <m:sty m:val="p"/>',
        "      </m:rPr>",
        "      <m:t>a&#xa0;b</m:t>",
        "    </m:r>",
        "  </m:oMath>",
        "</m:oMathPara>",
      ),
    );
  });

  it.each([
    ["tab", "\t", "&#x9;"],
    ["line feed", "\n", "&#xa;"],
    ["carriage return", "\r", "&#xd;"],
    ["vertical tab", "\v", "&#xb;"],
    ["form feed", "\f", "&#xc;"],
    ["NUL", "\0", "&#x0;"],
  ])("hex-escapes Text %s on Formula insertion", (_name, control, encoded) => {
    const node = new TextNode({ parameterOne: `a${control}b` });
    expect(toOmml(new FormulaNode({ value: [node] }))).toBe(publicText(`a${encoded}b`));
  });

  it('suppresses only the exact Symbol spelling "&#x2062;"', () => {
    const encoded = new SymbolNode({ value: "&#x2062;" });
    expect(toOmmlWithoutMathTag(encoded)).toBe("");
    expect(toOmml(new FormulaNode({ value: [encoded] }))).toBe(PUBLIC_EMPTY);

    const character = new SymbolNode({ value: "⁢" });
    expect(toOmmlWithoutMathTag(character)).toBe("⁢");
    expect(toOmml(new FormulaNode({ value: [character] }))).toBe(
      xml(
        ROOT_OPEN,
        "  <m:oMath>",
        "    <m:r>",
        "      <m:t>⁢</m:t>",
        "    </m:r>",
        "  </m:oMath>",
        "</m:oMathPara>",
      ),
    );
  });

  it.each(["thickmathspace", "0.2778em"])(
    "renders an explicit %s invisible multiplication space in both OMML paths",
    (rspace) => {
      const spaced = new SymbolNode({ value: "&#x2062;", options: { rspace } });
      expect(toOmmlWithoutMathTag(spaced)).toBe("&#x2004;");
      expect(toOmml(new FormulaNode({ value: [spaced] }))).toBe(
        xml(
          ROOT_OPEN,
          "  <m:oMath>",
          "    <m:r>",
          "      <m:t>&#x2004;</m:t>",
          "    </m:r>",
          "  </m:oMath>",
          "</m:oMathPara>",
        ),
      );
    },
  );

  it("pins the unary and binary carrier defaults", () => {
    expect(
      toOmmlWithoutMathTag(
        new UnaryFunctionNode({ name: "UnaryFunction", parameterOne: symbol() }),
      ),
    ).toBe(UNARY_X);
    expect(
      toOmmlWithoutMathTag(
        new BinaryFunctionNode({
          name: "BinaryFunction",
          parameterOne: symbol(),
          parameterTwo: symbol(),
        }),
      ),
    ).toBe(BINARY_X);
  });

  it("pins Base, Power, and PowerBase as three distinct script trees", () => {
    expect(
      toOmmlWithoutMathTag(new BaseNode({ parameterOne: symbol(), parameterTwo: symbol() })),
    ).toBe(BASE_X);
    expect(
      toOmmlWithoutMathTag(
        new BinaryFunctionNode({
          name: "Power",
          parameterOne: symbol(),
          parameterTwo: symbol(),
        }),
      ),
    ).toBe(POWER_X);
    expect(
      toOmmlWithoutMathTag(
        new TernaryFunctionNode({
          name: "PowerBase",
          parameterOne: symbol(),
          parameterTwo: symbol(),
          parameterThree: symbol(),
        }),
      ),
    ).toBe(POWER_BASE_X);
  });

  it("pins Frac and Nary structure", () => {
    expect(
      toOmmlWithoutMathTag(new FracNode({ parameterOne: symbol(), parameterTwo: symbol() })),
    ).toBe(FRAC_X);
    expect(
      toOmmlWithoutMathTag(
        new NaryNode({
          options: {},
          parameterOne: symbol(),
          parameterTwo: symbol(),
          parameterThree: symbol(),
          parameterFour: symbol(),
        }),
      ),
    ).toBe(NARY_X);
  });

  it("refuses a Nary whose operator is an empty Formula, as the gem raises NoMethodError", () => {
    // Formula#nary_attr_value (formula.rb:294-296) calls value.first on an
    // empty array; measured: "undefined method 'nary_attr_value' for nil".
    const render = () =>
      toOmmlWithoutMathTag(
        new NaryNode({
          options: {},
          parameterOne: new FormulaNode({ value: [] }),
          parameterFour: symbol(),
        }),
      );
    expect(render).toThrow(RenderError);
    expect(render).toThrow(
      "nary.parameterOne: an empty Formula has no operator — the gem raises NoMethodError here",
    );
  });

  it("pins the measured Td, Tr, and two-column Table tree", () => {
    expect(toOmmlWithoutMathTag(td())).toBe(TD_X);
    expect(toOmmlWithoutMathTag(tr())).toBe(TR_X);
    expect(toOmmlWithoutMathTag(table())).toBe(TABLE_X);
  });

  it("reproduces the bare TernaryFunction refusal", () => {
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new TernaryFunctionNode({
            name: "TernaryFunction",
            parameterOne: symbol(),
            parameterTwo: symbol(),
            parameterThree: symbol(),
          }),
        ),
      {
        kind: "ternaryFunction",
        message:
          "TernaryFunction has no to_omml_without_math_tag in the pinned gem and refuses instead of emitting markup",
      },
    );
  });
});

describe("OMML parameter-slot parity", () => {
  for (const caller of PARAMETER_CALLERS) {
    for (const [slotIndex, slot] of caller.slots.entries()) {
      for (const shape of PARAMETER_SHAPES) {
        it(`${caller.kind}.${slot} renders ${shape.name}`, () => {
          const values: NodeParameter[] = caller.slots.map(() => symbol());
          const expectedSlots: string[][] = caller.slots.map(() => ["x"]);
          values[slotIndex] = shape.value;
          expectedSlots[slotIndex] = [...shape.expected];

          if (caller.kind === "powerBase" && slotIndex === 0 && Array.isArray(shape.value)) {
            expectRefusal(() => toOmmlWithoutMathTag(caller.build(values)), {
              kind: "ternaryFunction",
              message:
                "powerBase.parameterOne: cannot inspect a list for omml_tag_name — the gem raises NoMethodError here",
            });
            return;
          }

          expect(toOmmlWithoutMathTag(caller.build(values))).toBe(
            caller.expected(expectedSlots, values),
          );
        });
      }
    }
  }

  it("renders an all-nil Nary with hidden limits and placeholder slots", () => {
    const values: readonly NodeParameter[] = [null, null, null];
    expect(
      toOmmlWithoutMathTag(
        new NaryNode({
          options: {},
          parameterOne: null,
          parameterTwo: null,
          parameterThree: null,
          parameterFour: null,
        }),
      ),
    ).toBe(naryContractXml([["&#8203;"], ["&#8203;"], ["&#8203;"]], values, ""));
  });

  it("retains the Base bare-string refusal", () => {
    expectRefusal(
      () => toOmmlWithoutMathTag(new BaseNode({ parameterOne: "bare", parameterTwo: symbol() })),
      {
        kind: "base",
        message:
          'base.parameterOne: cannot insert the bare string "bare" — the gem raises NoMethodError here',
      },
    );
  });
});

describe("OMML scripts and limits slice", () => {
  it.each(UNDERSET_SLOT_CASES)(
    "pins underset $name at Formula displaystyle=$displaystyle",
    ({ displaystyle, expectedOne, expectedTwo, parameterOne, parameterTwo }) => {
      const node = new UndersetNode({ options: {}, parameterOne, parameterTwo });
      const expected = displaystyle
        ? lowLimitContractXml(expectedTwo, expectedOne)
        : baseContractXml(expectedTwo, expectedOne);
      expect(toOmml(new FormulaNode({ displaystyle, value: [node] }))).toBe(
        publicFragment(expected),
      );
    },
  );

  it.each([true, false])(
    "ignores nested Base options at Formula displaystyle=%s",
    (displaystyle) => {
      const render = (options: Readonly<Record<string, unknown>>) =>
        toOmml(
          new FormulaNode({
            displaystyle,
            value: [
              new UndersetNode({
                options: {},
                parameterOne: new BaseNode({
                  options,
                  parameterOne: symbol(),
                  parameterTwo: symbol(),
                }),
                parameterTwo: symbol(),
              }),
            ],
          }),
        );
      expect(render({ ignored: true })).toBe(render({}));
    },
  );

  it.each([true, false])(
    "retains the nested Base bare-string refusal at Formula displaystyle=%s",
    (displaystyle) => {
      expectRefusal(
        () =>
          toOmml(
            new FormulaNode({
              displaystyle,
              value: [
                new UndersetNode({
                  options: {},
                  parameterOne: new BaseNode({
                    options: {},
                    parameterOne: "bare",
                    parameterTwo: symbol(),
                  }),
                  parameterTwo: symbol(),
                }),
              ],
            }),
          ),
        {
          kind: "base",
          message:
            'base.parameterOne: cannot insert the bare string "bare" — the gem raises NoMethodError here',
        },
      );
    },
  );

  it.each([
    ["sum", true, 1, 0],
    ["sum", false, 0, 1],
    ["prod", true, 1, 0],
    ["prod", false, 0, 1],
    ["int", true, 1, 0],
    ["int", false, 0, 1],
    ["oint", true, 1, 0],
    ["oint", false, 0, 1],
    ["overset", true, 2, 0],
    ["overset", false, 0, 2],
    ["underset", true, 1, 0],
    ["underset", false, 0, 1],
    ["obrace", true, 2, 0],
    ["obrace", false, 2, 0],
    ["ubrace", true, 1, 0],
    ["ubrace", false, 1, 0],
  ] as const)(
    "pins %s's nested display context at Formula displaystyle=%s",
    (kind, displaystyle, limUpp, sSup) => {
      const rendered = toOmml(
        new FormulaNode({ displaystyle, value: [nestedSlice2Containers[kind]()] }),
      );
      expect({
        limUpp: rendered.match(/<m:limUpp>/g)?.length ?? 0,
        sSup: rendered.match(/<m:sSup>/g)?.length ?? 0,
      }).toEqual({ limUpp, sSup });
    },
  );

  it.each([
    [
      "overset",
      true,
      new OversetNode({ options: {}, parameterOne: symbol(), parameterTwo: symbol() }),
      limitXml("Upp", "x"),
    ],
    [
      "overset",
      false,
      new OversetNode({ options: {}, parameterOne: symbol(), parameterTwo: symbol() }),
      POWER_X,
    ],
    [
      "underset",
      true,
      new UndersetNode({ options: {}, parameterOne: symbol(), parameterTwo: symbol() }),
      limitXml("Low", "x"),
    ],
    [
      "underset",
      false,
      new UndersetNode({ options: {}, parameterOne: symbol(), parameterTwo: symbol() }),
      BASE_X,
    ],
  ])("pins %s at Formula displaystyle=%s", (_kind, displaystyle, node, expected) => {
    expect(toOmml(new FormulaNode({ displaystyle, value: [node] }))).toBe(
      publicFragment(expected as string),
    );
  });

  it.each([
    [
      "sum",
      new SumNode({
        options: {},
        parameterOne: symbol(),
        parameterTwo: symbol(),
        parameterThree: symbol(),
      }),
      specializedNary("∑", "undOvr"),
    ],
    [
      "prod",
      new ProdNode({
        options: {},
        parameterOne: symbol(),
        parameterTwo: symbol(),
        parameterThree: symbol(),
      }),
      specializedNary("∏", "undOvr"),
    ],
    [
      "int",
      new IntNode({
        options: {},
        parameterOne: symbol(),
        parameterTwo: symbol(),
        parameterThree: symbol(),
      }),
      specializedNary("∫", "subSup"),
    ],
    [
      "oint",
      new OintNode({
        options: {},
        parameterOne: symbol(),
        parameterTwo: symbol(),
        parameterThree: symbol(),
      }),
      specializedNary("∮", "subSup"),
    ],
  ])("pins %s direct and insertion n-ary bytes", (_kind, node, expected) => {
    expectDirectAndInsertion(node, expected);
  });

  it.each([
    [
      "overset",
      new OversetNode({ options: {}, parameterOne: symbol(), parameterTwo: symbol() }),
      limitXml("Upp", "x"),
    ],
    [
      "underset",
      new UndersetNode({ options: {}, parameterOne: symbol(), parameterTwo: symbol() }),
      limitXml("Low", "x"),
    ],
    ["obrace", new ObraceNode({ attributes: {}, parameterOne: symbol() }), limitXml("Upp", "⏞")],
    ["ubrace", new UbraceNode({ attributes: {}, parameterOne: symbol() }), limitXml("Low", "⏟")],
  ])("pins %s direct and insertion limit bytes", (_kind, node, expected) => {
    expectDirectAndInsertion(node, expected);
  });

  it.each([
    ["sum", new SumNode({ options: {} }), xml("<m:r>", "  <m:t>&#x2211;</m:t>", "</m:r>")],
    ["prod", new ProdNode({ options: {} }), xml("<m:r>", "  <m:t>&#x220f;</m:t>", "</m:r>")],
    ["int", new IntNode({ options: {} }), xml("<m:r>", "  <m:t>&#x222b;</m:t>", "</m:r>")],
    ["oint", new OintNode({ options: {} }), xml("<m:r>", "  <m:t>&#x222e;</m:t>", "</m:r>")],
    ["overset", new OversetNode({ options: {} }), limitXml("Upp", "&#8203;", "&#8203;")],
    ["underset", new UndersetNode({ options: {} }), limitXml("Low", "&#8203;", "&#8203;")],
    ["obrace", new ObraceNode({ attributes: {} }), xml("<m:r>", "  <m:t>⏞</m:t>", "</m:r>")],
    ["ubrace", new UbraceNode({ attributes: {} }), xml("<m:r>", "  <m:t>⏟</m:t>", "</m:r>")],
  ])("pins %s's deterministic empty direct and insertion bytes", (_kind, node, expected) => {
    expectDirectAndInsertion(node, expected);
  });

  it.each([
    [
      "sum",
      new SumNode({
        hideFunctionName: true,
        options: {},
        parameterOne: symbol(),
        parameterTwo: symbol(),
        parameterThree: symbol(),
      }),
      "undOvr",
    ],
    [
      "prod",
      new ProdNode({
        hideFunctionName: true,
        options: {},
        parameterOne: symbol(),
        parameterTwo: symbol(),
        parameterThree: symbol(),
      }),
      "undOvr",
    ],
    [
      "int",
      new IntNode({
        hideFunctionName: true,
        options: {},
        parameterOne: symbol(),
        parameterTwo: symbol(),
        parameterThree: symbol(),
      }),
      "subSup",
    ],
    [
      "oint",
      new OintNode({
        hideFunctionName: true,
        options: {},
        parameterOne: symbol(),
        parameterTwo: symbol(),
        parameterThree: symbol(),
      }),
      "subSup",
    ],
  ])("pins %s's measured hidden operator", (_kind, node, limitLocation) => {
    expectDirectAndInsertion(node, specializedNary("", limitLocation as "subSup" | "undOvr"));
  });

  it.each([
    [
      "overset",
      true,
      false,
      new OversetNode({
        options: { accentunder: false },
        parameterOne: symbol(),
        parameterTwo: symbol(),
      }),
      limitXml("Upp", "x"),
    ],
    [
      "overset",
      true,
      true,
      new OversetNode({
        options: { accentunder: true },
        parameterOne: symbol(),
        parameterTwo: symbol(),
      }),
      limitXml("Upp", "x"),
    ],
    [
      "overset",
      false,
      false,
      new OversetNode({
        options: { accentunder: false },
        parameterOne: symbol(),
        parameterTwo: symbol(),
      }),
      POWER_X,
    ],
    [
      "overset",
      false,
      true,
      new OversetNode({
        options: { accentunder: true },
        parameterOne: symbol(),
        parameterTwo: symbol(),
      }),
      POWER_X,
    ],
    [
      "underset",
      true,
      false,
      new UndersetNode({
        options: { accentunder: false },
        parameterOne: symbol(),
        parameterTwo: symbol(),
      }),
      limitXml("Low", "x"),
    ],
    [
      "underset",
      true,
      true,
      new UndersetNode({
        options: { accentunder: true },
        parameterOne: symbol(),
        parameterTwo: symbol(),
      }),
      UNDERSET_ACCENT,
    ],
    [
      "underset",
      false,
      false,
      new UndersetNode({
        options: { accentunder: false },
        parameterOne: symbol(),
        parameterTwo: symbol(),
      }),
      BASE_X,
    ],
    [
      "underset",
      false,
      true,
      new UndersetNode({
        options: { accentunder: true },
        parameterOne: symbol(),
        parameterTwo: symbol(),
      }),
      BASE_X,
    ],
    [
      "obrace",
      true,
      false,
      new ObraceNode({ attributes: { accent: false }, parameterOne: symbol() }),
      limitXml("Upp", "⏞"),
    ],
    [
      "obrace",
      true,
      true,
      new ObraceNode({ attributes: { accent: true }, parameterOne: symbol() }),
      OBRACE_ACCENT,
    ],
    [
      "obrace",
      false,
      false,
      new ObraceNode({ attributes: { accent: false }, parameterOne: symbol() }),
      limitXml("Upp", "⏞"),
    ],
    [
      "obrace",
      false,
      true,
      new ObraceNode({ attributes: { accent: true }, parameterOne: symbol() }),
      OBRACE_ACCENT,
    ],
    [
      "ubrace",
      true,
      false,
      new UbraceNode({ attributes: { accent: false }, parameterOne: symbol() }),
      limitXml("Low", "⏟"),
    ],
    [
      "ubrace",
      true,
      true,
      new UbraceNode({ attributes: { accent: true }, parameterOne: symbol() }),
      limitXml("Low", "⏟"),
    ],
    [
      "ubrace",
      false,
      false,
      new UbraceNode({ attributes: { accent: false }, parameterOne: symbol() }),
      limitXml("Low", "⏟"),
    ],
    [
      "ubrace",
      false,
      true,
      new UbraceNode({ attributes: { accent: true }, parameterOne: symbol() }),
      limitXml("Low", "⏟"),
    ],
  ] as const)(
    "pins %s at Formula displaystyle=%s with accent=%s",
    (_kind, displaystyle, _accent, node, expected) => {
      expect(toOmml(new FormulaNode({ displaystyle, value: [node] }))).toBe(
        publicFragment(expected),
      );
    },
  );
});

/**
 * Ruby's falsy set is `nil`/`false` alone: `0` and `""` are truthy there and
 * falsy in JavaScript. Every case below is the pinned oracle's byte output for
 * a slot or flag holding one of those four values, measured at 00c52783 by
 * `falsy_probe.rb` (recorded in the task handoff).
 */
describe("OMML Ruby-falsy parity", () => {
  // `narypr(hide_function_name ? "" : "∑")` — Ruby-truthy, so `0` and `""`
  // suppress the operator in the gem exactly as `true` does.
  it.each([
    ["sum", "undOvr"],
    ["prod", "undOvr"],
    ["int", "subSup"],
    ["oint", "subSup"],
  ] as const)(
    "suppresses %s's operator for every Ruby-truthy hideFunctionName",
    (kind, limitLoc) => {
      for (const flag of [true, 0, ""]) {
        expectDirectAndInsertion(
          naryWithHideFlag(kind, flag),
          specializedNary("", limitLoc as "subSup" | "undOvr"),
        );
      }
    },
  );

  it.each([
    ["sum", "undOvr"],
    ["prod", "undOvr"],
    ["int", "subSup"],
    ["oint", "subSup"],
  ] as const)("keeps %s's operator for every Ruby-falsy hideFunctionName", (kind, limitLoc) => {
    const operator = { int: "∫", oint: "∮", prod: "∏", sum: "∑" }[kind];
    for (const flag of [undefined, null, false]) {
      expectDirectAndInsertion(
        naryWithHideFlag(kind, flag),
        specializedNary(operator, limitLoc as "subSup" | "undOvr"),
      );
    }
  });

  // `return r_element("⏞", rpr_tag: false) unless parameter_one` — Ruby-falsy,
  // so `false` takes the bare-brace path that `nil` takes.
  it.each([
    ["obrace", "⏞"],
    ["ubrace", "⏟"],
  ] as const)("renders a bare %s brace for a false parameterOne", (kind, brace) => {
    const node =
      kind === "obrace"
        ? new ObraceNode({ attributes: {}, parameterOne: false as unknown as NodeParameter })
        : new UbraceNode({ attributes: {}, parameterOne: false as unknown as NodeParameter });
    expectDirectAndInsertion(node, xml("<m:r>", `  <m:t>${brace}</m:t>`, "</m:r>"));
  });

  // `Symbol#t_tag` is `return t_element unless output`, so a valueless Symbol
  // writes a SELF-CLOSED `m:t`, where a nil Number or Text writes an empty
  // one (`t_element << nil`). Measured on the pinned oracle `00c52783`:
  // `FontStyle::Bold.new(<child>, "bold").to_omml_without_math_tag` for each.
  it.each([
    ["Symbol", () => new SymbolNode({ value: null }), "<m:t/>"],
    ["Number", () => new NumberNode({ value: null }), "<m:t></m:t>"],
    ["Text", () => new TextNode({ parameterOne: null as unknown as string }), "<m:t></m:t>"],
  ] as const)("writes a nil-valued %s under Bold as the gem does", (_name, child, text) => {
    expect(toOmmlWithoutMathTag(new FontStyleNode({ name: "Bold", parameterOne: child() }))).toBe(
      xml("<m:r>", "  <m:rPr>", '    <m:sty m:val="b"/>', "  </m:rPr>", `  ${text}`, "</m:r>"),
    );
  });

  // `Core#omml_parameter` is `return empty_tag(tag) unless field` — Ruby-falsy,
  // so a `false` slot yields the same zero-width placeholder a `nil` slot does.
  it("fills a false Base slot with the nil placeholder", () => {
    expect(
      toOmmlWithoutMathTag(
        new BaseNode({ parameterOne: false as unknown as NodeParameter, parameterTwo: symbol() }),
      ),
    ).toBe(baseContractXml(["&#8203;"], ["x"]));
  });

  it("fills a false Frac slot with the nil placeholder", () => {
    expect(
      toOmmlWithoutMathTag(
        new FracNode({
          options: {},
          parameterOne: false as unknown as NodeParameter,
          parameterTwo: symbol(),
        }),
      ),
    ).toBe(
      structuralContractXml("f", [
        ["num", ["&#8203;"]],
        ["den", ["x"]],
      ]),
    );
  });

  // `Nary#hide_tags` is `return nar unless field.nil?` — an explicit nil test,
  // NOT Ruby-falsy. A `false` slot keeps its hide tag OFF while still taking
  // `omml_parameter`'s placeholder.
  it("omits Nary's hide tags for a false slot while placeholding it", () => {
    expect(
      toOmmlWithoutMathTag(
        new NaryNode({
          options: {},
          parameterOne: symbol(),
          parameterTwo: false as unknown as NodeParameter,
          parameterThree: symbol(),
          parameterFour: symbol(),
        }),
      ),
    ).toBe(naryContractXml([["&#8203;"], ["x"], ["x"]], [symbol(), symbol()]));
  });

  // The other half of the same boundary: `0` and `""` are TRUTHY in Ruby, so
  // the gem walks into them and raises NoMethodError. Widening any of the
  // guards above to plain JavaScript falsiness would silently emit markup here.
  it.each([
    ["a number", 0],
    ['the bare string ""', ""],
  ] as const)("refuses %s in a Base slot rather than placeholding it", (described, value) => {
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new BaseNode({ parameterOne: value as unknown as NodeParameter, parameterTwo: symbol() }),
        ),
      {
        kind: "base",
        message: `base.parameterOne: cannot insert ${described} — the gem raises NoMethodError here`,
      },
    );
  });

  it.each([
    ["obrace", "a number", 0],
    ["obrace", 'the bare string ""', ""],
    ["ubrace", "a number", 0],
    ["ubrace", 'the bare string ""', ""],
  ] as const)(
    "refuses %s carrying %s rather than emitting a bare brace",
    (kind, described, value) => {
      const node =
        kind === "obrace"
          ? new ObraceNode({ attributes: {}, parameterOne: value as unknown as NodeParameter })
          : new UbraceNode({ attributes: {}, parameterOne: value as unknown as NodeParameter });
      expectRefusal(() => toOmmlWithoutMathTag(node), {
        kind,
        message: `${kind}.parameterOne: cannot insert ${described} — the gem raises NoMethodError here`,
      });
    },
  );

  // Ruby reads an unassigned ivar as nil, so an absent field is `nil` too.
  it("hides Nary's limits for slots absent from a node-shaped value", () => {
    expect(
      toOmmlWithoutMathTag({
        kind: "nary",
        options: {},
        parameterOne: symbol(),
        parameterFour: symbol(),
      } as unknown as MathNode),
    ).toBe(naryContractXml([["&#8203;"], ["&#8203;"], ["x"]], [null, null]));
  });
});

describe("OMML delimiters and accents slice", () => {
  const canonicalCases = [
    ["abs", new AbsNode({ parameterOne: symbol() }), absoluteXml(true, true)],
    ["ceil", new CeilNode({ parameterOne: symbol() }), fencedXml("⌈", "⌉")],
    ["floor", new FloorNode({ parameterOne: symbol() }), styledRun("⌊") + RUN_X + styledRun("⌋")],
    ["norm", new NormNode({ parameterOne: symbol() }), styledRun("∥") + RUN_X + styledRun("∥")],
    [
      "fenced",
      new FencedNode({
        options: {},
        parameterOne: symbol(),
        parameterTwo: [symbol()],
        parameterThree: symbol(),
      }),
      fencedXml("x", "x"),
    ],
    ["bar", new BarNode({ attributes: {}, parameterOne: symbol() }), barXml()],
    ["dot", new DotNode({ attributes: {}, parameterOne: symbol() }), limitXml("Upp", ".")],
    ["ddot", new DdotNode({ attributes: {}, parameterOne: symbol() }), limitXml("Upp", "..")],
    [
      "hat",
      new HatNode({ attributes: {}, parameterOne: symbol() }),
      limitXml("Upp", "&#x302;"),
      scriptXml("Sup", "&#x302;"),
    ],
    ["tilde", new TildeNode({ attributes: {}, parameterOne: symbol() }), limitXml("Upp", "~")],
    ["vec", new VecNode({ attributes: {}, parameterOne: symbol() }), limitXml("Upp", "→")],
    ["ul", new UlNode({ attributes: {}, parameterOne: symbol() }), limitXml("Low", "&#x332;")],
    [
      "overleftrightarrow",
      new OverleftrightarrowNode({ attributes: {}, parameterOne: symbol() }),
      limitXml("Upp", "⃡"),
    ],
  ] as const;

  it.each(canonicalCases)(
    "pins %s direct and insertion bytes at both displaystyle values",
    (_kind, node, displayed, inline = displayed) => {
      expectAtBothDisplayStyles(node, displayed, inline);
      expect(toOmmlWithoutMathTag(node)).toBe(displayed);
    },
  );

  it.each([
    [
      "ddot",
      new DdotNode({
        attributes: {},
        parameterOne: new HatNode({ attributes: {}, parameterOne: symbol() }),
      }),
      "Upp",
      "..",
    ],
    [
      "dot",
      new DotNode({
        attributes: {},
        parameterOne: new HatNode({ attributes: {}, parameterOne: symbol() }),
      }),
      "Upp",
      ".",
    ],
    [
      "overleftrightarrow",
      new OverleftrightarrowNode({
        attributes: {},
        parameterOne: new HatNode({ attributes: {}, parameterOne: symbol() }),
      }),
      "Upp",
      "⃡",
    ],
    [
      "tilde",
      new TildeNode({
        attributes: {},
        parameterOne: new HatNode({ attributes: {}, parameterOne: symbol() }),
      }),
      "Upp",
      "~",
    ],
    [
      "ul",
      new UlNode({
        attributes: {},
        parameterOne: new HatNode({ attributes: {}, parameterOne: symbol() }),
      }),
      "Low",
      "&#x332;",
    ],
    [
      "vec",
      new VecNode({
        attributes: {},
        parameterOne: new HatNode({ attributes: {}, parameterOne: symbol() }),
      }),
      "Upp",
      "→",
    ],
  ] as const)(
    "renders nested Hat in %s's forced display context",
    (_kind, node, position, limit) => {
      const expected = literalLimitXml(position, limit, limitXml("Upp", "&#x302;"));
      const inline = createRenderContext(false);
      expect(serializeRendered(inline.render(node))).toBe(expected);
      expect(serializeRendered(inline.insert(node))).toBe(expected);
    },
  );

  it.each([
    ["abs", new AbsNode(), absoluteXml(true, true, xml("<m:r>", "  <m:t>&#8203;</m:t>", "</m:r>"))],
    ["ceil", new CeilNode(), fencedXml("⌈", "⌉", null)],
    ["floor", new FloorNode(), styledRun("⌊") + styledRun("⌋")],
    ["norm", new NormNode(), styledRun("∥") + styledRun("∥")],
    ["fenced", new FencedNode({ options: {} }), fencedXml(null, null, null)],
    ["bar", new BarNode({ attributes: {} }), xml("<m:r>", "  <m:t>&#xaf;</m:t>", "</m:r>")],
    ["dot", new DotNode({ attributes: {} }), xml("<m:r>", "  <m:t>.</m:t>", "</m:r>")],
    ["ddot", new DdotNode({ attributes: {} }), xml("<m:r>", "  <m:t>..</m:t>", "</m:r>")],
    ["hat", new HatNode({ attributes: {} }), xml("<m:r>", "  <m:t>^</m:t>", "</m:r>")],
    ["tilde", new TildeNode({ attributes: {} }), xml("<m:r>", "  <m:t>~</m:t>", "</m:r>")],
    ["vec", new VecNode({ attributes: {} }), xml("<m:r>", "  <m:t>&#x2192;</m:t>", "</m:r>")],
    ["ul", new UlNode({ attributes: {} }), xml("<m:r>", "  <m:t>&#x332;</m:t>", "</m:r>")],
    [
      "overleftrightarrow",
      new OverleftrightarrowNode({ attributes: {} }),
      xml("<m:r>", "  <m:t>&#x20e1;</m:t>", "</m:r>"),
    ],
  ])("pins %s's deterministic empty direct and insertion bytes", (_kind, node, expected) => {
    expectDirectAndInsertion(node as MathNode, expected as string);
  });

  it.each([
    ["bar", new BarNode({ attributes: { accent: true }, parameterOne: symbol() }), accentXml("‾")],
    ["dot", new DotNode({ attributes: { accent: true }, parameterOne: symbol() }), accentXml(".")],
    [
      "ddot",
      new DdotNode({ attributes: { accent: true }, parameterOne: symbol() }),
      limitXml("Upp", ".."),
    ],
    ["hat", new HatNode({ attributes: { accent: true }, parameterOne: symbol() }), accentXml("̂")],
    [
      "tilde",
      new TildeNode({ attributes: { accent: true }, parameterOne: symbol() }),
      accentXml("˜"),
    ],
    ["vec", new VecNode({ attributes: { accent: true }, parameterOne: symbol() }), accentXml("→")],
    [
      "overleftrightarrow",
      new OverleftrightarrowNode({ attributes: { accent: true }, parameterOne: symbol() }),
      accentXml("⃡"),
    ],
    [
      "ul/accent",
      new UlNode({ attributes: { accent: true }, parameterOne: symbol() }),
      limitXml("Low", "&#x332;"),
    ],
    [
      "ul/accentunder",
      new UlNode({ attributes: { accentunder: true }, parameterOne: symbol() }),
      UNDERSET_ACCENT,
    ],
  ])("pins %s's non-uniform accent option behavior", (_kind, node, expected) => {
    expectAtBothDisplayStyles(node as MathNode, expected as string);
  });

  it("pins Hat's measured hide_function_name branch without deriving a class label", () => {
    expectAtBothDisplayStyles(
      new HatNode({ attributes: {}, hideFunctionName: true, parameterOne: symbol() }),
      RUN_X,
    );
  });

  it.each([
    [
      "abs/open",
      new AbsNode({ openParen: symbol(), parameterOne: symbol() }),
      absoluteXml(false, true),
    ],
    [
      "abs/close",
      new AbsNode({ closeParen: symbol(), parameterOne: symbol() }),
      absoluteXml(true, false),
    ],
    [
      "abs/both",
      new AbsNode({ closeParen: symbol(), openParen: symbol(), parameterOne: symbol() }),
      absoluteXml(false, false),
    ],
    [
      "ceil/open",
      new CeilNode({ openParen: symbol(), parameterOne: symbol() }),
      fencedXml(null, "⌉"),
    ],
    [
      "ceil/close",
      new CeilNode({ closeParen: symbol(), parameterOne: symbol() }),
      fencedXml("⌈", null),
    ],
    [
      "ceil/both",
      new CeilNode({ closeParen: symbol(), openParen: symbol(), parameterOne: symbol() }),
      fencedXml(null, null),
    ],
    [
      "floor/open",
      new FloorNode({ openParen: symbol(), parameterOne: symbol() }),
      RUN_X + styledRun("⌋"),
    ],
    [
      "floor/close",
      new FloorNode({ closeParen: symbol(), parameterOne: symbol() }),
      styledRun("⌊") + RUN_X,
    ],
    [
      "floor/both",
      new FloorNode({ closeParen: symbol(), openParen: symbol(), parameterOne: symbol() }),
      RUN_X,
    ],
    [
      "norm/open",
      new NormNode({ openParen: symbol(), parameterOne: symbol() }),
      RUN_X + styledRun("∥"),
    ],
    [
      "norm/close",
      new NormNode({ closeParen: symbol(), parameterOne: symbol() }),
      styledRun("∥") + RUN_X,
    ],
    [
      "norm/both",
      new NormNode({ closeParen: symbol(), openParen: symbol(), parameterOne: symbol() }),
      RUN_X,
    ],
  ])("pins %s's measured delimiter suppression", (_case, node, expected) => {
    expectAtBothDisplayStyles(node as MathNode, expected as string);
  });

  it("renders Fenced's deterministic scalar, empty-composite, and bare-body cases", () => {
    expectDirectAndInsertion(
      new FencedNode({
        options: {},
        parameterOne: symbol("("),
        parameterTwo: symbol(),
        parameterThree: symbol(")"),
      }),
      fencedXml("(", ")"),
    );
    expectDirectAndInsertion(
      new FencedNode({
        options: {},
        parameterOne: new NumberNode({ value: "1" }),
        parameterTwo: [symbol()],
        parameterThree: new NumberNode({ value: "2" }),
      }),
      fencedXml("1", "2"),
    );
    expectDirectAndInsertion(
      new FencedNode({
        options: {},
        parameterOne: new TextNode({ parameterOne: "open" }),
        parameterTwo: [symbol()],
        parameterThree: new TextNode({ parameterOne: "close" }),
      }),
      fencedXml("open", "close"),
    );
    expectDirectAndInsertion(
      new FencedNode({
        options: {},
        parameterOne: new SymbolNode(),
        parameterTwo: [symbol()],
        parameterThree: new NumberNode(),
      }),
      fencedXml(null, null),
    );
    expectDirectAndInsertion(
      new FencedNode({
        options: {},
        parameterOne: new SymbolNode({ id: "Paren::Lround" }),
        parameterTwo: [symbol()],
        parameterThree: new SymbolNode({ id: "Paren::Rround" }),
      }),
      fencedXml("(", ")"),
    );

    for (const composite of [
      new FormulaNode({ value: [] }),
      new MrowNode({ value: [] }),
      new TableNode({ options: {}, value: [] }),
    ]) {
      expectDirectAndInsertion(
        new FencedNode({
          options: {},
          parameterOne: composite,
          parameterTwo: [symbol()],
          parameterThree: composite,
        }),
        fencedXml("[]", "[]"),
      );
    }

    for (const composite of [
      new FormulaNode({ value: ["x"] }),
      new MrowNode({ value: ["x"] }),
      new TableNode({ options: {}, value: ["x"] }),
    ]) {
      expectDirectAndInsertion(
        new FencedNode({
          options: {},
          parameterOne: composite,
          parameterTwo: [symbol()],
          parameterThree: composite,
        }),
        fencedXml("[&quot;x&quot;]", "[&quot;x&quot;]"),
      );
    }

    for (const kind of ["formula", "mrow", "table"] as const) {
      const composite = { kind, value: [null] } as unknown as MathNode;
      expectDirectAndInsertion(
        new FencedNode({
          options: {},
          parameterOne: composite,
          parameterTwo: [symbol()],
          parameterThree: composite,
        }),
        fencedXml("[nil]", "[nil]"),
      );
    }
  });

  it("pins Fenced's explicit empty and two-child body shapes", () => {
    expectDirectAndInsertion(
      new FencedNode({
        options: {},
        parameterOne: symbol("("),
        parameterTwo: [],
        parameterThree: symbol(")"),
      }),
      fencedXml("(", ")", null),
    );
    expectDirectAndInsertion(
      new FencedNode({
        options: {},
        parameterOne: symbol("("),
        parameterTwo: [symbol("x"), symbol("y")],
        parameterThree: symbol(")"),
      }),
      fencedXml("(", ")", RUN_X + RUN_Y),
    );
  });

  it.each([
    ["empty", "", "[&quot;&quot;]"],
    ["quote", '"', String.raw`[&quot;\&quot;&quot;]`],
    ["backslash", "\\", String.raw`[&quot;\\&quot;]`],
    ["controls", "\0\u0007\b\t\n\v\f\r\u001b", String.raw`[&quot;\u0000\a\b\t\n\v\f\r\e&quot;]`],
    ["hex controls", "\u000e\u001f\u007f", String.raw`[&quot;\u000E\u001F\u007F&quot;]`],
    ["unicode", "π", "[&quot;π&quot;]"],
    ["interpolation", "#{x} #@x #$x", String.raw`[&quot;\#{x} \#@x \#$x&quot;]`],
  ])("pins Fenced's Ruby string #inspect spelling for %s", (_case, value, paren) => {
    const composite = new FormulaNode({ value: [value] });
    expectDirectAndInsertion(
      new FencedNode({
        options: {},
        parameterOne: composite,
        parameterTwo: [symbol()],
        parameterThree: composite,
      }),
      fencedXml(paren, paren),
    );
  });

  it("pins the delimiter values Fenced reads and the shapes it refuses", () => {
    for (const [open, expected] of [
      [new TextNode({ parameterOne: "open" }), "open"],
      [new TextNode({ parameterOne: { a: "b" } }), "{&quot;a&quot; =&gt; &quot;b&quot;}"],
      [
        new TextNode({ parameterOne: ["a", 2, true, null] as never }),
        "[&quot;a&quot;, 2, true, nil]",
      ],
      [
        {
          kind: "formula",
          value: [5, true, null, ["a", 2], { a: "b" }],
        } as unknown as MathNode,
        "[5, true, nil, [&quot;a&quot;, 2], {&quot;a&quot; =&gt; &quot;b&quot;}]",
      ],
    ] as const) {
      expectDirectAndInsertion(
        new FencedNode({
          options: {},
          parameterOne: open,
          parameterTwo: [symbol()],
          parameterThree: symbol(")"),
        }),
        fencedXml(expected, ")"),
      );
    }

    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new FencedNode({
            options: {},
            parameterOne: new FormulaNode({ value: [symbol()] }),
            parameterTwo: [symbol()],
            parameterThree: symbol(")"),
          }),
        ),
      {
        kind: "fenced",
        message:
          'fenced.parameterOne: holds a "formula" node whose value contains node objects with nondeterministic Ruby #inspect addresses',
      },
    );
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new FencedNode({
            options: {},
            parameterOne: "(",
            parameterTwo: [symbol()],
            parameterThree: ")",
          }),
        ),
      {
        kind: "fenced",
        message:
          'fenced.parameterOne: cannot read a value from the bare string "(" — the gem raises NoMethodError here',
      },
    );
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new FencedNode({
            options: {},
            parameterOne: new AbsNode({ parameterOne: symbol() }),
            parameterTwo: [symbol()],
            parameterThree: symbol(")"),
          }),
        ),
      {
        kind: "fenced",
        message:
          'fenced.parameterOne: a "abs" node has no value reader — the gem raises NoMethodError here',
      },
    );
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new FencedNode({
            options: {},
            parameterOne: symbol("("),
            parameterTwo: [null] as unknown as readonly MathNode[],
            parameterThree: symbol(")"),
          }),
        ),
      {
        kind: "fenced",
        message: "fenced.parameterTwo[0]: cannot insert nil — the gem raises NoMethodError here",
      },
    );
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new FencedNode({
            options: {},
            parameterOne: symbol("("),
            parameterTwo: "x",
            parameterThree: symbol(")"),
          }),
        ),
      {
        kind: "fenced",
        message:
          'fenced.parameterTwo[0]: cannot insert the bare string "x" — the gem raises NoMethodError here',
      },
    );
  });
});

/**
 * `Ms` is the ONE `UnaryFunction` subclass the gem gives a value reader:
 * `ms.rb:29-31` is `def value; parameter_one; end`. Measured over every class
 * under `Plurimath::Math::Function` at `00c52783`, exactly three define
 * `#value` — `Ms`, `Table` and `Text` — and the other two are already
 * delimiter carriers here. So a blanket "a unary function has no value reader"
 * refusal is false for this one class, and the gem really does render it.
 *
 * Measured at `00c52783`: `Fenced(Ms("open"), [x], nil)` gives
 * `<m:begChr m:val="open"/>`, `Fenced(nil, [x], Ms("close"))` gives
 * `<m:endChr m:val="close"/>`, and `Ms("&amp;#x28;")` gives
 * `<m:begChr m:val="("/>` — the same two decodes every other delimiter gets.
 */
describe("OMML fenced Ms delimiters", () => {
  const ms = (value: string) => new UnaryFunctionNode({ name: "Ms", parameterOne: value });

  it("renders an Ms open delimiter, which the gem reads through Ms#value", () => {
    expectDirectAndInsertion(fencedWithOpen(ms("open")), fencedXml("open", null));
  });

  it("renders an Ms close delimiter", () => {
    expectDirectAndInsertion(
      new FencedNode({
        options: {},
        parameterOne: null,
        parameterTwo: [symbol()],
        parameterThree: ms("close") as never,
      }),
      fencedXml(null, "close"),
    );
  });

  it("decodes an Ms delimiter's entities twice, as it does every other delimiter", () => {
    expectDirectAndInsertion(fencedWithOpen(ms("&amp;#x28;")), fencedXml("(", null));
  });

  it("still refuses a unary function that has no value reader", () => {
    expectRefusal(
      () => toOmmlWithoutMathTag(fencedWithOpen(new UnaryFunctionNode({ name: "Sin" }))),
      {
        kind: "fenced",
        message:
          'fenced.parameterOne: a "unaryFunction" node named "Sin" has no value reader — the gem raises NoMethodError here',
      },
    );
  });
});

/** A `Fenced` whose open delimiter is a hand-built carrier, with `x` for a body. */
function fencedWithOpen(open: unknown): MathNode {
  return new FencedNode({
    options: {},
    parameterOne: open as never,
    parameterTwo: [symbol()],
    parameterThree: null,
  });
}

/** A `Formula` delimiter holding one list, which the attribute write inspects. */
function fencedListDelimiter(value: readonly unknown[]): MathNode {
  return fencedWithOpen({ kind: "formula", value });
}

/**
 * `Fenced`'s delimiter attribute is entity-decoded TWICE, and both decodes
 * change the bytes. `Utility.html_entity_to_unicode` runs on what
 * `symbol_or_paren` returned (`fenced.rb:225`), and the XML wrapper runs it
 * again on every attribute it writes (`ox_engine/element.rb:104-110`). The
 * port did one decode and shipped `&#x28;` where the gem ships `(`.
 *
 * Every row below is the oracle's own `m:begChr` at `00c52783`, from
 * `Fenced.new(Symbols::Symbol.new(value), [x], nil, {})`. The `&`-carrying
 * outputs are verbatim: Ox escapes `<` inside an attribute and leaves `&`
 * alone, so `&nope;` really does reach the file spelled `&nope;`.
 */
describe("OMML fenced delimiter entity decoding", () => {
  it.each([
    ["a literal paren", "(", "("],
    ["one hex entity", "&#x28;", "("],
    ["one decimal entity written twice", "&amp;#40;", "("],
    ["a hex entity written twice", "&amp;#x28;", "("],
    ["a hex entity written three times", "&amp;amp;#x28;", "&#x28;"],
    ["one named entity", "&copy;", "©"],
    ["a named entity written twice", "&amp;copy;", "©"],
    ["a bare ampersand entity", "&amp;", "&"],
    ["an ampersand entity written twice", "&amp;amp;", "&"],
    ["a less-than entity written twice", "&amp;lt;", "&lt;"],
    ["an entity the xhtml1 table does not have", "&nope;", "&nope;"],
    ["an unknown entity written twice", "&amp;nope;", "&nope;"],
    ["an astral entity written twice", "&amp;#x1F600;", "😀"],
  ])("decodes %s", (_case, value, expected) => {
    expectDirectAndInsertion(fencedWithOpen(new SymbolNode({ value })), fencedXml(expected, null));
  });

  it.each([
    ["a surrogate entity", "&#xD800;", "invalid codepoint 0xD800 in UTF-8"],
    ["a surrogate entity written twice", "&amp;#xD800;", "invalid codepoint 0xD800 in UTF-8"],
    ["an out-of-range entity written twice", "&amp;#x110000;", "Invalid code point 1114112"],
  ])("refuses %s, where the gem raises RangeError", (_case, value, detail) => {
    expectRefusal(() => toOmmlWithoutMathTag(fencedWithOpen(new SymbolNode({ value }))), {
      kind: "fenced",
      message:
        "fenced.parameterOne: the entities here name a code point UTF-8 cannot hold — " +
        `the gem raises RangeError here (${detail})`,
    });
  });

  it("decodes a list twice only when the list itself holds a bare ampersand", () => {
    // `html_entity_to_unicode` returns its argument untouched unless
    // `include?("&")` is true, and on a list that is a MEMBER test. So the
    // first decode reaches the list's `#inspect` text only when some element
    // IS "&" — and then the second decode sees what the first left behind.
    expectDirectAndInsertion(
      fencedListDelimiter(["&", "&amp;#x28;"]),
      fencedXml("[&quot;&&quot;, &quot;(&quot;]", null),
    );
    expectDirectAndInsertion(
      fencedListDelimiter(["x", "&amp;#x28;"]),
      fencedXml("[&quot;x&quot;, &quot;&#x28;&quot;]", null),
    );
  });
});

/**
 * `Nary#chr_value` reaches the operator through TWO decodes that happen at
 * different moments, and only the second one reaches the attribute.
 *
 * `nary.rb:155-160` decodes once and tests THAT value as its suppression
 * predicate — `first_value = Utility.html_entity_to_unicode(...)`, then
 * `unless first_value == "∫"`. The attribute is decoded a second time when the
 * document is written: `ox_engine/element.rb:105-107` runs every attribute
 * through `html_entity_to_unicode` in `update_attrs`, and the Oga engine does
 * the same at `oga/dumper.rb:90`. So the predicate reads decode^1 while the
 * written value is decode^2, and an operator written double-encoded lands on
 * opposite sides of the two.
 *
 * Every row below is the oracle's own output at `00c52783`, measured over
 * `Nary(Symbol(v), x, x, x, {})`. The four double-encoded integrals are the
 * regression: one collapsed decode makes them equal the suppressed operator
 * and drops an element the gem emits.
 *
 * The pins are exact whole-document bytes. `toContain` cannot fail on a
 * MISSING element — the exact shape of this defect, and why the earlier
 * version of this block shipped green.
 */
describe("OMML Nary operator entity decoding", () => {
  const naryWith = (value: string) =>
    new NaryNode({
      options: {},
      parameterOne: new SymbolNode({ value }),
      parameterTwo: symbol(),
      parameterThree: symbol(),
      parameterFour: symbol(),
    });

  /** `NARY_X`'s shape with the operator substituted, or no `m:chr` at all. */
  const naryOperatorXml = (operator: string | null): string =>
    xml(
      "<m:nary>",
      "  <m:naryPr>",
      ...(operator === null ? [] : [`    <m:chr m:val="${operator}"/>`]),
      '    <m:limLoc m:val="subSup"/>',
      "    <m:ctrlPr>",
      "      <w:rPr>",
      '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
      "        <w:i/>",
      "      </w:rPr>",
      "    </m:ctrlPr>",
      "  </m:naryPr>",
      "  <m:sub>",
      "    <m:r>",
      "      <m:t>x</m:t>",
      "    </m:r>",
      "  </m:sub>",
      "  <m:sup>",
      "    <m:r>",
      "      <m:t>x</m:t>",
      "    </m:r>",
      "  </m:sup>",
      "  <m:e>",
      "    <m:r>",
      "      <m:t>x</m:t>",
      "    </m:r>",
      "  </m:e>",
      "</m:nary>",
    );

  // Written operator -> the gem's `m:chr` value, or `null` where the gem
  // suppresses the element. decode^1 is what the predicate tests.
  it.each([
    // decode^1 is already the integral: the gem suppresses.
    ["\u222b", null],
    ["&#x222b;", null],
    ["&#x222B;", null],
    ["&#8747;", null],
    ["&int;", null],
    // decode^1 is still an entity, so the gem does NOT suppress, and the
    // written value is decode^2 \u2014 the integral itself.
    ["&amp;#x222b;", "\u222b"],
    ["&amp;#x222B;", "\u222b"],
    ["&amp;#8747;", "\u222b"],
    ["&amp;int;", "\u222b"],
    // Operators unrelated to the suppressed one, decoded once and twice.
    ["&#x28;", "("],
    ["&amp;#x28;", "("],
    ["&amp;copy;", "\u00a9"],
    ["&amp;#x2211;", "\u2211"],
  ] as const)("renders the operator written as %s", (written, expected) => {
    expect(toOmmlWithoutMathTag(naryWith(written))).toBe(naryOperatorXml(expected));
  });
});

/**
 * Ruby's `String#inspect` escapes far more than the C0 controls and DEL the
 * port used to escape. Past the named escapes it copies a character through
 * only when `rb_enc_isprint` calls it printable, and that predicate reads
 * Onigmo's Unicode tables: C1 controls, U+2028/U+2029, unassigned code points
 * and noncharacters all escape, while NBSP, ZWSP, U+FEFF, U+061C, private use
 * and emoji do not. The spelling is `\uXXXX` up to U+FFFF and `\u{XXXXX}`
 * above it, and a run of escapes is never grouped.
 *
 * Each row is the oracle's own `m:begChr` at `00c52783`, from a `Formula`
 * delimiter holding one string. The escaped rows are what the port used to get
 * wrong: it emitted the raw character for every one of them.
 *
 * A lone UTF-16 surrogate (0xD800..0xDFFF) escapes differently: Ruby's
 * `String#inspect` byte-escapes it as `\xHH\xHH\xHH`, the standard 3-byte
 * UTF-8 encoding formula applied without the surrogate-rejection check Ruby
 * normally runs, because a String built with `[cp].pack("U*")` can carry
 * those bytes even though Ruby cannot construct the code point directly.
 * Swept over all 2,048 lone surrogates on the oracle: zero disagreements
 * with the byte1/2/3 formula.
 */
describe("OMML fenced delimiter Ruby #inspect escapes", () => {
  it.each([
    ["a C1 control at the low edge", [0x61, 0x80, 0x62], "a\\u0080b"],
    ["NEL", [0x61, 0x85, 0x62], "a\\u0085b"],
    ["a C1 control at the high edge", [0x61, 0x9f, 0x62], "a\\u009Fb"],
    ["the line separator", [0x61, 0x2028, 0x62], "a\\u2028b"],
    ["the paragraph separator", [0x61, 0x2029, 0x62], "a\\u2029b"],
    ["an unassigned BMP code point", [0x61, 0x378, 0x62], "a\\u0378b"],
    ["the code point just below the surrogates", [0x61, 0xd7ff, 0x62], "a\\uD7FFb"],
    ["a noncharacter in the Arabic block", [0x61, 0xfdd0, 0x62], "a\\uFDD0b"],
    ["a BMP noncharacter", [0x61, 0xfffe, 0x62], "a\\uFFFEb"],
    ["a supplementary noncharacter", [0x61, 0x10fffe, 0x62], "a\\u{10FFFE}b"],
    ["an unassigned supplementary code point", [0x61, 0x1000c, 0x62], "a\\u{1000C}b"],
    [
      "a run of escapes, which stays ungrouped",
      [0x378, 0x379, 0x10fffe, 0x10ffff],
      "\\u0378\\u0379\\u{10FFFE}\\u{10FFFF}",
    ],
    ["a hash before an escape, which stays bare", [0x23, 0x378], "#\\u0378"],
  ] as [string, number[], string][])("escapes %s", (_case, codepoints, inspected) => {
    expectDirectAndInsertion(
      fencedListDelimiter([String.fromCodePoint(...codepoints)]),
      fencedXml(`[&quot;${inspected}&quot;]`, null),
    );
  });

  it.each([
    ["a no-break space", 0xa0],
    ["a zero-width space", 0x200b],
    ["a byte-order mark", 0xfeff],
    ["an Arabic letter mark", 0x61c],
    ["a private-use code point", 0xf0000],
    ["an emoji", 0x1f600],
    ["an ideographic space", 0x3000],
  ] as [string, number][])("copies %s through", (_case, codepoint) => {
    const character = String.fromCodePoint(codepoint);
    expectDirectAndInsertion(
      fencedListDelimiter([`a${character}b`]),
      fencedXml(`[&quot;a${character}b&quot;]`, null),
    );
  });

  it.each([
    ["a lone high surrogate", [0x61, 0xd800, 0x62], "a\\xED\\xA0\\x80b"],
    ["a lone low surrogate", [0x61, 0xdc00, 0x62], "a\\xED\\xB0\\x80b"],
    ["the surrogate range's high edge", [0x61, 0xdfff, 0x62], "a\\xED\\xBF\\xBFb"],
    [
      "two lone high surrogates adjacent, which stay ungrouped",
      [0xd800, 0xd801],
      "\\xED\\xA0\\x80\\xED\\xA0\\x81",
    ],
    [
      "two lone low surrogates adjacent, which stay ungrouped",
      [0xdc00, 0xdc01],
      "\\xED\\xB0\\x80\\xED\\xB0\\x81",
    ],
    [
      "a C1 control then a lone surrogate, ordering unchanged",
      [0x80, 0xd800],
      "\\u0080\\xED\\xA0\\x80",
    ],
    [
      "a lone surrogate then a C1 control, ordering unchanged",
      [0xd800, 0x80],
      "\\xED\\xA0\\x80\\u0080",
    ],
    [
      "a noncharacter then a lone surrogate, ordering unchanged",
      [0xfdd0, 0xd800],
      "\\uFDD0\\xED\\xA0\\x80",
    ],
    [
      "a lone surrogate then a noncharacter, ordering unchanged",
      [0xd800, 0xfdd0],
      "\\xED\\xA0\\x80\\uFDD0",
    ],
  ] as [string, number[], string][])("escapes %s", (_case, codepoints, inspected) => {
    expectDirectAndInsertion(
      fencedListDelimiter([String.fromCharCode(...codepoints)]),
      fencedXml(`[&quot;${inspected}&quot;]`, null),
    );
  });
});

/**
 * `attributes && attributes[:accent]` — the guard seven accent kinds open
 * with. Both halves matter, and the port had both wrong: it read
 * `attributes.accent` straight, so an absent or nil carrier died as a
 * `TypeError` where the gem takes the no-accent branch, and a truthy non-hash
 * read `undefined` and took that branch where the gem raises.
 *
 * Measured on the oracle at `00c52783` over all eight accent kinds and ten
 * carriers each. `Ddot` is the control: it never reads attributes, so every
 * carrier renders.
 */
describe("OMML accent attribute carriers", () => {
  const accentKinds = ["bar", "dot", "hat", "tilde", "vec", "ul", "overleftrightarrow"];
  const refusedCarriers: [label: string, carrier: unknown, described: string][] = [
    ["an integer", 0, "a number"],
    ["an empty string", "", 'the bare string ""'],
    ["a list", [], "a list"],
    ["true", true, "a boolean"],
    ["a float", 1.5, "a number"],
  ];

  /** A hand-built accent node: the class constructors coerce `attributes` to a hash. */
  const accent = (kind: string, attributes?: unknown): MathNode => {
    const node: Record<string, unknown> = { kind, parameterOne: symbol() };
    if (attributes !== undefined) node.attributes = attributes;
    return node as unknown as MathNode;
  };

  it.each([...accentKinds, "ddot"])(
    "takes %s's no-accent branch for an absent, nil or false carrier",
    (kind) => {
      const forEmptyHash = toOmmlWithoutMathTag(accent(kind, {}));
      expect(toOmmlWithoutMathTag(accent(kind))).toBe(forEmptyHash);
      expect(toOmmlWithoutMathTag(accent(kind, null))).toBe(forEmptyHash);
      expect(toOmmlWithoutMathTag(accent(kind, false))).toBe(forEmptyHash);
      expect(forEmptyHash).not.toContain("<m:acc>");
      expect(forEmptyHash).not.toContain("<m:groupChr>");
    },
  );

  it.each(
    accentKinds.flatMap((kind) =>
      refusedCarriers.map(([label, carrier, described]): [string, string, unknown, string] => [
        kind,
        label,
        carrier,
        described,
      ]),
    ),
  )(
    "refuses %s carrying %s, which the gem indexes and raises on",
    (kind, _label, carrier, described) => {
      const member = kind === "ul" ? "accentunder" : "accent";
      expectRefusal(() => toOmmlWithoutMathTag(accent(kind, carrier)), {
        kind,
        message: `${kind}.attributes: cannot read :${member} from ${described} — the gem indexes it there and raises`,
      });
    },
  );

  it.each(refusedCarriers)(
    "leaves Ddot rendering for %s, which it never reads",
    (_label, carrier) => {
      expect(toOmmlWithoutMathTag(accent("ddot", carrier))).toBe(
        toOmmlWithoutMathTag(accent("ddot", {})),
      );
    },
  );
});

/**
 * `Fenced#to_omml_without_math_tag` wraps its body in
 * `Formula.new(Array(parameter_two))`, and `Ceil` reaches the same line
 * through `Fenced.new(lceil, Array(parameter_one), rceil)`. `Kernel#Array` is
 * not `[value]`: it takes a Hash's PAIRS, so an empty options hash — which
 * `NodeParameter` admits — collapses to an empty body rather than to an
 * uninsertable object. Measured on the oracle at `00c52783`.
 */
describe("OMML Kernel#Array on the fenced body", () => {
  it("renders an empty options hash as an empty body", () => {
    expectDirectAndInsertion(
      new FencedNode({
        options: {},
        parameterOne: symbol(),
        parameterTwo: {} as never,
        parameterThree: symbol(),
      }),
      fencedXml("x", "x", null),
    );
    expectDirectAndInsertion(
      new CeilNode({ parameterOne: {} as never }),
      fencedXml("⌈", "⌉", null),
    );
  });

  it.each([
    [
      "fenced",
      (): MathNode =>
        new FencedNode({
          options: {},
          parameterOne: symbol(),
          parameterTwo: { a: "b" } as never,
          parameterThree: symbol(),
        }),
      "fenced.parameterTwo[0]",
    ],
    [
      "ceil",
      (): MathNode => new CeilNode({ parameterOne: { a: "b" } as never }),
      "ceil.parameterOne[0]",
    ],
  ] as [string, () => MathNode, string][])(
    "refuses the pair a one-entry hash becomes in %s",
    (kind, build, at) => {
      expectRefusal(() => toOmmlWithoutMathTag(build()), {
        kind,
        message: `${at}: cannot insert a list — the gem raises NoMethodError here`,
      });
    },
  );
});

/**
 * `symbol_or_paren` hands back `field&.value` untouched, and the attribute
 * write sends `include?` and then `to_s` to whatever that is. `to_s` is
 * identity on a String and `#inspect` on a list or a hash — so a `Table`
 * delimiter holding a bare string renders that string unquoted, and one
 * holding a hash renders the hash's inspection. The port refused both.
 *
 * `Formula` and `Mrow` differ, and not in the renderer: `Fenced#initialize`
 * runs `ModelHelper.validate_left_right`, which sends `first` to the value of
 * any `Math::Formula` among the three slots. Those two carriers therefore
 * accept a list or a hash and raise on everything else, before rendering
 * starts. `Table` is not a `Math::Formula` and is exempt. All measured on the
 * oracle at `00c52783`.
 */
describe("OMML fenced delimiters that are not lists", () => {
  it.each([
    ["a bare string", "table", "raw", "raw"],
    ["an empty string", "table", "", ""],
    ["a hash", "table", { a: "b" }, "{&quot;a&quot; =&gt; &quot;b&quot;}"],
    ["an empty hash", "table", {}, "{}"],
    ["a doubly-encoded entity string", "table", "&amp;#x28;", "("],
    ["a hash", "formula", { a: "b" }, "{&quot;a&quot; =&gt; &quot;b&quot;}"],
    ["a hash", "mrow", { a: "b" }, "{&quot;a&quot; =&gt; &quot;b&quot;}"],
  ] as [string, string, unknown, string][])(
    "renders %s held by a %s carrier",
    (_case, kind, value, expected) => {
      expectDirectAndInsertion(fencedWithOpen({ kind, value }), fencedXml(expected, null));
    },
  );

  it("drops the tag for a Table carrying no value at all", () => {
    expectDirectAndInsertion(fencedWithOpen({ kind: "table", value: null }), fencedXml(null, null));
  });

  it("refuses a Table value the gem cannot send include? to", () => {
    expectRefusal(() => toOmmlWithoutMathTag(fencedWithOpen({ kind: "table", value: 7 })), {
      kind: "fenced",
      message:
        'fenced.parameterOne: a "table" node holds a number; the gem sends include? to it and raises NoMethodError here',
    });
  });

  it.each([
    ["formula", "a bare string", "raw", 'the bare string "raw"'],
    ["formula", "a number", 7, "a number"],
    ["formula", "nothing", null, "nil"],
    ["mrow", "a bare string", "raw", 'the bare string "raw"'],
  ] as [string, string, unknown, string][])(
    "refuses a %s carrier holding %s, which the gem's constructor rejects",
    (kind, _case, value, described) => {
      expectRefusal(() => toOmmlWithoutMathTag(fencedWithOpen({ kind, value })), {
        kind: "fenced",
        message:
          `fenced.parameterOne: a "${kind}" node holds ${described}, and the gem's Fenced ` +
          "constructor sends `first` to it before rendering — it raises NoMethodError there",
      });
    },
  );
});

/**
 * `symbol_or_paren` branches on `is_a?(Math::Symbols::Paren)` — the class
 * decides. `validate.ts` deliberately admits a concrete carrier with its
 * identity slot omitted, because the bare carrier IS a Ruby class, so a
 * `symbol` node can reach this renderer with no `id` at all. The port read
 * `id.startsWith` unguarded and died as a `TypeError` wrapped in a
 * `RenderError`; the gem treats such a carrier as the bare `Symbol`, which is
 * not a Paren — measured, `Fenced.new(Symbols::Symbol.new("("), [x], nil, {})`
 * emits `m:begChr m:val="("`.
 */
describe("OMML fenced delimiter carriers without an identity", () => {
  it.each([
    ["symbol", { kind: "symbol", value: "(" }, "("],
    ["text", { kind: "text", parameterOne: "open" }, "open"],
  ] as [string, unknown, string][])(
    "reads the value off a bare %s carrier",
    (_kind, carrier, expected) => {
      expectDirectAndInsertion(fencedWithOpen(carrier), fencedXml(expected, null));
    },
  );
});

/**
 * A recorded divergence, not a defect. Ruby's `#inspect` prints a recursion
 * marker for a self-referential delimiter — measured on the oracle at
 * `00c52783`, a `Table` holding a self-referential list emits
 * `m:begChr m:val="[[...]]"` and one holding a self-referential hash emits
 * `{"self" => {...}}` — while this port's global shape check rejects any
 * cyclic tree before a renderer sees it. The divergence and the trigger that
 * brings it back are in TODO.plan/deferred.md; this test pins the refusal so
 * the divergence cannot drift silently into something else.
 */
describe("OMML fenced delimiter recursion markers", () => {
  it("refuses a self-referential delimiter the gem prints a marker for", () => {
    const list: unknown[] = [];
    list.push(list);
    const hash: Record<string, unknown> = {};
    hash.self = hash;

    for (const [value, path] of [
      [list, "node.parameterOne.value[0]"],
      [hash, "node.parameterOne.value.self"],
    ] as [unknown, string][]) {
      expectRefusal(() => toOmmlWithoutMathTag(fencedWithOpen({ kind: "table", value })), {
        kind: "unknown",
        message: `${path}: the tree cycles — the value here is also its own ancestor, so no walk of it can terminate`,
      });
    }
  });
});

/**
 * Every accent kind opens by asking whether it has a base at all. The gem asks
 * with Ruby truthiness — `nil` and `false` both mean "no base" — and emits the
 * accent character alone as a bare run. Measured on the oracle at `00c52783`:
 * `Bar.new(nil)` and `Bar.new(false)` produce the same bare run, with no
 * `m:bar` wrapper on either.
 *
 * The port asked `=== null || === undefined`, so `false` fell through to the
 * accent path and wrapped a zero-width-space base in a full accent element.
 * Eight kinds read the base through the same Ruby-truthiness helper, so they
 * share this test.
 */
describe("OMML accents without a base", () => {
  it.each([
    ["bar", (v: NodeParameter) => new BarNode({ attributes: {}, parameterOne: v })],
    ["hat", (v: NodeParameter) => new HatNode({ attributes: {}, parameterOne: v })],
    ["dot", (v: NodeParameter) => new DotNode({ attributes: {}, parameterOne: v })],
    ["ddot", (v: NodeParameter) => new DdotNode({ attributes: {}, parameterOne: v })],
    ["tilde", (v: NodeParameter) => new TildeNode({ attributes: {}, parameterOne: v })],
    ["vec", (v: NodeParameter) => new VecNode({ attributes: {}, parameterOne: v })],
    ["ul", (v: NodeParameter) => new UlNode({ attributes: {}, parameterOne: v })],
    [
      "overleftrightarrow",
      (v: NodeParameter) => new OverleftrightarrowNode({ attributes: {}, parameterOne: v }),
    ],
  ] as const)("renders %s the same for a false base as for nil", (_kind, build) => {
    const forNil = toOmmlWithoutMathTag(build(null));
    const forFalse = toOmmlWithoutMathTag(build(false as unknown as NodeParameter));
    expect(forFalse).toBe(forNil);
    expect(forFalse).not.toContain("&#8203;");
  });
});

/**
 * `Fenced` reads its delimiters through a deterministic `#inspect`, which walks
 * a hash in insertion order. JavaScript hoists array-index keys ahead of
 * everything inserted before them, so that order is already gone by the time
 * the renderer sees the object and cannot be recovered at the emission site.
 * The shared guard from `core/ruby-semantics` refuses rather than emit an order
 * the gem would not produce.
 */
describe("OMML fenced delimiter hash ordering", () => {
  it("refuses a delimiter carrier holding an integer-like key", () => {
    const delimiters: Record<string, string> = {};
    delimiters.named = "open";
    delimiters["1"] = "close";
    expect(Object.keys(delimiters)[0]).toBe("1");

    const fenced = new FencedNode({
      options: {},
      parameterOne: new FormulaNode({ value: [delimiters as never] }),
      parameterTwo: [symbol()],
      parameterThree: symbol(")"),
    });
    expectRefusal(() => toOmmlWithoutMathTag(fenced), {
      kind: "fenced",
      message:
        "fenced.parameterOne[0].1: integer-like hash keys are deferred (TODO.plan/deferred.md) " +
        "because JavaScript object enumeration discards their insertion position, so Ruby hash " +
        "emission order cannot be reproduced",
    });
  });
});

/**
 * `Mpadded` emits its options in hash order, so it has the same exposure the
 * `fenced` delimiters do: JavaScript hoists array-index keys ahead of anything
 * inserted before them, and the gem's order is gone before the renderer runs.
 * Measured on the oracle at `00c52783`, options inserted as `height` then `"1"`
 * emit `zeroAsc` first; JavaScript enumerates the `"1"` first and would emit
 * them reversed.
 */
describe("OMML mpadded option hash ordering", () => {
  it("refuses options holding an integer-like key", () => {
    const options: Record<string, string> = {};
    options.height = "0";
    options["1"] = "0";
    expect(Object.keys(options)[0]).toBe("1");

    const mpadded = new MpaddedNode({ options, parameterOne: symbol() });
    const message =
      "mpadded.options.1: integer-like hash keys are deferred (TODO.plan/deferred.md) because " +
      "JavaScript object enumeration discards their insertion position, so Ruby hash " +
      "emission order cannot be reproduced";
    expectRefusal(() => toOmmlWithoutMathTag(mpadded), { kind: "mpadded", message });
    expectRefusal(() => toOmml(new FormulaNode({ value: [mpadded] })), {
      kind: "mpadded",
      message,
    });
  });
});

describe("generated OMML symbol data", () => {
  it("renders a named Symbol from the generated table, ignoring any value override", () => {
    // `Symbols::Plus#to_omml_without_math_tag` answers its static string
    // whatever the constructor was given. Measured over all 1,459 static
    // symbol classes on the pinned oracle: not one of them lets a value
    // override move the answer, which is why the OMML exception matrix is
    // empty and the table needs no context.
    for (const value of [undefined, "WRONG", "+"]) {
      expect(toOmmlWithoutMathTag(new SymbolNode({ id: "Plus", value }))).toBe("+");
    }
    expect(toOmmlWithoutMathTag(new SymbolNode({ id: "Sum", value: "WRONG" }))).toBe("&#x2211;");
    expect(toOmmlWithoutMathTag(new SymbolNode({ id: "Sigma" }))).toBe("&#x3c3;");
  });

  it("uses a named Symbol's explicit value only on insertion", () => {
    // `Symbol#t_tag` is `value || to_omml_without_math_tag(...)`, so the
    // stored value wins on the insertion path and nowhere else. Both halves
    // measured: `Formula([Plus.new])` gives `<m:t>+</m:t>` and
    // `Formula([Plus.new("WRONG")])` gives `<m:t>WRONG</m:t>`.
    const run = (line: string): string =>
      xml(
        ROOT_OPEN,
        "  <m:oMath>",
        "    <m:r>",
        line,
        "    </m:r>",
        "  </m:oMath>",
        "</m:oMathPara>",
      );
    expect(toOmml(new FormulaNode({ value: [new SymbolNode({ id: "Plus" })] }))).toBe(
      run("      <m:t>+</m:t>"),
    );
    expect(
      toOmml(new FormulaNode({ value: [new SymbolNode({ id: "Plus", value: "WRONG" })] })),
    ).toBe(run("      <m:t>WRONG</m:t>"));
  });

  it("refuses an id the generated table does not carry, as MISSING_SYMBOL_DATA", () => {
    // The one deliberate non-RenderError throw on this walk. It reaches the
    // caller intact rather than being wrapped by the renderer boundary,
    // exactly as the latex and html renderers' does.
    for (const render of [
      () => toOmmlWithoutMathTag(new SymbolNode({ id: "NoSuchSymbolClass" })),
      () => toOmml(new FormulaNode({ value: [new SymbolNode({ id: "NoSuchSymbolClass" })] })),
    ]) {
      let thrown: unknown;
      try {
        render();
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(MissingSymbolDataError);
      expect((thrown as MissingSymbolDataError).code).toBe("MISSING_SYMBOL_DATA");
      expect((thrown as MissingSymbolDataError).symbolId).toBe("NoSuchSymbolClass");
      expect((thrown as MissingSymbolDataError).format).toBe("omml");
    }
  });

  it("substitutes Text's unicode[:name] tokens from the generated OMML-owned invert tables", () => {
    // `Text#symbol_value` (text.rb:126-129) inverts
    // `Mathml::Constants::UNICODE_SYMBOLS` and `SYMBOLS` — the SAME Ruby
    // constant the mathml render-tables slice inverts, re-measured here as
    // this format's own generated copy (ARCHITECTURE.md §3 rule 4). Measured
    // on the pinned oracle: `unicode[:kappa]` hits the UNICODE_SYMBOLS
    // invert (`&#x3ba;`). `unicode[:tilde]` also resolves to `~`, but through
    // UNICODE_SYMBOLS, not the SYMBOLS fallback — `tilde` is the only
    // word-shaped key `SYMBOLS.invert` carries, and the gem's own hash
    // duplicates it in UNICODE_SYMBOLS too, so no word-shaped name currently
    // demonstrates a genuine fallback (an oracle-side fact, not a port gap).
    // A name in neither table is not a parity gap — the gem's own `gsub`
    // block substitutes the empty string for the `nil` `symbol_value`
    // answer, so this table renders it empty too.
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: "unicode[:kappa]" }))).toBe(
      textRun("&#x3ba;"),
    );
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: "unicode[:tilde]" }))).toBe(
      textRun("~"),
    );
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: "unicode[:nosuchname]" }))).toBe(
      textRun(""),
    );
    // `encodeOmmlText` turns every space into `&#xa0;` BEFORE the token
    // substitution runs, so a space next to a token survives as the entity.
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: "a unicode[:kappa] b" }))).toBe(
      textRun("a&#xa0;&#x3ba;&#xa0;b"),
    );
  });

  it("takes a Table paren from the table, never from its stored value", () => {
    // `Table#paren` is `parenthesis.to_omml_without_math_tag(true)`
    // (table.rb:375-377) — the representation, not `t_tag` — so a value
    // override is ignored here. Measured: the named-paren table and the
    // base-value table give the same bytes.
    const named = (openValue?: string): TableNode =>
      new TableNode({
        closeParen: new SymbolNode({ id: "Paren::Rsquare" }),
        openParen: new SymbolNode({ id: "Paren::Lsquare", value: openValue }),
        options: {},
        value: [tr(), tr()],
      });
    expect(toOmmlWithoutMathTag(named())).toBe(TABLE_X);
    expect(toOmmlWithoutMathTag(named("WRONG"))).toBe(TABLE_X);
  });

  it("decodes a Nary operator taken from the table one time more than a stored value", () => {
    // `Symbol#nary_attr_value` decodes the FALLBACK arm only
    // (symbols/symbol.rb:101-105), and `Nary#chr_value` then decodes what it
    // gets again. Measured: `Nary(Sum.new, ...)` emits `m:chr m:val="∑"` —
    // the decoded character, not the `&#x2211;` the table holds — while
    // `Nary(Sum.new("WRONG"), ...)` emits `m:chr m:val="WRONG"`.
    const nary = (operator: SymbolNode): NaryNode =>
      new NaryNode({
        options: {},
        parameterOne: operator,
        parameterTwo: symbol(),
        parameterThree: symbol(),
        parameterFour: symbol(),
      });
    expect(toOmmlWithoutMathTag(nary(new SymbolNode({ id: "Sum" })))).toBe(
      NARY_X.replace('m:chr m:val="x"', 'm:chr m:val="\u2211"'),
    );
    expect(toOmmlWithoutMathTag(nary(new SymbolNode({ id: "Sum", value: "WRONG" })))).toBe(
      NARY_X.replace('m:chr m:val="x"', 'm:chr m:val="WRONG"'),
    );
  });

  it("routes a PowerBase over an undOvr symbol to the under/over structure", () => {
    // `PowerBase#to_omml_without_math_tag` opens on
    // `parameter_one&.omml_tag_name == "undOvr"` (power_base.rb:39-43), which
    // the generated `OMML_SYMBOL_TAG_NAMES` answers for the 8 symbols that
    // override it. `TernaryFunction#underover` then renders an `Overset` of
    // base and superscript, wrapped in an `Underset` over the subscript only
    // when the subscript is truthy. Both arms measured on the oracle.
    const limPr = (name: string): readonly string[] => [
      `  <m:${name}Pr>`,
      "    <m:ctrlPr>",
      "      <w:rPr>",
      '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
      "        <w:i/>",
      "      </w:rPr>",
      "    </m:ctrlPr>",
      `  </m:${name}Pr>`,
    ];
    const powerBase = (subscript: NodeParameter | undefined): TernaryFunctionNode =>
      new TernaryFunctionNode({
        name: "PowerBase",
        parameterOne: new SymbolNode({ id: "Sum" }),
        parameterThree: symbol("n"),
        ...(subscript === undefined ? {} : { parameterTwo: subscript }),
      });

    expect(toOmmlWithoutMathTag(powerBase(undefined))).toBe(
      xml(
        "<m:limUpp>",
        ...limPr("limUpp"),
        "  <m:e>",
        "    <m:r>",
        "      <m:t>&#x2211;</m:t>",
        "    </m:r>",
        "  </m:e>",
        "  <m:lim>",
        "    <m:r>",
        "      <m:t>n</m:t>",
        "    </m:r>",
        "  </m:lim>",
        "</m:limUpp>",
      ),
    );

    expect(toOmmlWithoutMathTag(powerBase(symbol("i")))).toBe(
      xml(
        "<m:limLow>",
        ...limPr("limLow"),
        "  <m:e>",
        "    <m:limUpp>",
        ...limPr("limUpp").map((line) => `    ${line}`),
        "      <m:e>",
        "        <m:r>",
        "          <m:t>&#x2211;</m:t>",
        "        </m:r>",
        "      </m:e>",
        "      <m:lim>",
        "        <m:r>",
        "          <m:t>n</m:t>",
        "        </m:r>",
        "      </m:lim>",
        "    </m:limUpp>",
        "  </m:e>",
        "  <m:lim>",
        "    <m:r>",
        "      <m:t>i</m:t>",
        "    </m:r>",
        "  </m:lim>",
        "</m:limLow>",
      ),
    );
  });
});

describe("OMML wrappers slice", () => {
  const radicalXml = (value = "x"): string =>
    xml(
      "<m:rad>",
      "  <m:radPr>",
      '    <m:degHide m:val="on"/>',
      "    <m:ctrlPr>",
      "      <w:rPr>",
      '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
      "        <w:i/>",
      "      </w:rPr>",
      "    </m:ctrlPr>",
      "  </m:radPr>",
      "  <m:deg/>",
      "  <m:e>",
      "    <m:r>",
      `      <m:t>${value}</m:t>`,
      "    </m:r>",
      "  </m:e>",
      "</m:rad>",
    );

  const fontStyleXml = (sty: string | null, scr: string | null, value = "x"): string =>
    xml(
      "<m:r>",
      "  <m:rPr>",
      ...(scr === null ? [] : [`    <m:scr m:val="${scr}"/>`]),
      ...(sty === null ? [] : [`    <m:sty m:val="${sty}"/>`]),
      "  </m:rPr>",
      ...(value === "" ? [] : [`  <m:t>${value}</m:t>`]),
      "</m:r>",
    );

  const phantomXml = (properties: readonly string[] = [], value = "x"): string =>
    xml(
      "<m:phant>",
      ...(properties.length === 0
        ? []
        : ["  <m:phantPr>", ...properties.map((property) => `    ${property}`), "  </m:phantPr>"]),
      "  <m:e>",
      "    <m:r>",
      `      <m:t>${value}</m:t>`,
      "    </m:r>",
      "  </m:e>",
      "</m:phant>",
    );

  const replaceIndentedRun = (wrapper: string, replacement: string): string =>
    wrapper.replace(
      ["    <m:r>", "      <m:t>x</m:t>", "    </m:r>"].join("\n"),
      replacement
        .trimEnd()
        .split("\n")
        .map((line) => `    ${line}`)
        .join("\n"),
    );

  const canonicalCases = [
    ["sqrt", new SqrtNode({ options: {}, parameterOne: symbol() }), radicalXml()],
    [
      "color",
      new ColorNode({ options: {}, parameterOne: symbol("red"), parameterTwo: symbol() }),
      RUN_X,
    ],
    [
      "fontStyle",
      new FontStyleNode({ parameterOne: symbol(), parameterTwo: "ignored-family" }),
      fontStyleXml("p", null),
    ],
    ["mpadded", new MpaddedNode({ options: {}, parameterOne: symbol() }), phantomXml()],
    ["linebreak", new LinebreakNode({ attributes: {}, parameterOne: symbol() }), RUN_X],
  ] as const;

  it.each(canonicalCases)(
    "pins %s direct and insertion bytes at both displaystyle values",
    (_kind, node, expected) => {
      expectAtBothDisplayStyles(node, expected);
      expect(toOmmlWithoutMathTag(node)).toBe(expected);
    },
  );

  it.each([
    [
      "sqrt",
      new SqrtNode({ options: {}, parameterOne: new SymbolNode({ id: "Plus", value: "x" }) }),
      radicalXml(),
    ],
    [
      "color",
      new ColorNode({
        options: {},
        parameterOne: new SymbolNode({ id: "Plus", value: "x" }),
        parameterTwo: new SymbolNode({ id: "Plus", value: "x" }),
      }),
      RUN_X,
    ],
    [
      "fontStyle",
      new FontStyleNode({
        parameterOne: new SymbolNode({ id: "Plus", value: "x" }),
        parameterTwo: "ignored-family",
      }),
      fontStyleXml("p", null),
    ],
    [
      "mpadded",
      new MpaddedNode({
        options: {},
        parameterOne: new SymbolNode({ id: "Plus", value: "x" }),
      }),
      phantomXml(),
    ],
    [
      "linebreak",
      new LinebreakNode({
        attributes: {},
        parameterOne: new SymbolNode({ id: "Plus", value: "x" }),
      }),
      RUN_X,
    ],
  ])("pins %s's named-symbol insertion value", (_kind, node, expected) => {
    expectAtBothDisplayStyles(node as MathNode, expected as string);
  });

  it.each([
    ["Bold", "b", null],
    ["BoldFraktur", "b", "fraktur"],
    ["BoldItalic", "bi", null],
    ["BoldSansSerif", "b", "sans-serif"],
    ["BoldScript", "b", "script"],
    ["DoubleStruck", null, "double-struck"],
    ["Fraktur", "p", "fraktur"],
    ["Italic", "i", null],
    ["Monospace", null, "monospace"],
    ["Normal", "p", null],
    ["SansSerif", "p", "sans-serif"],
    ["SansSerifBoldItalic", "bi", "sans-serif"],
    ["SansSerifItalic", "i", "sans-serif"],
    ["Script", "p", "script"],
  ] as const)("pins FontStyle::%s without deriving its values from the name", (name, sty, scr) => {
    expectAtBothDisplayStyles(
      new FontStyleNode({ name, parameterOne: symbol() }),
      fontStyleXml(sty, scr),
    );
  });

  it("recursively injects font style into structural children", () => {
    for (const [displaystyle, limUpp, sSup] of [
      [true, 1, 0],
      [false, 0, 1],
    ] as const) {
      const rendered = toOmml(
        new FormulaNode({
          displaystyle,
          value: [new FontStyleNode({ name: "Bold", parameterOne: nestedOverset() })],
        }),
      );
      expect(rendered.match(/<m:sty m:val="b"\/>/g)?.length ?? 0).toBe(2);
      expect({
        limUpp: rendered.match(/<m:limUpp>/g)?.length ?? 0,
        sSup: rendered.match(/<m:sSup>/g)?.length ?? 0,
      }).toEqual({ limUpp, sSup });
    }
  });

  it.each([
    ["sqrt", true, 1, 0],
    ["sqrt", false, 0, 1],
    ["color", true, 1, 0],
    ["color", false, 0, 1],
    ["fontStyle", true, 1, 0],
    ["fontStyle", false, 0, 1],
    ["mpadded", true, 1, 0],
    ["mpadded", false, 0, 1],
    ["linebreak", true, 1, 0],
    ["linebreak", false, 0, 1],
  ] as const)(
    "pins %s's nested display context at Formula displaystyle=%s",
    (kind, displaystyle, limUpp, sSup) => {
      const rendered = toOmml(
        new FormulaNode({ displaystyle, value: [nestedSlice4Containers[kind]()] }),
      );
      expect({
        limUpp: rendered.match(/<m:limUpp>/g)?.length ?? 0,
        sSup: rendered.match(/<m:sSup>/g)?.length ?? 0,
      }).toEqual({ limUpp, sSup });
    },
  );

  it("reads only Mpadded's measured node options", () => {
    expectDirectAndInsertion(
      new SqrtNode({ options: { accent: true }, parameterOne: symbol() }),
      radicalXml(),
    );
    expectDirectAndInsertion(
      new ColorNode({
        options: { backgroundcolor: true },
        parameterOne: symbol("red"),
        parameterTwo: symbol(),
      }),
      RUN_X,
    );
    expectDirectAndInsertion(
      new LinebreakNode({ attributes: { linebreakstyle: "after" }, parameterOne: symbol() }),
      RUN_X,
    );
    expectDirectAndInsertion(
      new MpaddedNode({
        options: { height: "1", depth: "2px", width: "auto" },
        parameterOne: symbol(),
      }),
      phantomXml(),
    );
    expectDirectAndInsertion(
      new MpaddedNode({
        options: { height: "0", depth: "0px", width: "-0" },
        parameterOne: symbol(),
      }),
      phantomXml(['<zeroAsc m:val="on"/>', '<zeroDesc m:val="on"/>', '<zeroWid m:val="on"/>']),
    );
    expectDirectAndInsertion(
      new MpaddedNode({ options: { arbitrary: "0" }, parameterOne: symbol() }),
      phantomXml(),
    );
    expectDirectAndInsertion(
      new MpaddedNode({ options: { height: "0", depth: "2" }, parameterOne: symbol() }),
      phantomXml(['<zeroAsc m:val="on"/>']),
    );
    expectDirectAndInsertion(
      new MpaddedNode({ options: { arbitrary: "1" }, parameterOne: symbol() }),
      phantomXml(),
    );
    expectDirectAndInsertion(
      new MpaddedNode({ options: { height: "0", arbitrary: "0" }, parameterOne: symbol() }),
      phantomXml(['<zeroAsc m:val="on"/>']),
    );
    expectDirectAndInsertion(
      new MpaddedNode({
        options: { "01": "1", "-1": "1", "4294967295": "1" },
        parameterOne: symbol(),
      }),
      phantomXml(),
    );
    expectDirectAndInsertion(
      new MpaddedNode({
        options: { arbitrary: 0, phantom: true },
        parameterOne: symbol(),
      }),
      phantomXml(),
    );
  });

  it("pins Color's arbitrary node option, call option, and nested Formula child", () => {
    const arbitraryNodeOption = new ColorNode({
      options: { arbitrary: true },
      parameterOne: symbol("red"),
      parameterTwo: symbol(),
    });
    expectDirectAndInsertion(arbitraryNodeOption, RUN_X);
    expectDirectAndInsertion(
      new ColorNode({
        options: { "1": true },
        parameterOne: symbol("red"),
        parameterTwo: symbol(),
      }),
      RUN_X,
    );
    // The node's own `options` hash is arbitrary data, and stays pinned above.
    // A CALL option is a different thing — a render keyword — and one this
    // renderer does not accept is refused by name now rather than ignored.
    expect(() =>
      toOmmlWithoutMathTag(arbitraryNodeOption, { arbitrary: "read-me" } as never),
    ).toThrow(/unknown option "arbitrary"/);
    expectDirectAndInsertion(
      new ColorNode({
        options: {},
        parameterOne: symbol("red"),
        parameterTwo: new FormulaNode({ value: [symbol()] }),
      }),
      RUN_X,
    );
  });

  it("pins deterministic empty and list-valued cases", () => {
    expectDirectAndInsertion(new SqrtNode({ options: {} }), radicalXml("&#8203;"));
    expectDirectAndInsertion(new FontStyleNode(), fontStyleXml("p", null, ""));
    expectDirectAndInsertion(new MpaddedNode({ options: {} }), phantomXml([], "&#8203;"));
    expectDirectAndInsertion(new LinebreakNode({ attributes: {} }), "");
    expectDirectAndInsertion(
      new SqrtNode({ options: {}, parameterOne: [symbol(), symbol()] }),
      replaceIndentedRun(radicalXml(), RUN_X + RUN_X),
    );
    expectDirectAndInsertion(
      new MpaddedNode({ options: {}, parameterOne: [symbol(), symbol()] }),
      replaceIndentedRun(phantomXml(), RUN_X + RUN_X),
    );
  });

  it("emits no break element on the public default path", () => {
    const before = new FormulaNode({
      value: [symbol(), new LinebreakNode({ attributes: {}, parameterOne: symbol() }), symbol()],
    });
    expect(toOmml(before)).toBe(publicFragment(RUN_X + RUN_X + RUN_X));

    const empty = new FormulaNode({
      value: [symbol(), new LinebreakNode({ attributes: {} }), symbol()],
    });
    expect(toOmml(empty)).toBe(publicFragment(RUN_X + RUN_X));
  });

  it("pins each measured refusal's complete RenderError contract", () => {
    expectRefusal(() => toOmmlWithoutMathTag(new SqrtNode({ options: {}, parameterOne: "x" })), {
      kind: "sqrt",
      message:
        'sqrt.parameterOne: cannot insert the bare string "x" — the gem raises NoMethodError here',
    });
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new ColorNode({ options: {}, parameterOne: symbol(), parameterTwo: null }),
        ),
      {
        kind: "color",
        message: "color.parameterTwo: cannot insert nil — the gem raises NoMethodError here",
      },
    );
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new ColorNode({ options: {}, parameterOne: symbol(), parameterTwo: "x" }),
        ),
      {
        kind: "color",
        message:
          'color.parameterTwo: cannot insert the bare string "x" — the gem raises NoMethodError here',
      },
    );
    expectRefusal(
      () => toOmmlWithoutMathTag(new FontStyleNode({ name: "Bold", parameterOne: [symbol()] })),
      {
        kind: "fontStyle",
        message:
          "fontStyle.parameterOne: cannot apply font style to a list — the gem raises NoMethodError here",
      },
    );
    expectRefusal(
      () => toOmmlWithoutMathTag(new FontStyleNode({ name: "Unknown", parameterOne: symbol() })),
      {
        kind: "fontStyle",
        message: 'FontStyle alias "Unknown" has not been measured for OMML',
      },
    );
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(new MpaddedNode({ options: { height: 0 }, parameterOne: symbol() })),
      {
        kind: "mpadded",
        message:
          "mpadded.options.height: holds a number — the gem sends match? to a metric's value and raises NoMethodError here",
      },
    );
    expectRefusal(
      () => toOmmlWithoutMathTag(new LinebreakNode({ attributes: {}, parameterOne: "x" })),
      {
        kind: "linebreak",
        message:
          'linebreak.parameterOne: cannot insert the bare string "x" — the gem raises NoMethodError here',
      },
    );
  });
});

describe("OMML renderer boundary", () => {
  class CustomOptions {}

  it.each([
    ["Date", new Date(0)],
    ["Map", new Map([["displayStyle", false]])],
    ["Set", new Set(["displayStyle"])],
    ["class", new CustomOptions()],
  ])("rejects a %s instance instead of silently treating it as options", (_label, options) => {
    const name = options.constructor.name;
    const message = `options: expected a plain options object, found a ${name} instance`;
    expectRefusal(() => toOmml(new FormulaNode({ value: [symbol()] }), options as never), {
      kind: "formula",
      message,
    });
    expectRefusal(() => toOmmlWithoutMathTag(symbol(), options as never), {
      kind: "symbol",
      message,
    });
  });

  it("accepts a plain options object from another JavaScript realm", () => {
    // What this pins is the REALM check: an object built in another context
    // has that context's Object.prototype, and must still count as a plain
    // options object. It carries no keys, because key validity is a separate
    // check now and an unknown one would refuse before the realm ever mattered.
    const options = runInNewContext("({})") as Record<string, unknown>;
    expect(toOmml(new FormulaNode({ value: [symbol()] }), options as never)).toBe(PUBLIC_X);
    expect(toOmmlWithoutMathTag(symbol(), options as never)).toBe("x");
  });

  it("refuses an unknown key on an options object from another JavaScript realm", () => {
    // The realm's own object still reaches the key check, rather than passing
    // because its prototype came from elsewhere.
    const options = runInNewContext("({ arbitrary: true })") as Record<string, unknown>;
    expect(() => toOmml(new FormulaNode({ value: [symbol()] }), options as never)).toThrow(
      /unknown option "arbitrary"/,
    );
  });

  it("accepts UnitsML options on both OMML entry points", () => {
    const node = new FormulaNode({ value: [symbol()] });
    expect(toOmml(node, { unitsml: {} })).toBe(toOmml(node));
    expect(toOmmlWithoutMathTag(symbol(), { unitsml: {} })).toBe("x");
  });

  it.each([
    [
      "displayStyle",
      { displayStyle: false },
      'The "displayStyle" feature of to_omml is deferred (TODO.plan/deferred.md): the per-node entry takes no display-style keyword; the gem passes it positionally',
    ],
    [
      "splitOnLinebreak",
      { splitOnLinebreak: true },
      'The "splitOnLinebreak" feature of to_omml is deferred (TODO.plan/deferred.md): line splitting belongs to the formula-level toOmml; the per-node entry has none',
    ],
  ] as const)(
    "the per-node entry refuses %s by name; toOmml implements it",
    (_name, options, message) => {
      expectRefusal(() => toOmmlWithoutMathTag(symbol(), options as never), {
        kind: "symbol",
        message,
      });
      expect(toOmml(new FormulaNode({ value: [symbol()] }), options as never)).toBe(PUBLIC_X);
    },
  );

  it("treats explicitly undefined optional keys as absent", () => {
    const options = {
      displayStyle: undefined,
      formatter: undefined,
      splitOnLinebreak: undefined,
      unitsml: undefined,
    } as never;
    expect(toOmml(new FormulaNode({ value: [symbol()] }), options)).toBe(PUBLIC_X);
    expect(toOmmlWithoutMathTag(symbol(), options)).toBe("x");
  });

  it("rejects an unknown kind in shape validation before total dispatch", () => {
    expectRefusal(() => toOmmlWithoutMathTag({ kind: "not-a-kind" } as unknown as MathNode), {
      kind: "not-a-kind",
      message: 'node: unknown node kind "not-a-kind"',
    });
  });

  it("refuses a non-Formula public root", () => {
    expectRefusal(() => toOmml(symbol()), {
      kind: "symbol",
      message: 'to_omml is defined on Formula and its subclasses only — received "symbol"',
    });
  });

  // `Vec` and `Menclose` are chosen deliberately: both are real aliases the
  // census records (`Math::Function::Vec`, `Math::Function::Menclose`), and
  // both OWN a `to_omml_without_math_tag` — measured on the oracle at
  // `00c52783` by reading the method's `owner` for all 48 unary and 14 binary
  // aliases (the 15 base names answer `UnaryFunction`; `Vec` is not one of
  // them). So this pins the refusal for a class the gem really renders
  // differently, not for a name the gem has never heard of.
  it("refuses unmeasured carrier aliases instead of transforming their names", () => {
    expectRefusal(
      () => toOmmlWithoutMathTag(new UnaryFunctionNode({ name: "Vec", parameterOne: symbol() })),
      {
        kind: "unaryFunction",
        message: 'UnaryFunction alias "Vec" has not been measured for OMML in this slice',
      },
    );
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new BinaryFunctionNode({
            // Every real binary alias renders here now (`Semantics` last);
            // a name no class carries stands for the next one.
            name: "Nosuch",
            parameterOne: symbol(),
            parameterTwo: symbol(),
          }),
        ),
      {
        kind: "binaryFunction",
        message: 'BinaryFunction alias "Nosuch" has not been measured for OMML in this slice',
      },
    );
    expectRefusal(
      () =>
        toOmmlWithoutMathTag(
          new BinaryFunctionNode({
            name: "Overset",
            parameterOne: symbol(),
            parameterTwo: symbol(),
          }),
        ),
      {
        kind: "binaryFunction",
        message: 'BinaryFunction alias "Overset" has not been measured for OMML in this slice',
      },
    );
    expectRefusal(
      () => toOmmlWithoutMathTag(new FormulaNode({ name: "Mstyle", value: [symbol()] })),
      {
        kind: "formula",
        message: 'Formula alias "Mstyle" has not been measured for OMML in this slice',
      },
    );
  });
});

/**
 * Parity pins for the degenerate shapes the conformance corpus never builds:
 * ragged tables, control characters inside `Text`, the `Nary` operator
 * attribute, `hide_function_name`, and a Ruby-`false` parameter slot.
 *
 * Every expected string below is the oracle's own answer at `00c52783`,
 * captured by building the identical tree in Ruby and dumping it — the probe
 * and its raw output live with the task notes. None of these shapes appears in
 * the corpus, which is why the renderer was wrong on all five and green.
 */

const cellTd = (value: string): BinaryFunctionNode =>
  new BinaryFunctionNode({ name: "Td", parameterOne: [symbol(value)] });

const cellTr = (...values: readonly string[]): UnaryFunctionNode =>
  new UnaryFunctionNode({ name: "Tr", parameterOne: values.map(cellTd) });

const cellTable = (rows: readonly UnaryFunctionNode[]): TableNode =>
  new TableNode({
    closeParen: symbol("]"),
    openParen: symbol("["),
    options: {},
    value: rows,
  });

/** `[1] / [2, 3]` — one cell then two. `m:count` follows the FIRST row. */
const RAGGED_1_2_X = xml(
  "<m:d>",
  "  <m:dPr>",
  '    <m:begChr m:val="["/>',
  '    <m:endChr m:val="]"/>',
  '    <m:sepChr m:val=""/>',
  "    <m:grow/>",
  "  </m:dPr>",
  "  <m:e>",
  "    <m:m>",
  "      <m:mPr>",
  "        <m:mcs>",
  "          <m:mc>",
  "            <m:mcPr>",
  '              <m:count m:val="1"/>',
  '              <m:mcJc m:val="center"/>',
  "            </m:mcPr>",
  "          </m:mc>",
  "        </m:mcs>",
  "        <m:ctrlPr>",
  "          <w:rPr>",
  '            <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "            <w:i/>",
  "          </w:rPr>",
  "        </m:ctrlPr>",
  "      </m:mPr>",
  "      <m:e>",
  "        <m:r>",
  "          <m:t>1</m:t>",
  "        </m:r>",
  "      </m:e>",
  "      <m:mr>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>2</m:t>",
  "          </m:r>",
  "        </m:e>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>3</m:t>",
  "          </m:r>",
  "        </m:e>",
  "      </m:mr>",
  "    </m:m>",
  "  </m:e>",
  "</m:d>",
);

/** `[1, 2] / [3]` — the ragged row is the LAST one, and `m:count` is 2. */
const RAGGED_2_1_X = xml(
  "<m:d>",
  "  <m:dPr>",
  '    <m:begChr m:val="["/>',
  '    <m:endChr m:val="]"/>',
  '    <m:sepChr m:val=""/>',
  "    <m:grow/>",
  "  </m:dPr>",
  "  <m:e>",
  "    <m:m>",
  "      <m:mPr>",
  "        <m:mcs>",
  "          <m:mc>",
  "            <m:mcPr>",
  '              <m:count m:val="2"/>',
  '              <m:mcJc m:val="center"/>',
  "            </m:mcPr>",
  "          </m:mc>",
  "        </m:mcs>",
  "        <m:ctrlPr>",
  "          <w:rPr>",
  '            <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "            <w:i/>",
  "          </w:rPr>",
  "        </m:ctrlPr>",
  "      </m:mPr>",
  "      <m:mr>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>1</m:t>",
  "          </m:r>",
  "        </m:e>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>2</m:t>",
  "          </m:r>",
  "        </m:e>",
  "      </m:mr>",
  "      <m:e>",
  "        <m:r>",
  "          <m:t>3</m:t>",
  "        </m:r>",
  "      </m:e>",
  "    </m:m>",
  "  </m:e>",
  "</m:d>",
);

/** `[1] / [2, 3] / [4, 5, 6]` — three different widths in one matrix. */
const RAGGED_1_2_3_X = xml(
  "<m:d>",
  "  <m:dPr>",
  '    <m:begChr m:val="["/>',
  '    <m:endChr m:val="]"/>',
  '    <m:sepChr m:val=""/>',
  "    <m:grow/>",
  "  </m:dPr>",
  "  <m:e>",
  "    <m:m>",
  "      <m:mPr>",
  "        <m:mcs>",
  "          <m:mc>",
  "            <m:mcPr>",
  '              <m:count m:val="1"/>',
  '              <m:mcJc m:val="center"/>',
  "            </m:mcPr>",
  "          </m:mc>",
  "        </m:mcs>",
  "        <m:ctrlPr>",
  "          <w:rPr>",
  '            <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "            <w:i/>",
  "          </w:rPr>",
  "        </m:ctrlPr>",
  "      </m:mPr>",
  "      <m:e>",
  "        <m:r>",
  "          <m:t>1</m:t>",
  "        </m:r>",
  "      </m:e>",
  "      <m:mr>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>2</m:t>",
  "          </m:r>",
  "        </m:e>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>3</m:t>",
  "          </m:r>",
  "        </m:e>",
  "      </m:mr>",
  "      <m:mr>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>4</m:t>",
  "          </m:r>",
  "        </m:e>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>5</m:t>",
  "          </m:r>",
  "        </m:e>",
  "        <m:e>",
  "          <m:r>",
  "            <m:t>6</m:t>",
  "          </m:r>",
  "        </m:e>",
  "      </m:mr>",
  "    </m:m>",
  "  </m:e>",
  "</m:d>",
);

const SINGLE_CELL_ROW_X = xml("<m:e>", "  <m:r>", "    <m:t>1</m:t>", "  </m:r>", "</m:e>");
const EMPTY_ROW_X = xml("<m:mr/>");

/**
 * `Table#single_td_table` (table.rb:286-296), the branch `single_table?`
 * picks when EVERY row holds exactly one cell. Each expected string is the
 * oracle's own answer at `00c52783` for the identical tree.
 *
 * The `m:eqArr` carries no `m:count` and no `m:mcJc` — the column bookkeeping
 * `m:m` needs does not exist here — and a one-cell `Tr` contributes its bare
 * `<m:e>` rather than the `m:mr` a wider row would.
 */
const eqArr = (...cells: readonly string[]): string =>
  xml(
    "<m:d>",
    "  <m:dPr>",
    '    <m:begChr m:val="["/>',
    '    <m:endChr m:val="]"/>',
    '    <m:sepChr m:val=""/>',
    "    <m:grow/>",
    "  </m:dPr>",
    "  <m:e>",
    "    <m:eqArr>",
    "      <m:eqArrPr>",
    "        <m:ctrlPr>",
    "          <w:rPr>",
    '            <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
    "            <w:i/>",
    "          </w:rPr>",
    "        </m:ctrlPr>",
    "      </m:eqArrPr>",
    ...cells.flatMap((cell) => [
      "      <m:e>",
      "        <m:r>",
      `          <m:t>${cell}</m:t>`,
      "        </m:r>",
      "      </m:e>",
    ]),
    "    </m:eqArr>",
    "  </m:e>",
    "</m:d>",
  );

const EQ_ARR_1_X = eqArr("1");
const EQ_ARR_1_2_X = eqArr("1", "2");
const EQ_ARR_EMPTY_X = eqArr();

describe("OMML ragged tables", () => {
  it("renders a matrix when only the first row is single-celled", () => {
    expect(toOmmlWithoutMathTag(cellTable([cellTr("1"), cellTr("2", "3")]))).toBe(RAGGED_1_2_X);
  });

  it("renders a matrix when a later row is single-celled", () => {
    expect(toOmmlWithoutMathTag(cellTable([cellTr("1", "2"), cellTr("3")]))).toBe(RAGGED_2_1_X);
  });

  it("renders three different row widths in one matrix", () => {
    expect(
      toOmmlWithoutMathTag(cellTable([cellTr("1"), cellTr("2", "3"), cellTr("4", "5", "6")])),
    ).toBe(RAGGED_1_2_3_X);
  });

  it("drops the m:mr wrapper for a one-cell row and keeps it for an empty one", () => {
    expect(toOmmlWithoutMathTag(cellTr("1"))).toBe(SINGLE_CELL_ROW_X);
    expect(toOmmlWithoutMathTag(new UnaryFunctionNode({ name: "Tr", parameterOne: [] }))).toBe(
      EMPTY_ROW_X,
    );
  });

  it("renders eqArr when EVERY row is single-celled", () => {
    expect(toOmmlWithoutMathTag(cellTable([cellTr("1")]))).toBe(EQ_ARR_1_X);
    expect(toOmmlWithoutMathTag(cellTable([cellTr("1"), cellTr("2")]))).toBe(EQ_ARR_1_2_X);
  });

  // A row-less table is the same gem path, not a separate one: `[].all?` is
  // true, so `single_table?` holds and `Table.new([])` renders an `m:eqArr`
  // carrying only its `m:eqArrPr` — measured on the oracle at `00c52783`.
  it("renders an eqArr with only its properties for a table with no rows at all", () => {
    expect(toOmmlWithoutMathTag(cellTable([]))).toBe(EQ_ARR_EMPTY_X);
  });
});

/**
 * The function carriers: the `UnaryFunction` and `BinaryFunction` aliases whose
 * OMML shape the slice measured, and the branch each one turns on.
 *
 * Which aliases belong here is not a judgment call. Measured on the pinned
 * oracle `00c52783` over all 48 unary and 14 binary classes the census records
 * as aliasing those two carriers, reading
 * `instance_method(:to_omml_without_math_tag).owner` for each (exit 0): 15
 * unary and 3 binary classes inherit the base method, and the rest own one.
 * `src/render/unary-function/omml.ts` and `src/render/binary-function/omml.ts`
 * carry that split; these pins carry the bytes, each captured by building the
 * identical tree in Ruby and dumping it at `indent: 2`.
 */
const FUNC_SIN_X = xml(
  "<m:func>",
  "  <m:funcPr>",
  "    <m:ctrlPr>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "        <w:i/>",
  "      </w:rPr>",
  "    </m:ctrlPr>",
  "  </m:funcPr>",
  "  <m:fName>",
  "    <m:r>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "      </w:rPr>",
  "      <m:t>sin</m:t>",
  "    </m:r>",
  "  </m:fName>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "</m:func>",
);
const FUNC_COS_X = FUNC_SIN_X.replace("<m:t>sin</m:t>", "<m:t>cos</m:t>");
const LABEL_SIN_X = xml("<m:r>", "  <m:t>sin</m:t>", "</m:r>");
const LABEL_ARCCOS_X = xml("<m:r>", "  <m:t>arccos</m:t>", "</m:r>");
const HIDDEN_SIN_X = xml("<m:r>", "  <m:t>x</m:t>", "</m:r>");

const LEFT_ROUND_X = xml("<m:r>", "  <m:t>(</m:t>", "</m:r>");
const RIGHT_ROUND_X = xml("<m:r>", "  <m:t>)</m:t>", "</m:r>");
const LEFT_EMPTY_X = xml("<m:r/>");
const LEFT_BRACE_X = xml("<m:r>", "  <m:t>\\{</m:t>", "</m:r>");

const MOD_X = xml(
  "<m:r>",
  "  <m:t>a</m:t>",
  "</m:r>",
  "<m:r>",
  "  <m:rPr>",
  '    <m:sty m:val="p"/>',
  "  </m:rPr>",
  "  <m:t>mod</m:t>",
  "</m:r>",
  "<m:r>",
  "  <m:t>b</m:t>",
  "</m:r>",
);
const MOD_LABEL_ONLY_X = xml(
  "<m:r>",
  "  <m:rPr>",
  '    <m:sty m:val="p"/>',
  "  </m:rPr>",
  "  <m:t>mod</m:t>",
  "</m:r>",
);
const MOD_HIDDEN_X = xml("<m:r>", "  <m:t>a</m:t>", "</m:r>", "<m:r>", "  <m:t>b</m:t>", "</m:r>");

const ROOT_X = xml(
  "<m:rad>",
  "  <m:radPr>",
  '    <m:degHide m:val="off"/>',
  "  </m:radPr>",
  "  <m:deg>",
  "    <m:r>",
  "      <m:t>a</m:t>",
  "    </m:r>",
  "  </m:deg>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>b</m:t>",
  "    </m:r>",
  "  </m:e>",
  "</m:rad>",
);

const LOG_X = xml(
  "<m:sSubSup>",
  "  <m:sSubSupPr>",
  "    <m:ctrlPr>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "        <w:i/>",
  "      </w:rPr>",
  "    </m:ctrlPr>",
  "  </m:sSubSupPr>",
  "  <m:e>",
  "    <m:r>",
  "      <m:rPr>",
  '        <m:sty m:val="p"/>',
  "      </m:rPr>",
  "      <m:t>log</m:t>",
  "    </m:r>",
  "  </m:e>",
  "  <m:sub>",
  "    <m:r>",
  "      <m:t>a</m:t>",
  "    </m:r>",
  "  </m:sub>",
  "  <m:sup>",
  "    <m:r>",
  "      <m:t>b</m:t>",
  "    </m:r>",
  "  </m:sup>",
  "</m:sSubSup>",
);
const LOG_HIDDEN_X = LOG_X.replace(
  [
    "  <m:e>",
    "    <m:r>",
    "      <m:rPr>",
    '        <m:sty m:val="p"/>',
    "      </m:rPr>",
    "      <m:t>log</m:t>",
    "    </m:r>",
    "  </m:e>",
  ].join("\n"),
  "  <m:e/>",
);
const LOG_LABEL_ONLY_X = xml("<m:r>", "  <m:t>log</m:t>", "</m:r>");

const LIM_DISPLAY_X = xml(
  "<m:limLow>",
  "  <m:limLowPr>",
  "    <m:ctrlPr>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "        <w:i/>",
  "      </w:rPr>",
  "    </m:ctrlPr>",
  "  </m:limLowPr>",
  "  <m:e>",
  "    <m:limUpp>",
  "      <m:limUppPr>",
  "        <m:ctrlPr>",
  "          <w:rPr>",
  '            <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "            <w:i/>",
  "          </w:rPr>",
  "        </m:ctrlPr>",
  "      </m:limUppPr>",
  "      <m:e>",
  "        <m:r>",
  "          <m:t>lim</m:t>",
  "        </m:r>",
  "      </m:e>",
  "      <m:lim>",
  "        <m:r>",
  "          <m:t>b</m:t>",
  "        </m:r>",
  "      </m:lim>",
  "    </m:limUpp>",
  "  </m:e>",
  "  <m:lim>",
  "    <m:r>",
  "      <m:t>a</m:t>",
  "    </m:r>",
  "  </m:lim>",
  "</m:limLow>",
);
const LIM_INLINE_X = LOG_X.replace(
  [
    "    <m:r>",
    "      <m:rPr>",
    '        <m:sty m:val="p"/>',
    "      </m:rPr>",
    "      <m:t>log</m:t>",
    "    </m:r>",
  ].join("\n"),
  ["    <m:r>", "      <m:t>lim</m:t>", "    </m:r>"].join("\n"),
);
const LIM_LABEL_ONLY_X = xml("<m:r>", "  <m:t>lim</m:t>", "</m:r>");

const BINARY_CARRIER_EMPTY_X = xml("<m:r/>");

/** One `to_omml` document around a `to_omml_without_math_tag` fragment. */
const document = (fragment: string): string =>
  xml(
    ROOT_OPEN,
    "  <m:oMath>",
    ...fragment
      .trimEnd()
      .split("\n")
      .map((line) => `    ${line}`),
    "  </m:oMath>",
    "</m:oMathPara>",
  );

const unary = (name: string, parameterOne: unknown, hideFunctionName?: boolean) =>
  new UnaryFunctionNode({ name, parameterOne: parameterOne as never, hideFunctionName });
const binary = (
  name: string,
  parameterOne: unknown,
  parameterTwo: unknown,
  hideFunctionName?: boolean,
) =>
  new BinaryFunctionNode({
    name,
    parameterOne: parameterOne as never,
    parameterTwo: parameterTwo as never,
    hideFunctionName,
  });

describe("OMML UnaryFunction base aliases", () => {
  it("labels the m:fName run with the alias's own class_name", () => {
    expect(toOmmlWithoutMathTag(unary("Sin", symbol()))).toBe(FUNC_SIN_X);
    expect(toOmmlWithoutMathTag(unary("Cos", symbol()))).toBe(FUNC_COS_X);
  });

  // `return r_element(class_name, rpr_tag: false) unless parameter_one` runs
  // BEFORE the hide_function_name branch, so the flag cannot reach it.
  it("answers the bare label for a Ruby-falsy slot, flag or no flag", () => {
    expect(toOmmlWithoutMathTag(unary("Sin", null))).toBe(LABEL_SIN_X);
    expect(toOmmlWithoutMathTag(unary("Sin", false))).toBe(LABEL_SIN_X);
    expect(toOmmlWithoutMathTag(unary("Sin", null, true))).toBe(LABEL_SIN_X);
    expect(toOmmlWithoutMathTag(unary("Arccos", null))).toBe(LABEL_ARCCOS_X);
  });

  it("drops the whole m:func wrapper when hide_function_name is set", () => {
    expect(toOmmlWithoutMathTag(unary("Sin", symbol()))).toBe(FUNC_SIN_X);
    expect(toOmmlWithoutMathTag(unary("Sin", symbol(), true))).toBe(HIDDEN_SIN_X);
  });

  // An empty Array is TRUTHY in Ruby, so it does not take the bare-label arm;
  // `omml_value` then maps it to nothing and the `m:e` closes empty.
  it("keeps the wrapper for an empty list and compacts a filled one", () => {
    expect(toOmmlWithoutMathTag(unary("Sin", []))).toBe(
      FUNC_SIN_X.replace(
        ["  <m:e>", "    <m:r>", "      <m:t>x</m:t>", "    </m:r>", "  </m:e>"].join("\n"),
        "  <m:e/>",
      ),
    );
    expect(toOmmlWithoutMathTag(unary("Sin", [symbol("x"), null]))).toBe(FUNC_SIN_X);
  });
});

describe("OMML Left and Right delimiters", () => {
  it("writes the stored string straight into m:t", () => {
    expect(toOmmlWithoutMathTag(unary("Left", "("))).toBe(LEFT_ROUND_X);
    expect(toOmmlWithoutMathTag(unary("Right", ")"))).toBe(RIGHT_ROUND_X);
  });

  // `to_mathml` and `to_latex` route through `left_paren`, which rewrites
  // `\{` to `{`. `to_omml_without_math_tag` does not call it — measured.
  it("does not apply the left_paren rewrite the MathML and LaTeX arms use", () => {
    expect(toOmmlWithoutMathTag(unary("Left", "\\{"))).toBe(LEFT_BRACE_X);
  });

  it("drops the m:t entirely for a Ruby-falsy slot, and keeps it for the empty string", () => {
    expect(toOmmlWithoutMathTag(unary("Left", null))).toBe(LEFT_EMPTY_X);
    expect(toOmmlWithoutMathTag(unary("Left", false))).toBe(LEFT_EMPTY_X);
    expect(toOmmlWithoutMathTag(unary("Left", ""))).toBe(xml("<m:r>", "  <m:t></m:t>", "</m:r>"));
  });

  it("ignores hide_function_name, which this method never reads", () => {
    expect(toOmmlWithoutMathTag(unary("Left", "(", true))).toBe(LEFT_ROUND_X);
  });

  it("refuses a non-string slot, which the gem cannot append to m:t", () => {
    expectRefusal(() => toOmmlWithoutMathTag(unary("Left", symbol())), {
      kind: "unaryFunction",
      message:
        "left.parameterOne: is an object, and the gem appends it straight to <m:t> — " +
        "only a string answers the engine's xml_nodes there, so anything else raises NoMethodError",
    });
    expectRefusal(() => toOmmlWithoutMathTag(unary("Right", 0)), {
      kind: "unaryFunction",
      message:
        "right.parameterOne: is a number, and the gem appends it straight to <m:t> — " +
        "only a string answers the engine's xml_nodes there, so anything else raises NoMethodError",
    });
  });
});

describe("OMML BinaryFunction aliases", () => {
  it("renders Mod as three flat runs, only the label styled", () => {
    expect(toOmmlWithoutMathTag(binary("Mod", symbol("a"), symbol("b")))).toBe(MOD_X);
  });

  it("keeps the Mod label when both operands are Ruby-falsy, and drops it when hidden", () => {
    expect(toOmmlWithoutMathTag(binary("Mod", null, null))).toBe(MOD_LABEL_ONLY_X);
    expect(toOmmlWithoutMathTag(binary("Mod", false, false))).toBe(MOD_LABEL_ONLY_X);
    expect(toOmmlWithoutMathTag(binary("Mod", symbol("a"), symbol("b"), true))).toBe(MOD_HIDDEN_X);
  });

  it("renders Root with a degHide-only radPr, degree first", () => {
    expect(toOmmlWithoutMathTag(binary("Root", symbol("a"), symbol("b")))).toBe(ROOT_X);
  });

  it("renders Log as sSubSup, and empties its m:e when hidden", () => {
    expect(toOmmlWithoutMathTag(binary("Log", symbol("a"), symbol("b")))).toBe(LOG_X);
    expect(toOmmlWithoutMathTag(binary("Log", symbol("a"), symbol("b"), true))).toBe(LOG_HIDDEN_X);
    expect(toOmmlWithoutMathTag(binary("Log", null, null))).toBe(LOG_LABEL_ONLY_X);
  });

  // `Log` and `Lim` carry the same two slots and split on display style
  // differently: `Log`'s tree does not consult it at all, `Lim`'s switches
  // between the limit tree and `PowerBase`'s script tree.
  it("switches Lim on display style where Log ignores it", () => {
    const lim = () => binary("Lim", symbol("a"), symbol("b"));
    const log = () => binary("Log", symbol("a"), symbol("b"));
    expect(toOmml(new FormulaNode({ value: [lim()] }))).toBe(document(LIM_DISPLAY_X));
    expect(toOmml(new FormulaNode({ displaystyle: false, value: [lim()] }))).toBe(
      document(LIM_INLINE_X),
    );
    expect(toOmml(new FormulaNode({ value: [log()] }))).toBe(document(LOG_X));
    expect(toOmml(new FormulaNode({ displaystyle: false, value: [log()] }))).toBe(document(LOG_X));
    expect(toOmmlWithoutMathTag(binary("Lim", null, null))).toBe(LIM_LABEL_ONLY_X);
  });

  it("renders the aliases that inherit the base carrier's own shape", () => {
    for (const name of ["Arg", "Mlabeledtr", "BinaryFunction"]) {
      expect(toOmmlWithoutMathTag(binary(name, symbol(), symbol())), name).toBe(BINARY_X);
      expect(toOmmlWithoutMathTag(binary(name, null, null)), name).toBe(BINARY_CARRIER_EMPTY_X);
    }
  });

  // plurimath#505 (`intent.rb:38-42`): the intent string is metadata, so only
  // the content is written; measured on plurimath 2967dcc4, `Intent.new(x, x)`
  // gives the content's one run and `Intent.new(nil, nil)` gives `[]`.
  it("writes only Intent's content", () => {
    expect(toOmmlWithoutMathTag(binary("Intent", symbol(), symbol()))).toBe(RUN_X);
    expect(toOmmlWithoutMathTag(binary("Intent", null, null))).toBe("");
  });
});

/**
 * `<m:t>` bodies for every C0 control, the space (which becomes NBSP before
 * encoding) and DEL. Measured one codepoint at a time; the lowercase,
 * UNPADDED spelling is `HTMLEntities`', and is what distinguishes this layer
 * from Ox's four-digit `&#x000b;`.
 */
const CONTROL_TEXT_BODIES: readonly (readonly [string, number, string])[] = [
  ["U+0000", 0x00, "&#x0;"],
  ["U+0001", 0x01, "&#x1;"],
  ["U+0002", 0x02, "&#x2;"],
  ["U+0003", 0x03, "&#x3;"],
  ["U+0004", 0x04, "&#x4;"],
  ["U+0005", 0x05, "&#x5;"],
  ["U+0006", 0x06, "&#x6;"],
  ["U+0007", 0x07, "&#x7;"],
  ["U+0008", 0x08, "&#x8;"],
  ["U+0009", 0x09, "&#x9;"],
  ["U+000A", 0x0a, "&#xa;"],
  ["U+000B", 0x0b, "&#xb;"],
  ["U+000C", 0x0c, "&#xc;"],
  ["U+000D", 0x0d, "&#xd;"],
  ["U+000E", 0x0e, "&#xe;"],
  ["U+000F", 0x0f, "&#xf;"],
  ["U+0010", 0x10, "&#x10;"],
  ["U+0011", 0x11, "&#x11;"],
  ["U+0012", 0x12, "&#x12;"],
  ["U+0013", 0x13, "&#x13;"],
  ["U+0014", 0x14, "&#x14;"],
  ["U+0015", 0x15, "&#x15;"],
  ["U+0016", 0x16, "&#x16;"],
  ["U+0017", 0x17, "&#x17;"],
  ["U+0018", 0x18, "&#x18;"],
  ["U+0019", 0x19, "&#x19;"],
  ["U+001A", 0x1a, "&#x1a;"],
  ["U+001B", 0x1b, "&#x1b;"],
  ["U+001C", 0x1c, "&#x1c;"],
  ["U+001D", 0x1d, "&#x1d;"],
  ["U+001E", 0x1e, "&#x1e;"],
  ["U+001F", 0x1f, "&#x1f;"],
  ["U+0020", 0x20, "&#xa0;"],
  ["U+007F", 0x7f, "&#x7f;"],
];

describe("OMML Text control-character encoding", () => {
  it.each(CONTROL_TEXT_BODIES)("encodes %s as its own hex reference", (_label, codepoint, body) => {
    expect(
      toOmmlWithoutMathTag(new TextNode({ parameterOne: String.fromCodePoint(codepoint) })),
    ).toBe(textRun(body));
  });

  it("leaves printable ASCII alone apart from the five basic entities", () => {
    expect(
      toOmmlWithoutMathTag(new TextNode({ parameterOne: "~!#$%()*+,-./0:;=?@[\\]^_`{|}" })),
    ).toBe(textRun("~!#$%()*+,-./0:;=?@[\\]^_`{|}"));
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: ">" }))).toBe(textRun("&#x3e;"));
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: "&#x20;" }))).toBe(textRun(" "));
  });

  it("encodes an astral character from its own codepoint", () => {
    expect(toOmmlWithoutMathTag(new TextNode({ parameterOne: "\u{1D400}" }))).toBe(
      textRun("&#x1d400;"),
    );
  });

  it("carries a control character through a parsed formula", () => {
    expect(toOmml(parseAsciimath(`text(a${String.fromCodePoint(1)}b)`))).toBe(
      publicText("a&#x1;b"),
    );
    expect(toOmml(parseAsciimath(`"a${String.fromCodePoint(0x7f)}b"`))).toBe(
      publicText("a&#x7f;b"),
    );
  });

  it("refuses a lone-surrogate entity, where the gem raises RangeError", () => {
    expectRefusal(() => toOmmlWithoutMathTag(new TextNode({ parameterOne: "x&#xd800;y" })), {
      kind: "text",
      message:
        "text.parameterOne: the entities here name a code point UTF-8 cannot hold — " +
        "the gem raises RangeError here (invalid codepoint 0xD800 in UTF-8)",
    });
  });
});

const NARY_INTEGRAL_X = xml(
  "<m:nary>",
  "  <m:naryPr>",
  '    <m:limLoc m:val="subSup"/>',
  "    <m:ctrlPr>",
  "      <w:rPr>",
  '        <w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>',
  "        <w:i/>",
  "      </w:rPr>",
  "    </m:ctrlPr>",
  "  </m:naryPr>",
  "  <m:sub>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:sub>",
  "  <m:sup>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:sup>",
  "  <m:e>",
  "    <m:r>",
  "      <m:t>x</m:t>",
  "    </m:r>",
  "  </m:e>",
  "</m:nary>",
);

const naryOperator = (value: string | null): NaryNode =>
  new NaryNode({
    options: {},
    parameterOne: value === null ? null : symbol(value),
    parameterTwo: symbol(),
    parameterThree: symbol(),
    parameterFour: symbol(),
  });

describe("OMML Nary operator attribute", () => {
  it.each(["∫", "&#x222b;", "&#x222B;"])("suppresses m:chr for the integral %s", (value) => {
    expect(toOmmlWithoutMathTag(naryOperator(value))).toBe(NARY_INTEGRAL_X);
  });

  it.each(["∑", "&#x2211;"])("writes the decoded character for %s", (value) => {
    expect(toOmmlWithoutMathTag(naryOperator(value))).toBe(
      NARY_X.replace('m:chr m:val="x"', 'm:chr m:val="∑"'),
    );
  });

  it("keeps the empty m:chr for a nil operator", () => {
    expect(toOmmlWithoutMathTag(naryOperator(null))).toBe(
      NARY_X.replace('m:chr m:val="x"', 'm:chr m:val=""'),
    );
  });
});

describe("OMML UnaryFunction hide_function_name", () => {
  const carrier = (hideFunctionName?: boolean): UnaryFunctionNode =>
    new UnaryFunctionNode({ name: "UnaryFunction", parameterOne: symbol(), hideFunctionName });

  it("drops the whole m:func wrapper when the flag is set", () => {
    expect(toOmmlWithoutMathTag(carrier(true))).toBe(RUN_X);
  });

  it("keeps the wrapper when the flag is false or unset", () => {
    expect(toOmmlWithoutMathTag(carrier(false))).toBe(UNARY_X);
    expect(toOmmlWithoutMathTag(carrier())).toBe(UNARY_X);
  });
});

describe("OMML Ruby-false parameter slots", () => {
  const RubyFalse = false as unknown as NodeParameter;
  const falseSlotCases: readonly {
    readonly den: readonly string[];
    readonly name: string;
    readonly num: readonly string[];
    readonly parameterOne: NodeParameter;
    readonly parameterTwo: NodeParameter;
  }[] = [
    {
      den: ["x"],
      name: "parameterOne",
      num: ["&#8203;"],
      parameterOne: RubyFalse,
      parameterTwo: symbol(),
    },
    {
      den: ["&#8203;"],
      name: "parameterTwo",
      num: ["x"],
      parameterOne: symbol(),
      parameterTwo: RubyFalse,
    },
    {
      den: ["&#8203;"],
      name: "both slots",
      num: ["&#8203;"],
      parameterOne: RubyFalse,
      parameterTwo: RubyFalse,
    },
  ];

  it.each(falseSlotCases)("renders a Frac whose $name is false", (fixture) => {
    expect(
      toOmmlWithoutMathTag(
        new FracNode({
          parameterOne: fixture.parameterOne,
          parameterTwo: fixture.parameterTwo,
        }),
      ),
    ).toBe(
      structuralContractXml("f", [
        ["num", fixture.num],
        ["den", fixture.den],
      ]),
    );
  });

  it("renders a Nary whose limits are false, with no subHide or supHide", () => {
    expect(
      toOmmlWithoutMathTag(
        new NaryNode({
          options: {},
          parameterOne: symbol(),
          parameterTwo: RubyFalse,
          parameterThree: RubyFalse,
          parameterFour: RubyFalse,
        }),
      ),
    ).toBe(naryContractXml([["&#8203;"], ["&#8203;"], ["&#8203;"]], [symbol(), symbol()]));
  });
});

describe("inputs that defeat the walk itself", () => {
  it("a Text value spelling an unpaired surrogate as a numeric entity refuses by name, not as too-deep", () => {
    // The bug this test was written for: `render/text/omml.ts` calls
    // `htmlEntityToUnicode` directly rather than through this format's
    // `decodeEntities` wrapper, so `UndecodableEntityError` (core/nodes.ts,
    // itself a `RangeError` subclass) reached `atBoundary`'s catch unwrapped.
    // A bare `instanceof RangeError` there could not tell that refusal apart
    // from genuine engine stack exhaustion. Seen red without the fix: this
    // case raised "node: the tree nests too deep for the OMML walk's call
    // stack" instead of naming the entity decode failure.
    const formula = new FormulaNode({ value: [new TextNode({ parameterOne: "x&#xd800;y" })] });
    let failure: string | null = null;
    try {
      toOmml(formula);
    } catch (error) {
      expect(error).toBeInstanceOf(RenderError);
      failure = (error as RenderError).message;
    }
    expect(failure).not.toBeNull();
    expect(failure).toContain("invalid codepoint 0xD800");
    expect(failure).not.toContain("nests too deep");
  });

  it("does not relabel an unrelated RangeError as stack exhaustion", () => {
    // Mirrors `test/adversarial/adversarial-inputs.spec.ts`'s guard test of
    // the same name for the PARSE side, and the matching test on the other
    // four renderers.
    let reads = 0;
    const node = {
      kind: "number",
      get value(): string {
        reads += 1;
        if (reads > 1) throw new RangeError("sentinel, nothing to do with recursion");
        return "1";
      },
    };
    let failure: string | null = null;
    try {
      toOmmlWithoutMathTag(node as never);
    } catch (error) {
      expect(error).toBeInstanceOf(RenderError);
      failure = (error as RenderError).message;
    }
    expect(failure).not.toBeNull();
    expect(failure).toContain("sentinel, nothing to do with recursion");
    expect(failure).not.toContain("nests too deep");
  });
});
