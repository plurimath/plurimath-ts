/**
 * Per-format wiring for `render-parity.spec.ts` and `degenerate-slots.spec.ts`.
 *
 * Everything here is a PIN, not a knob. Each table names the exact subjects the
 * two specs expect to see, so a change in either direction — a case that starts
 * rendering, one that stops, a kind the generator sweeps that this file cannot
 * build — fails in a test that names it. The earlier version pinned two integers
 * instead, and equal-sized swaps (one case regressed, one improved) passed.
 */
import * as C from "../../../src/core/index";
import { InvalidUncertaintyError, uncertaintyProblem } from "../../../src/core/uncertainty";
import { toHtml } from "../../../src/formats/html/renderer";
import { validateUnitsml } from "../../../src/unitsml/index";

export const FORMAT = "html";
export const RENDER = (node: never): string =>
  toHtml(new C.FormulaNode({ value: [node] }) as never);

/**
 * Cases where the port deliberately differs from the gem, keyed by corpus id.
 * Each must have an entry in TODO.plan/deferred.md.
 *
 * `portOutput` is the port's EXACT bytes today. Asserting only "not the gem's
 * bytes" accepted any corruption at all — a renderer that returned the empty
 * string, or the wrong node's render, satisfied it. Pinned both ways: if the
 * port's own output moves, or if it starts matching the gem, this fails and the
 * entry is revisited.
 */
export const KNOWN_DIVERGENCES: Readonly<
  Record<string, { readonly reason: string; readonly portOutput: string }>
> = {};

/**
 * Corpus cases the gem renders and this port refuses — the HTML slice's gap,
 * enumerated rather than counted.
 *
 * A count let a regression and an improvement cancel out, and named neither. An
 * id here that renders, or one absent from here that refuses, fails in that
 * case's own test. Shrinking this list is the work; each removal belongs to the
 * commit that earns it.
 *
 * **Empty, and every entry earned its way out.** The seventeen it held waited
 * on SEVEN carrier aliases the HTML slice had not measured — `Power` (9 cases),
 * `Mod` (3), and `Lim`, `Log`, `Root`, `PowerBase` and `Cos` at one each, which
 * is 9 + 3 + 5 = 17. All seven are measured now, in
 * `src/render/{binary,ternary,unary}-function/html.ts`, and each of the
 * seventeen cases produces the gem's exact bytes.
 *
 * The table stays so a future refusal must be named. The six MathML Text
 * cases now match through the HTML format's Ruby-generated token lookup.
 */
export const PORT_REFUSES: ReadonlySet<string> = new Set();

/**
 * How many of the gem-renderable corpus cases the port renders today.
 *
 * Derived from `PORT_REFUSES`, and cross-checked against it by the spec: the
 * two disagree only when one was edited without the other.
 *
 * All 673 gem-renderable fixture cases now match (the nine left-right cases
 * render at plurimath 2967dcc4), including the six MathML
 * Text cases formerly pinned in PORT_REFUSES. Native UnitsML expansion also
 * replaces the former text-unitsml-valid fallback divergence.
 */
export const RENDERED_BASELINE = 673;

/**
 * What fills a slot that is NOT the one being swept, by the slot's declared
 * type. Mirrors `FILLERS` in the generator; the spec pins the type list per
 * sweep entry, so a builder that fills a sequence slot with a bare node fails
 * in a test that names the entry rather than as a byte mismatch further down.
 */
export type SlotFiller = "node" | "number" | "sequence" | "string";

const sym = () => new C.SymbolNode({ value: "a" });
const FILL: Readonly<Record<SlotFiller, () => unknown>> = {
  node: () => sym(),
  sequence: () => [sym()],
  number: () => new C.NumberNode({ value: "1" }),
  string: () => "a",
};

const at = (slot: number, value: unknown, slots: readonly SlotFiller[]): unknown[] => {
  const args: unknown[] = slots.map((type) => FILL[type]());
  args[slot] = value === undefined ? sym() : value;
  return args;
};

