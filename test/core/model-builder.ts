/**
 * Builds a node tree from a corpus `model:` block — the reverse of
 * `normalize`, for the round-trip test only.
 *
 * It is deliberately intolerant: an unknown Ruby class or an unmapped field
 * throws instead of being skipped. That is what stops the round trip from
 * passing vacuously, and it is why a wrong Ruby class name or field name in
 * `NODE_SPECS` fails here rather than cancelling out on both sides.
 *
 * Which implemented class an aliased Ruby class folds into comes from
 * `corpus/census.yaml`, not from `NODE_SPECS`, so the alias mapping has an
 * independent source.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
// Every factory here calls a constructor, so what comes back is an instance
// carrying `equals`, not bare node data. Declaring `MathNode` would widen that
// away and make `.equals` untypeable at the call sites (ARCHITECTURE.md §4).
import type { ConstructedMathNode, NodeKind } from "../../src/core/nodes";
import {
  type AbsInit,
  AbsNode,
  type AnnotationInit,
  AnnotationNode,
  type BarInit,
  BarNode,
  type BaseInit,
  BaseNode,
  type BinaryFunctionInit,
  BinaryFunctionNode,
  type CeilInit,
  CeilNode,
  type ColorInit,
  ColorNode,
  type DdotInit,
  DdotNode,
  type DotInit,
  DotNode,
  type FencedInit,
  FencedNode,
  type FloorInit,
  FloorNode,
  type FontStyleInit,
  FontStyleNode,
  type FormulaInit,
  FormulaNode,
  type FracInit,
  FracNode,
  type HatInit,
  HatNode,
  type IntInit,
  IntNode,
  type LinebreakInit,
  LinebreakNode,
  type MpaddedInit,
  MpaddedNode,
  type MrowInit,
  MrowNode,
  type MspaceInit,
  MspaceNode,
  type NaryInit,
  NaryNode,
  NODE_KINDS,
  type NormInit,
  NormNode,
  type NumberInit,
  NumberNode,
  type ObraceInit,
  ObraceNode,
  type OintInit,
  OintNode,
  type OverleftrightarrowInit,
  OverleftrightarrowNode,
  type OversetInit,
  OversetNode,
  type ProdInit,
  ProdNode,
  type SqrtInit,
  SqrtNode,
  type SumInit,
  SumNode,
  type SymbolInit,
  SymbolNode,
  type TableInit,
  TableNode,
  type TernaryFunctionInit,
  TernaryFunctionNode,
  type TextInit,
  TextNode,
  type TildeInit,
  TildeNode,
  type UbraceInit,
  UbraceNode,
  type UlInit,
  UlNode,
  type UnaryFunctionInit,
  UnaryFunctionNode,
  type UncertaintyInit,
  UncertaintyNode,
  type UndersetInit,
  UndersetNode,
  type UnitsmlInit,
  UnitsmlNode,
  type VecInit,
  VecNode,
} from "../../src/core/nodes";
import { NODE_SPECS } from "../../src/core/normalize";
import { loadPinnedCorpus, PINNED_CORPUS_ROOT, REPO_ROOT, readExclusions } from "./corpus-pin";
import { parseYaml, type YamlValue } from "./corpus-yaml";
import { type CorpusSuccessor, selectFacadeSuccessors } from "./facade-successors";

type Init = Record<string, unknown>;

const FACTORIES: { readonly [K in NodeKind]: (init: Init) => ConstructedMathNode } = {
  annotation: (init) => new AnnotationNode(init as unknown as AnnotationInit),
  abs: (init) => new AbsNode(init as unknown as AbsInit),
  bar: (init) => new BarNode(init as unknown as BarInit),
  base: (init) => new BaseNode(init as unknown as BaseInit),
  binaryFunction: (init) => new BinaryFunctionNode(init as unknown as BinaryFunctionInit),
  ceil: (init) => new CeilNode(init as unknown as CeilInit),
  color: (init) => new ColorNode(init as unknown as ColorInit),
  ddot: (init) => new DdotNode(init as unknown as DdotInit),
  dot: (init) => new DotNode(init as unknown as DotInit),
  fenced: (init) => new FencedNode(init as unknown as FencedInit),
  floor: (init) => new FloorNode(init as unknown as FloorInit),
  fontStyle: (init) => new FontStyleNode(init as unknown as FontStyleInit),
  formula: (init) => new FormulaNode(init as unknown as FormulaInit),
  frac: (init) => new FracNode(init as unknown as FracInit),
  hat: (init) => new HatNode(init as unknown as HatInit),
  int: (init) => new IntNode(init as unknown as IntInit),
  linebreak: (init) => new LinebreakNode(init as unknown as LinebreakInit),
  mpadded: (init) => new MpaddedNode(init as unknown as MpaddedInit),
  mrow: (init) => new MrowNode(init as unknown as MrowInit),
  mspace: (init) => new MspaceNode(init as unknown as MspaceInit),
  nary: (init) => new NaryNode(init as unknown as NaryInit),
  norm: (init) => new NormNode(init as unknown as NormInit),
  number: (init) => new NumberNode(init as unknown as NumberInit),
  obrace: (init) => new ObraceNode(init as unknown as ObraceInit),
  oint: (init) => new OintNode(init as unknown as OintInit),
  overleftrightarrow: (init) =>
    new OverleftrightarrowNode(init as unknown as OverleftrightarrowInit),
  overset: (init) => new OversetNode(init as unknown as OversetInit),
  prod: (init) => new ProdNode(init as unknown as ProdInit),
  sqrt: (init) => new SqrtNode(init as unknown as SqrtInit),
  sum: (init) => new SumNode(init as unknown as SumInit),
  symbol: (init) => new SymbolNode(init as unknown as SymbolInit),
  table: (init) => new TableNode(init as unknown as TableInit),
  ternaryFunction: (init) => new TernaryFunctionNode(init as unknown as TernaryFunctionInit),
  text: (init) => new TextNode(init as unknown as TextInit),
  tilde: (init) => new TildeNode(init as unknown as TildeInit),
  ubrace: (init) => new UbraceNode(init as unknown as UbraceInit),
  unitsml: (init) => new UnitsmlNode(init as unknown as UnitsmlInit),
  ul: (init) => new UlNode(init as unknown as UlInit),
  unaryFunction: (init) => new UnaryFunctionNode(init as unknown as UnaryFunctionInit),
  uncertainty: (init) => new UncertaintyNode(init as unknown as UncertaintyInit),
  underset: (init) => new UndersetNode(init as unknown as UndersetInit),
  vec: (init) => new VecNode(init as unknown as VecInit),
};

/**
 * One freshly built node of every kind, for the tests that must cover the
 * whole union rather than a sample of it.
 *
 * `name` is supplied because the three abstract carriers require it; the
 * classes that have no such field ignore it, exactly as they ignore any other
 * key their constructor does not read.
 */
