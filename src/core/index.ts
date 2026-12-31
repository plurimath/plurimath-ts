/**
 * `@plurimath/plurimath/core` — the format-blind model layer.
 *
 * Nodes, errors and diagnostics live here; parse and render logic never does.
 * This surface is experimental through the `0.x` line and locks at `1.0`
 * (ARCHITECTURE.md §5).
 */

export type { DeferredFeature, OnUnsupported, UnsupportedDiagnostic } from "./diagnostics";
export { reportUnsupported, resetUnsupportedWarnings } from "./diagnostics";
export { equals } from "./equality";
export type { PlurimathErrorCode } from "./errors";
export {
  InvalidTypeError,
  MissingSymbolDataError,
  ParseError,
  ParseOptionError,
  PlurimathError,
  RenderError,
  UnsupportedFeatureError,
  UnsupportedFormatError,
} from "./errors";
/**
 * The node model (§5): a closed, census-complete union of concrete node
 * classes, plus the two projections over it — `equals` (Ruby's `==` per class)
 * and `normalize` (the strict serialization the corpus compares).
 */
export type {
  AbsInit,
  AnnotationInit,
  BarInit,
  BaseInit,
  BinaryFunctionInit,
  CeilInit,
  ColorInit,
  ConstructedMathNode,
  DdotInit,
  DotInit,
  FencedInit,
  FloorInit,
  FontStyleInit,
  FormulaInit,
  FracInit,
  HatInit,
  IntInit,
  LinebreakInit,
  MathNode,
  MpaddedInit,
  MrowInit,
  MspaceInit,
  NaryInit,
  NodeKind,
  NodeOptions,
  NodeParameter,
  NodeSequence,
  NormInit,
  NumberInit,
  ObraceInit,
  OintInit,
  OverleftrightarrowInit,
  OversetInit,
  ProdInit,
  SqrtInit,
  SumInit,
  SymbolInit,
  TableInit,
  TernaryFunctionInit,
  TextInit,
  TildeInit,
  UbraceInit,
  UlInit,
  UnaryFunctionInit,
  UncertaintyCategory,
  UncertaintyInit,
  UncertaintyIntervalKind,
  UncertaintyNotation,
  UndersetInit,
  UnitsmlInit,
  VecInit,
} from "./nodes";
export {
  AbsNode,
  AnnotationNode,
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
  hasNodeKind,
  IntNode,
  LinebreakNode,
  MpaddedNode,
  MrowNode,
  MspaceNode,
  NaryNode,
  NODE_KINDS,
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
  THICK_RSPACE,
  TildeNode,
  UbraceNode,
  UlNode,
  UnaryFunctionNode,
  UncertaintyNode,
  UndersetNode,
  UnitsmlNode,
  VecNode,
} from "./nodes";
export type { NormalizedNode, NormalizedValue } from "./normalize";
export { normalize } from "./normalize";
export { assertMathNodeShape } from "./validate";