/** One sweep entry: which renderer it exercises, and how to build its node. */
export interface DegenerateKind {
  /** The `src/render/<kind>/html.ts` this entry exercises. */
  readonly renderKind: C.NodeKind;
  /** The concrete Ruby class the generator instantiated, fully qualified. */
  readonly rubyClass: string;
  /** Positional slots, by filler type. Must equal the generator's list. */
  readonly slots: readonly SlotFiller[];
  readonly build: (slot: number, value: unknown) => C.MathNode;
}

/**
 * Sweep id -> the renderer it covers, the Ruby class it mirrors, its slot
 * shape, and a builder placing `value` in `slot`. Mirrors the `SWEEP` table in
 * `scripts/probe-degenerate-slots.rb`, and the spec REQUIRES the two to agree
 * entry for entry — on `renderKind`, on `rubyClass`, and on `slots`.
 *
 * **Every landed HTML renderer must appear as some entry's `renderKind`.** The
 * spec reads the `src/render` inventory itself and fails naming any renderer no
 * entry covers. Before that check existed both tables were hand lists holding
 * 20 of the 38 landed renderers, and `renderMpadded` could be replaced
 * wholesale by `__BROKEN_MPADDED_HTML__` with both parity specs green at
 * 319/319.
 *
 * More than one entry may name the same renderer where the Ruby side reaches it
 * through several classes with different constructors, and with different HTML:
 * `binaryFunction` is swept as both `power` (`<i>`/`<sup>`, from `power.rb`'s
 * own `to_html`) and `td` (one `<td>` around a list), `unaryFunction` as both
 * `sin` and `tr`.
 *
 * A kind absent here used to be skipped silently. `power` was in the generator
 * and not here, so its 14 rows ran, asserted nothing, and reported green — the
 * "every kind × slot" claim in the spec header was false for 14 of 196 rows.
 * The slot shape is carried here rather than hidden in each closure so this
 * file, which no generator writes, independently determines the size and shape
 * of the expected matrix: a truncated fixture cannot agree with it.
 */