export function oneOfEachKind(): readonly (readonly [NodeKind, ConstructedMathNode])[] {
  return NODE_KINDS.map((kind) => [kind, FACTORIES[kind]({ name: "Sample", text: "kg" })] as const);
}

/**
 * What a class's `initialize` assigns when called with no arguments, measured
 * by the generator instantiating the class (`policy.defaults` in the census).
 *
 * `assigned` is a mapping because a nil value in it is a real assigned nil,
 * which Ruby serializes; `unassigned` lists the declared fields the
 * constructor never touches, which Ruby omits. The two are different states.
 */
export interface CensusDefaults {
  // biome-ignore lint/style/useNamingConvention: generated Ruby census schema
  readonly constructor_arguments?: readonly YamlValue[];
  readonly assigned: { readonly [field: string]: YamlValue };
  readonly unassigned: readonly string[];
  /**
   * Fields the probe had to pass because `nil` is not a valid witness
   * (`Math::Function::Uncertainty`). They are left out of `assigned`, so a
   * comparison builds the same witness and ignores them.
   */
  // biome-ignore lint/style/useNamingConvention: generated Ruby census schema
  readonly witnessed_fields?: readonly string[];
}

export interface CensusEntry {
  readonly name: string;
  readonly parent: string;
  readonly disposition: "implemented" | "aliased" | "deferred";
  readonly abstract: boolean;
  readonly fields?: readonly string[];
  readonly aliases?: string;
  readonly equality?: { readonly fields: readonly string[] };
  /** Absent on a deferred class, and on an aliased one that adds no override. */
  readonly defaults?: CensusDefaults;
}

export interface Census {
  readonly summary: { readonly [key: string]: number };
  readonly policy: { readonly abstract: readonly string[]; readonly deferred: readonly string[] };
  readonly classes: readonly CensusEntry[];
}

/**
 * The census stays in **this** repository: it classifies the gem's classes
 * against this port's roadmap rather than describing the gem, which is why the
 * shared testsuite dropped it (`TODO.plan/cross-cutting.md`).
 */
export function readCensus(path = join(REPO_ROOT, "corpus", "census.yaml")): Census {
  return parseYaml(readFileSync(path, "utf8")) as unknown as Census;
}

/**
 * Ruby classes the frozen 0.11.20 census predates. `Math::Function::Mspace`
 * landed in plurimath#837 after the oracle pin; the census gains it on the
 * next re-pin.
 */