export const NODE_FOR: Readonly<Record<string, DegenerateKind>> = {
  uncertainty: {
    renderKind: "uncertainty",
    rubyClass: "Plurimath::Math::Function::Uncertainty",
    slots: ["number", "number"],
    build: (s, v) => {
      const [value, magnitude] = at(s, v, ["number", "number"]);
      const node = new C.UncertaintyNode({ value, category: "standard", magnitude } as never);
      // Ruby validates in its constructor; the port's node is permissive and
      // carries the same checks in `uncertaintyProblem`.
      const problem = uncertaintyProblem(node);
      if (problem !== null) throw new InvalidUncertaintyError(problem);
      return node;
    },
  },
  unitsml: {
    renderKind: "unitsml",
    rubyClass: "Plurimath::Math::Function::Unitsml",
    slots: ["string"],
    build: (s, v) => {
      const [text] = at(s, v, ["string"]);
      // Ruby eagerly validates in its constructor. Core stays format-blind,
      // so this adapter exercises the equivalent native leaf parse boundary.
      if (text !== null && text !== undefined && text !== false) validateUnitsml(text as string);
      return new C.UnitsmlNode({ text } as never);
    },
  },
  frac: {
    renderKind: "frac",
    rubyClass: "Plurimath::Math::Function::Frac",
    slots: ["node", "node"],
    build: (s, v) => {
      const [a, b] = at(s, v, ["node", "node"]);
      return new C.FracNode({ parameterOne: a, parameterTwo: b } as never);
    },
  },
  base: {
    renderKind: "base",
    rubyClass: "Plurimath::Math::Function::Base",
    slots: ["node", "node"],
    build: (s, v) => {
      const [a, b] = at(s, v, ["node", "node"]);
      return new C.BaseNode({ parameterOne: a, parameterTwo: b } as never);
    },
  },
  /**
   * Ruby's `Math::Function::Power` is one of the 14 aliased binary functions the
   * port carries as `BinaryFunctionNode` plus the class basename (nodes.ts §
   * BinaryFunctionNode), so there is no `PowerNode` to reach for.
   */
  power: {
    renderKind: "binaryFunction",
    rubyClass: "Plurimath::Math::Function::Power",
    slots: ["node", "node"],
    build: (s, v) => {
      const [a, b] = at(s, v, ["node", "node"]);
      return new C.BinaryFunctionNode({
        name: "Power",
        parameterOne: a,
        parameterTwo: b,
      } as never);
    },
  },
  /** `Td` is the one binary alias whose HTML is a tag of its own, not slot wrappers. */
  td: {
    renderKind: "binaryFunction",
    rubyClass: "Plurimath::Math::Function::Td",
    slots: ["sequence", "node"],
    build: (s, v) => {
      const [a, b] = at(s, v, ["sequence", "node"]);
      return new C.BinaryFunctionNode({
        name: "Td",
        parameterOne: a,
        parameterTwo: b,
      } as never);
    },
  },
  nary: {
    renderKind: "nary",
    rubyClass: "Plurimath::Math::Function::Nary",
    slots: ["node", "node", "node", "node"],
    build: (s, v) => {
      const [a, b, c, d] = at(s, v, ["node", "node", "node", "node"]);
      return new C.NaryNode({
        parameterOne: a,
        parameterTwo: b,
        parameterThree: c,
        parameterFour: d,
      } as never);
    },
  },
  obrace: {
    renderKind: "obrace",
    rubyClass: "Plurimath::Math::Function::Obrace",
    slots: ["node"],
    build: (s, v) =>
      new C.ObraceNode({ parameterOne: at(s, v, ["node"])[0], attributes: {} } as never),
  },
  ubrace: {
    renderKind: "ubrace",
    rubyClass: "Plurimath::Math::Function::Ubrace",
    slots: ["node"],
    build: (s, v) =>
      new C.UbraceNode({ parameterOne: at(s, v, ["node"])[0], attributes: {} } as never),
  },
  bar: {
    renderKind: "bar",
    rubyClass: "Plurimath::Math::Function::Bar",
    slots: ["node"],
    build: (s, v) =>
      new C.BarNode({ parameterOne: at(s, v, ["node"])[0], attributes: {} } as never),
  },
  hat: {
    renderKind: "hat",
    rubyClass: "Plurimath::Math::Function::Hat",
    slots: ["node"],
    build: (s, v) =>
      new C.HatNode({ parameterOne: at(s, v, ["node"])[0], attributes: {} } as never),
  },
  dot: {
    renderKind: "dot",
    rubyClass: "Plurimath::Math::Function::Dot",
    slots: ["node"],
    build: (s, v) =>
      new C.DotNode({ parameterOne: at(s, v, ["node"])[0], attributes: {} } as never),
  },
  ddot: {
    renderKind: "ddot",
    rubyClass: "Plurimath::Math::Function::Ddot",
    slots: ["node"],
    build: (s, v) =>
      new C.DdotNode({ parameterOne: at(s, v, ["node"])[0], attributes: {} } as never),
  },
  tilde: {
    renderKind: "tilde",
    rubyClass: "Plurimath::Math::Function::Tilde",
    slots: ["node"],
    build: (s, v) =>
      new C.TildeNode({ parameterOne: at(s, v, ["node"])[0], attributes: {} } as never),
  },
  vec: {
    renderKind: "vec",
    rubyClass: "Plurimath::Math::Function::Vec",
    slots: ["node"],
    build: (s, v) =>
      new C.VecNode({ parameterOne: at(s, v, ["node"])[0], attributes: {} } as never),
  },
  ul: {
    renderKind: "ul",
    rubyClass: "Plurimath::Math::Function::Ul",
    slots: ["node"],
    build: (s, v) => new C.UlNode({ parameterOne: at(s, v, ["node"])[0], attributes: {} } as never),
  },
  abs: {
    renderKind: "abs",
    rubyClass: "Plurimath::Math::Function::Abs",
    slots: ["node"],
    build: (s, v) => new C.AbsNode({ parameterOne: at(s, v, ["node"])[0] } as never),
  },
  ceil: {
    renderKind: "ceil",
    rubyClass: "Plurimath::Math::Function::Ceil",
    slots: ["node"],
    build: (s, v) => new C.CeilNode({ parameterOne: at(s, v, ["node"])[0] } as never),
  },
  floor: {
    renderKind: "floor",
    rubyClass: "Plurimath::Math::Function::Floor",
    slots: ["node"],
    build: (s, v) => new C.FloorNode({ parameterOne: at(s, v, ["node"])[0] } as never),
  },
  norm: {
    renderKind: "norm",
    rubyClass: "Plurimath::Math::Function::Norm",
    slots: ["node"],
    build: (s, v) => new C.NormNode({ parameterOne: at(s, v, ["node"])[0] } as never),
  },
  sqrt: {
    renderKind: "sqrt",
    rubyClass: "Plurimath::Math::Function::Sqrt",
    slots: ["node"],
    build: (s, v) => new C.SqrtNode({ parameterOne: at(s, v, ["node"])[0] } as never),
  },
  overset: {
    renderKind: "overset",
    rubyClass: "Plurimath::Math::Function::Overset",
    slots: ["node", "node"],
    build: (s, v) => {
      const [a, b] = at(s, v, ["node", "node"]);
      return new C.OversetNode({ parameterOne: a, parameterTwo: b, options: {} } as never);
    },
  },
  underset: {
    renderKind: "underset",
    rubyClass: "Plurimath::Math::Function::Underset",
    slots: ["node", "node"],
    build: (s, v) => {
      const [a, b] = at(s, v, ["node", "node"]);
      return new C.UndersetNode({ parameterOne: a, parameterTwo: b, options: {} } as never);
    },
  },
  color: {
    renderKind: "color",
    rubyClass: "Plurimath::Math::Function::Color",
    slots: ["node", "node"],
    build: (s, v) => {
      const [a, b] = at(s, v, ["node", "node"]);
      return new C.ColorNode({ parameterOne: a, parameterTwo: b } as never);
    },
  },
  fenced: {
    renderKind: "fenced",
    rubyClass: "Plurimath::Math::Function::Fenced",
    slots: ["node", "node", "node"],
    build: (s, v) => {
      const [a, b, c] = at(s, v, ["node", "node", "node"]);
      return new C.FencedNode({
        parameterOne: a,
        parameterTwo: b,
        parameterThree: c,
      } as never);
    },
  },
  /**
   * `Math::Function::FontStyle` itself, with no alias basename — the bare
   * carrier's `nil` defaults, which is what `FontStyle.new(a, b)` builds.
   */
  fontStyle: {
    renderKind: "fontStyle",
    rubyClass: "Plurimath::Math::Function::FontStyle",
    slots: ["node", "node"],
    build: (s, v) => {
      const [a, b] = at(s, v, ["node", "node"]);
      return new C.FontStyleNode({ parameterOne: a, parameterTwo: b } as never);
    },
  },
  formula: {
    renderKind: "formula",
    rubyClass: "Plurimath::Math::Formula",
    slots: ["sequence"],
    build: (s, v) => new C.FormulaNode({ value: at(s, v, ["sequence"])[0] } as never),
  },
  int: {
    renderKind: "int",
    rubyClass: "Plurimath::Math::Function::Int",
    slots: ["node", "node", "node"],
    build: (s, v) => {
      const [a, b, c] = at(s, v, ["node", "node", "node"]);
      return new C.IntNode({ parameterOne: a, parameterTwo: b, parameterThree: c } as never);
    },
  },
  linebreak: {
    renderKind: "linebreak",
    rubyClass: "Plurimath::Math::Function::Linebreak",
    slots: ["node"],
    build: (s, v) =>
      new C.LinebreakNode({ parameterOne: at(s, v, ["node"])[0], attributes: {} } as never),
  },
  mpadded: {
    renderKind: "mpadded",
    rubyClass: "Plurimath::Math::Function::Mpadded",
    slots: ["node"],
    build: (s, v) => new C.MpaddedNode({ parameterOne: at(s, v, ["node"])[0] } as never),
  },
  mspace: {
    renderKind: "mspace",
    rubyClass: "Plurimath::Math::Function::Mspace",
    slots: ["string", "string", "string"],
    build: (s, v) => {
      const [width, height, depth] = at(s, v, ["string", "string", "string"]);
      return new C.MspaceNode({ width, height, depth } as never);
    },
  },
  mrow: {
    renderKind: "mrow",
    rubyClass: "Plurimath::Math::Formula::Mrow",
    slots: ["sequence"],
    build: (s, v) => new C.MrowNode({ value: at(s, v, ["sequence"])[0] } as never),
  },
  number: {
    renderKind: "number",
    rubyClass: "Plurimath::Math::Number",
    slots: ["string"],
    build: (s, v) => new C.NumberNode({ value: at(s, v, ["string"])[0] } as never),
  },
  oint: {
    renderKind: "oint",
    rubyClass: "Plurimath::Math::Function::Oint",
    slots: ["node", "node", "node"],
    build: (s, v) => {
      const [a, b, c] = at(s, v, ["node", "node", "node"]);
      return new C.OintNode({ parameterOne: a, parameterTwo: b, parameterThree: c } as never);
    },
  },
  overleftrightarrow: {
    renderKind: "overleftrightarrow",
    rubyClass: "Plurimath::Math::Function::Overleftrightarrow",
    slots: ["node"],
    build: (s, v) =>
      new C.OverleftrightarrowNode({
        parameterOne: at(s, v, ["node"])[0],
        attributes: {},
      } as never),
  },
  prod: {
    renderKind: "prod",
    rubyClass: "Plurimath::Math::Function::Prod",
    slots: ["node", "node", "node"],
    build: (s, v) => {
      const [a, b, c] = at(s, v, ["node", "node", "node"]);
      return new C.ProdNode({ parameterOne: a, parameterTwo: b, parameterThree: c } as never);
    },
  },
  sum: {
    renderKind: "sum",
    rubyClass: "Plurimath::Math::Function::Sum",
    slots: ["node", "node", "node"],
    build: (s, v) => {
      const [a, b, c] = at(s, v, ["node", "node", "node"]);
      return new C.SumNode({ parameterOne: a, parameterTwo: b, parameterThree: c } as never);
    },
  },
  symbol: {
    renderKind: "symbol",
    rubyClass: "Plurimath::Math::Symbols::Symbol",
    slots: ["string"],
    build: (s, v) => new C.SymbolNode({ value: at(s, v, ["string"])[0] } as never),
  },
  table: {
    renderKind: "table",
    rubyClass: "Plurimath::Math::Function::Table",
    slots: ["sequence", "node", "node"],
    build: (s, v) => {
      const [a, b, c] = at(s, v, ["sequence", "node", "node"]);
      return new C.TableNode({
        value: a,
        openParen: b,
        closeParen: c,
        options: {},
      } as never);
    },
  },
  sin: {
    renderKind: "unaryFunction",
    rubyClass: "Plurimath::Math::Function::Sin",
    slots: ["node"],
    build: (s, v) =>
      new C.UnaryFunctionNode({ name: "Sin", parameterOne: at(s, v, ["node"])[0] } as never),
  },
  tr: {
    renderKind: "unaryFunction",
    rubyClass: "Plurimath::Math::Function::Tr",
    slots: ["sequence"],
    build: (s, v) =>
      new C.UnaryFunctionNode({ name: "Tr", parameterOne: at(s, v, ["sequence"])[0] } as never),
  },
  powerBase: {
    renderKind: "ternaryFunction",
    rubyClass: "Plurimath::Math::Function::PowerBase",
    slots: ["node", "node", "node"],
    build: (s, v) => {
      const [a, b, c] = at(s, v, ["node", "node", "node"]);
      return new C.TernaryFunctionNode({
        name: "PowerBase",
        parameterOne: a,
        parameterTwo: b,
        parameterThree: c,
      } as never);
    },
  },
  text: {
    renderKind: "text",
    rubyClass: "Plurimath::Math::Function::Text",
    slots: ["string"],
    build: (s, v) => new C.TextNode({ parameterOne: at(s, v, ["string"])[0] } as never),
  },
};