export const POST_CENSUS_CLASSES: readonly string[] = ["Math::Function::Mspace"];

/** Ruby class name → the implemented class the port represents it with. */
export function aliasIndex(census: Census): ReadonlyMap<string, string> {
  const index = new Map<string, string>();
  for (const entry of census.classes) {
    if (entry.disposition === "implemented") index.set(entry.name, entry.name);
    else if (entry.aliases !== undefined) index.set(entry.name, entry.aliases);
  }
  // Classes the frozen census predates resolve to themselves.
  for (const name of POST_CENSUS_CLASSES) index.set(name, name);
  return index;
}

const KIND_BY_RUBY_CLASS: ReadonlyMap<string, NodeKind> = new Map(
  (Object.keys(NODE_SPECS) as NodeKind[]).map((kind) => [NODE_SPECS[kind].rubyClass, kind]),
);

export type SerializedNode = {
  readonly class: string;
  readonly fields: { readonly [key: string]: YamlValue };
};

function isSerializedNode(value: YamlValue): value is SerializedNode {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as { class?: unknown }).class === "string" &&
    "fields" in value
  );
}

export function buildNode(
  model: SerializedNode,
  aliases: ReadonlyMap<string, string>,
): ConstructedMathNode {
  const target = aliases.get(model.class);
  if (target === undefined) throw new Error(`census does not know class ${model.class}`);
  const kind = KIND_BY_RUBY_CLASS.get(target);
  if (kind === undefined) throw new Error(`no node kind for ${target} (from ${model.class})`);

  const spec = NODE_SPECS[kind];
  const init: Init = {};
  if (spec.identity !== undefined) {
    const prefix = `${spec.identity.prefix}::`;
    if (model.class.startsWith(prefix))
      init[spec.identity.field] = model.class.slice(prefix.length);
    else if (model.class !== spec.rubyClass)
      throw new Error(`${model.class} is not under ${prefix}`);
  } else if (model.class !== spec.rubyClass) {
    throw new Error(`${model.class} has no identity slot on ${kind}`);
  }

  const fieldNames = new Map(spec.fields);
  for (const [rubyField, value] of Object.entries(model.fields)) {
    // The reader's option carrier on the aliased unary functions and Formula:
    // the census predates the option, and the model carries it only when the
    // source authored one.
    if (rubyField === "options" && (kind === "unaryFunction" || kind === "formula")) {
      init.options = buildValue(value, aliases);
      continue;
    }
    const tsField = fieldNames.get(rubyField);
    if (tsField === undefined) throw new Error(`${model.class} has no field ${rubyField}`);
    init[tsField] = buildValue(value, aliases);
  }
  return FACTORIES[kind](init);
}

function buildValue(value: YamlValue, aliases: ReadonlyMap<string, string>): unknown {
  if (Array.isArray(value)) return value.map((item) => buildValue(item, aliases));
  if (isSerializedNode(value)) return buildNode(value, aliases);
  // A hash field (`Semantics`' annotation entries, `{tag => [nodes]}`) holds
  // nodes too.
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, buildValue(entry as YamlValue, aliases)]),
    );
  }
  return value;
}

export interface CorpusCase {
  readonly id: string;
  readonly input: string;
  /**
   * The notation `input` is written in, from the payload's own `input_format`
   * (`corpus-pin.ts` reads it; this type used to drop it on the floor).
   *
   * It matters to exactly one kind of check: anything that PARSES `input` can
   * only run over cases written in the notation its parser reads. A check that
   * rebuilds from `model` is parser-independent by construction and takes every
   * case whatever its input format — which is the point of having that layer.
   */
  readonly inputFormat: string;
  readonly model: SerializedNode;
  /**
   * The gem's rendered output, per target format the gem rendered this case to
   * (`expected.asciimath`, ...). A `cases/2` case may be missing a target here;
   * `refusals` says why, and `corpus-pin.ts` gates that the two together name
   * every target the group declares.
   */
  readonly expected: ReadonlyMap<string, string>;
  /** The targets the gem refused to render, mapped to the error category. */
  readonly refusals: ReadonlyMap<string, string>;
  /**
   * Set when a selected facade successor profile supersedes this row
   * (`test/core/facade-successors.ts`): `expected` and `refusals` are then the
   * successor's, and `model` too when the profile carries one (a reader
   * change); `id` stays the frozen row's, so a check keyed by id keeps
   * addressing one row. The successor's own id is `successor.id`.
   */
  readonly successor?: CorpusSuccessor;
}