/**
 * Degenerate rows the gem RENDERS and this port refuses with `RenderError`,
 * keyed `id[slot]=value` and valued with WHY. The same shape as `PORT_REFUSES`,
 * for the swept matrix. Shrinking this list is the work; each removal belongs to
 * the commit that earns it, and none of them is a decision to diverge.
 *
 * The `power` six were the whole list while the sweep covered 20 of the 38
 * landed HTML renderers. Extending it to all 38 added twelve more, in three
 * groups, every one a slot the corpus never constructs.
 *
 * The `power` six and the `powerBase` nine are gone: both aliases are measured
 * now, and every one of those fifteen rows reproduces the gem's own bytes from
 * this fixture.
 *
 * Three more closed by making the port byte-exact, each measured on the pinned
 * oracle `00c52783` with bytes that do not depend on the parent.
 * `td[0]=nil`: `Td#initialize`'s `Array()` makes nil `[]`, and the gem renders
 * `<td></td>` alone and `<table><tr><td></td></tr></table>` inside a `Table`,
 * as for `[]`; `BinaryFunctionNode` now coerces it too. `number[0]=zero` (`0`)
 * and `number[0]=empty-array` (`[]`), the same alone, inside a `Frac` and
 * inside an `Mrow`: `Number#to_html`'s `to_s`, which `renderNumber` now
 * answers for a list and a finite number. One row is left, and it stays: the
 * gem's own bytes for it are not reproducible.
 */