/**
 * The pinned cases this port is expected to reproduce: every case in the
 * `plurimath-testsuite` submodule, minus the ones `corpus/exclusions.yaml`
 * withholds because their input uses a deferred construct (ARCHITECTURE.md §5).
 *
 * The pin is verified before a single case is returned — see `corpus-pin.ts`.
 * An uninitialised submodule throws here rather than yielding an empty list,
 * which is the difference between a failing suite and a suite that passes while
 * checking nothing.
 */
export function readCorpusCases(root: string = PINNED_CORPUS_ROOT): readonly CorpusCase[] {
  const corpus = loadPinnedCorpus(root);
  const successors = selectFacadeSuccessors(corpus).byFrozenId;
  const withheld = new Set(readExclusions().map((entry) => entry.id));
  const cases: CorpusCase[] = [];
  for (const entry of corpus.cases) {
    if (withheld.has(entry.id)) continue;
    const successor = successors.get(entry.id);
    const model = successor?.model ?? entry.model;
    if (!isSerializedNode(model)) {
      throw new Error(`case ${entry.id}: "model" is not a serialized node`);
    }
    cases.push({
      id: entry.id,
      input: entry.input,
      inputFormat: entry.inputFormat,
      model,
      expected: successor?.expected ?? entry.expected,
      refusals: successor?.refusals ?? entry.refusals,
      ...(successor === undefined ? {} : { successor }),
    });
  }
  if (cases.length === 0) {
    throw new Error(
      `${corpus.root}: all ${corpus.cases.length} pinned cases are withheld by ` +
        "corpus/exclusions.yaml, so there is nothing to check against.",
    );
  }
  return cases;
}

/**
 * The default for `casesInInputFormat` below: the notation `parseAsciimath`
 * reads, which is what every caller of `parseableCases` drives.
 *
 * It is NOT the only notation this port parses. `parseLatex` landed in #76 and
 * `../formats/latex/rejection-parity.spec.ts` selects through
 * `casesInInputFormat(cases, "latex")` to drive it. This constant names one
 * parser's scope, not a limit; UnicodeMath and HTML input arrive in P3
 * (`TODO.plan/p3-input-formats/`).
 */
export const PARSEABLE_INPUT_FORMAT = "asciimath";

/**
 * The cases a check may run through a PARSER, as opposed to rebuilding from
 * `model`.
 *
 * The corpus is no longer AsciiMath-only: it carries `corpus/latex/` as well,
 * and its schema admits `mathml`, `omml`, `unicode`, `html` and `unitsml` too.
 * A check that calls `parseAsciimath(entry.input)` over every pinned case feeds
 * it LaTeX source, and fails in a way that looks like a parser bug rather than
 * a suite that outgrew its filter. That is not hypothetical: it is what the
 * LaTeX cases did to `grammar.spec.ts` the moment the pin first moved — and
 * the corpus has grown from nineteen of them to 125 since.
 *
 * Generic over anything carrying an `inputFormat`, so the pinned-case reader's
 * own records (`PinnedCase`, which also carries `preprocessed` and
 * `parse_tree`) go through this one filter rather than a second hand-written
 * copy of it.
 *
 * Throws rather than returning an empty list: a filter that silently matches
 * nothing turns a suite green while checking nothing, which has happened in
 * this repository before and is what `gates.json`'s `selects` exists to catch
 * one level up.
 */
export function parseableCases<Case extends { readonly inputFormat: string }>(
  cases: readonly Case[],
): readonly Case[] {
  return casesInInputFormat(cases, PARSEABLE_INPUT_FORMAT);
}

/**
 * The same selection, for a parser other than the AsciiMath one.
 *
 * `parseableCases` names the format its callers must use and is the right call
 * for anything driving `parseAsciimath`. A check that drives a DIFFERENT parser
 * needs the same filter against a different format, and writing that filter out
 * by hand is how a suite ends up with two selectors that disagree — one of them
 * throwing on an empty match and the other passing vacuously. The LaTeX,
 * UnicodeMath and HTML rejection suites each drive their own parser, and all
 * of them select through here.
 *
 * The empty-match throw is the whole point and is repeated for every format: a
 * corpus that stops carrying a format must fail the suite that reads it rather
 * than quietly run zero cases.
 */
export function casesInInputFormat<Case extends { readonly inputFormat: string }>(
  cases: readonly Case[],
  format: string,
): readonly Case[] {
  const selected = cases.filter((entry) => entry.inputFormat === format);
  if (selected.length === 0) {
    throw new Error(
      `no pinned case has input_format "${format}", so every ` +
        `parser-driven check would run zero cases. Input formats present: ` +
        `${[...new Set(cases.map((entry) => entry.inputFormat))].sort().join(", ")}`,
    );
  }
  return selected;
}