export const DEGENERATE_REFUSES: Readonly<Record<string, string>> = {
  // Measured: `Number.new(Symbols::Symbol.new("a")).to_html` interpolates the
  // node's default `Object#to_s`, `#<Plurimath::Math::Symbols::Symbol:0x…>`,
  // and the probe's two builds of the cell spelled two different addresses
  // (`stable: false` in the fixture). No port can reproduce a heap address, so
  // `interpolatedValue` refuses an object.
  "number[0]=node":
    "the gem renders #<Plurimath::Math::Symbols::Symbol:0x…>, a per-object heap address; the port refuses unreproducible bytes",
};

/**
 * Degenerate rows the gem REFUSES and this port renders, pinned with the port's
 * exact bytes — the same both-ways pin `KNOWN_DIVERGENCES` uses for the corpus.
 * If the port's output moves, or it starts refusing, the row fails and the entry
 * is revisited.
 *
 * This is the dangerous direction: the port inventing confident, plausible,
 * WRONG bytes for a tree the gem will not render. Every other departure named in
 * this file is the port refusing, which is loud and safe; this one is silent.
 *
 * **Empty, and kept empty.** The table stays so a row that starts inventing has
 * somewhere to be named — the sweep sends it here by name — and so that emptying
 * it again is a visible unit of work.
 *
 * It held three rows, all one root cause. `assignedSequence` spread its
 * argument, and `[...""]` is `[]`, so `Formula.new("")`, `Mrow.new("")` and
 * `Table.new("")` rendered `""`, `""` and `"<table></table>"` where the gem
 * raises `ParseError` on all three: Ruby's `Formula#initialize` wraps a
 * non-Array as `[value]` and then cannot render the string it wrapped, and
 * `Table#initialize` stores the string untouched and cannot render that either.
 * `src/core/nodes.ts` no longer spreads — `Formula` and `Mrow` copy an array and
 * wrap anything else whole (Ruby's own
 * `value.is_a?(Array) ? value : [value]`), `Table` copies an array and stores
 * any other carrier untouched (Ruby's own `@value = value`), and each of the
 * three rows reaches the RENDERER and is refused there as `RenderError` naming
 * the slot — which is where the gem's own `NoMethodError` happens.
 */
export const DEGENERATE_PORT_RENDERS: Readonly<
  Record<string, { readonly reason: string; readonly portOutput: string }>
> = {};

/**
 * Rows the port cannot even BUILD: the node constructor throws `TypeError`
 * before any renderer sees the tree. Every row here is a static type error in
 * TypeScript — the sweep gets to it through `as never`, which is what makes
 * hand-built trees a supported use (ARCHITECTURE.md §5) worth probing.
 *
 * **A row here is a CONTRACT BREACH, not a departure.** ARCHITECTURE.md §5 and
 * the `src/core/nodes.ts` module docs both say constructors do not validate: an
 * invalid hand-built tree fails at render with `RenderError`, never a raw
 * `TypeError`. So this table is not a place to record a decision; it is a list
 * of the places the contract is still not kept, and every row is owed a fix.
 *
 * It held thirteen more. `assignedSequence` and `assignedTableSequence` threw
 * from the constructor to stop the `[...value]` spread from inventing bytes
 * (see `DEGENERATE_PORT_RENDERS`). The spread defect is real and stays fixed,
 * but the refusal belonged at render, so both helpers now store the way Ruby
 * stores and the thirteen rows are ordinary sweep rows again — twelve refusing
 * where the gem refuses, and `formula[0]=node` / `mrow[0]=node` now RENDERING
 * the gem's own bytes, because Ruby wraps a bare node as `[node]` and so does
 * this port.
 *
 * The one that remains is `symbolValue`, which predates this branch
 * (`324ad7c`). `Symbols::Symbol#initialize` stores `sym&.to_s`, and Ruby's
 * `to_s` on an arbitrary object cannot be reproduced in JavaScript, so the
 * helper refuses rather than invent a string — at construction, where the
 * contract says it must not. Its gem output is a heap address, so the row is
 * also in `UNSTABLE_OUTPUT` and no byte claim is possible either way.
 */
export const PORT_TYPE_REFUSES: Readonly<Record<string, string>> = {
  "symbol[0]=node": "SymbolNode refuses an object: Ruby's sym&.to_s spelling is not reproducible",
};

/**
 * Rows whose gem output is NOT reproducible, so no byte claim is possible.
 *
 * Both are the same fact: `Symbols::Symbol#initialize` stores `sym&.to_s` and
 * `Number#initialize` stores its argument untouched, so a node in either slot
 * reaches `to_html` as Ruby's default `Object#to_s` — a heap address that
 * differs on every run.
 *
 * The generator PROVES each one rather than trusting this list: it probes every
 * cell twice and sets `stable: false` only where the two probes disagreed. A row
 * named here that probes identically twice fails, and a row that is
 * nondeterministic and not named here fails too. An unstable row can also carry
 * a stricter outcome pin above. Without one, the port must at least reach a
 * CLEAN outcome: bytes or a typed refusal, never an untyped throw.
 */
export const UNSTABLE_OUTPUT: Readonly<Record<string, string>> = {
  "number[0]=node": "Number#to_html interpolates the object, spelling its heap address",
  "symbol[0]=node": "Symbol#initialize stores sym.to_s, which is the object's heap address",
};
