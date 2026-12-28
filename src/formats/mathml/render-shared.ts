/**
 * Shared semantics for the per-kind MathML render files
 * (`../../render/<kind>/mathml.ts`): the render context, the child-render
 * contract, and the Ruby idioms more than one gem class leans on. The
 * per-kind files carry the per-class measured pins; this file carries the
 * cross-cutting ones (PORTING-STANDARDS.md — every behaviour here was read
 * off live gem instances against the pinned oracle, plurimath 0.11.6,
 * 00c52783; probes probe-mathml-kinds and probe-mathml-edges).
 *
 * Layout contract (ARCHITECTURE.md §5, "How this maps to the gem"): one
 * directory per node kind under `src/render`, one file per format inside,
 * each mirroring the gem file of the class it renders; the dispatch table in
 * `./render.ts` is typed total over `NodeKind`; recursion goes through
 * `context.render`, never through a direct import of the table — that keeps
 * the module graph acyclic (`no-circular` is an error in the boundary gate).
 */

import { XHTML1_ENTITY_CODEPOINTS } from "../../core/generated/html-entities";
import {
  type MathNode,
  MissingSymbolDataError,
  type NodeKind,
  type NodeParameter,
  RenderError,
} from "../../core/index";
import { htmlEntityToUnicode } from "../../core/nodes";
import { NODE_SPECS, rubyClassName } from "../../core/normalize";
import { assertReproducibleRubyHashOrder, rubyToInteger } from "../../core/ruby-semantics";
import { formatNumberForMathml, type NumberFormat } from "../../formatting/index";
import type { UnitsmlRenderOptions } from "../../unitsml/index";
import { type XmlChild, XmlElement } from "../../xml/index";

export type { UnitsmlRenderOptions } from "../../unitsml/index";
export { expandUnitsml, unitsmlXml } from "../../unitsml/index";

export const FORMAT = "mathml";

// Raw Ox resolves named entities case-insensitively; the last table entry wins.
// Its pinned 253-entry table matches this generated table, including collision order.
const UNITSML_XML_ENTITY_CODES: ReadonlyMap<string, number> = new Map(
  [...XHTML1_ENTITY_CODEPOINTS].map(([name, code]) => [name.toLowerCase(), code]),
);

/**
 * UnitsML metadata alone passes through raw Ox, rather than Moxml's entity
 * marking. Numeric references reproduce that one decode without turning an
 * encoded `<` into markup or decoding `&amp;micro;` twice. Standalone UnitsML
 * XML and HTML retain their dependency bytes. Unknown names stay with the
 * existing reader; this helper is not a general Ox reader.
 */
export function unitsmlXmlForEmbedding(xml: string): string {
  return xml.replace(
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|&([a-zA-Z_][\w.:-]*);/g,
    (token: string, name: string | undefined) => {
      if (name === undefined || /^(?:amp|lt|gt|quot|apos)$/.test(name)) return token;
      const code = UNITSML_XML_ENTITY_CODES.get(name.toLowerCase());
      return code === undefined ? token : `&#${code};`;
    },
  );
}

/**
 * Re-exported for `../../render/number/mathml.ts`. A kind file may import
 * only its own format's `render-shared.ts`, never `formatting` directly
 * (`.dependency-cruiser.cjs`, "render-kind-file-imports-allowed-set-only"),
 * so the two helpers B2's number-formatting slices add live in `formatting/
 * number-format.ts` and pass through here — the html render-shared.ts
 * counterpart, verbatim.
 */
export type { NumberFormat } from "../../formatting/index";
export {
  isGemNumericValue,
  refuseNonNumericUnderFormatter,
} from "../../formatting/index";
/**
 * The intent pipeline (`to_mathml(intent: true)`), re-exported for the kind
 * files: `intent-encoding.ts` is the gem's `Utility::IntentEncoding` and the
 * helpers it reads a rendered subtree with, `intent-post-processing.ts` the
 * formula-level pass (formula.rb:491-810). Kind files may import only this
 * module (`.dependency-cruiser.cjs`, "render-kind-file-imports-allowed-set-only").
 */
export {
  absIntent,
  attrOf,
  el,
  encode,
  FENCED_INTENT_NAMES,
  type FencedIntentName,
  fracIntent,
  functionIntent,
  gemCrash,
  intervalFenceIntent,
  nameOf,
  naryandIntent,
  nodesOf,
} from "./intent-encoding";
export { fencedPartialDerivative, intentPostProcessing } from "./intent-post-processing";

/**
 * `Formatter::Numbers::MathmlRenderer.render` for a formatted number: `<mn>`
 * over the text (`plain_element`); a `scientific`/`engineering` notation is
 * `<mrow><mn>coefficient</mn><mo>times</mo><msup><mn>10</mn><mn>exponent</mn>
 * </msup></mrow>` (`render_notation`), the `e` notation one `<mn>`; a semantic
 * base (`render_semantic_base`) is the `<msub>` of the digits over the base,
 * in an `<mrow>` after an `<mo>` sign when there is one. `value` must satisfy
 * `isGemNumericValue`.
 */
export function renderFormattedNumber(value: string, format: NumberFormat): XmlElement {
  const number = formatNumberForMathml(value, format);
  if (number.kind === "plain") return new XmlElement("mn").append(number.text);
  if (number.kind === "notation") {
    return new XmlElement("mrow").append([
      new XmlElement("mn").append(number.coefficient),
      new XmlElement("mo").append(number.times),
      new XmlElement("msup").append([
        new XmlElement("mn").append("10"),
        new XmlElement("mn").append(number.exponent),
      ]),
    ]);
  }
  const sub = new XmlElement("msub").append([
    new XmlElement("mn").append(number.digits),
    new XmlElement("mn").append(String(number.base)),
  ]);
  if (number.sign === null) return sub;
  return new XmlElement("mrow").append([new XmlElement("mo").append(number.sign), sub]);
}

/**
 * What one `to_mathml_without_math_tag` answers. Almost always an
 * `XmlElement`; the measured exceptions, each with its consumer:
 *
 *   - an ARRAY of rendered children — a `Formula`/`Mrow` whose
 *     `left_right_wrapper` is falsy returns `mathml_content` raw
 *     (formula.rb:121-126), and `XmlHelper.update_nodes` splices it;
 *   - a plain STRING — `Td#to_mathml_without_math_tag` answers `""` for a
 *     `Vert`-only cell (td.rb:18-19), which lands in `<mtr>` as an empty text
 *     node and forces the `<mtr></mtr>` long form (probe td-vert-only);
 *   - `null` — the unary carrier with `hide_function_name`, a nil parameter
 *     and spacing off returns Ruby nil (unary_function.rb:30-58).
 */
export type MathmlRendered = XmlElement | string | null | MathmlRenderedList;
export type MathmlRenderedList = readonly MathmlRendered[];

/**
 * The render context. Two axes the mathml walk reads, both fixed for a
 * whole render by `Formula#to_mathml`'s keywords — nothing derives a child
 * context on this path (the `table:` merge is `Td`'s ASCIIMATH move;
 * `Td#to_mathml_without_math_tag` threads options through unchanged):
 *
 *   - `options[:unary_function_spacing]` (unary_function.rb:48);
 *   - `numberFormat`, B2's `formatter:` slice: `null` with no `formatter:`
 *     option (a `Number` renders its raw value, exactly as the whole pinned
 *     corpus was generated), or the resolved decimal/group symbols
 *     (`../../formatting/number-format.ts`) — the html context's own axis,
 *     added here in the same shape.
 */
export interface RenderContext {
  readonly unitsml: UnitsmlRenderOptions | null | undefined;
  /** Ruby truthiness of `options[:unary_function_spacing]`, default true. */
  readonly unaryFunctionSpacing: boolean;
  /**
   * Ruby truthiness of `to_mathml`'s `intent:` keyword, the first argument of
   * every `to_mathml_without_math_tag(intent, options:)` — fixed for the whole
   * call. Off, no kind writes an intent attribute; on, the kinds named in
   * `TODO.plan/feature-roadmap.md` B4 write theirs through
   * `intent-encoding.ts`.
   */
  readonly intent: boolean;
  readonly numberFormat: NumberFormat | null;
  /**
   * `child.to_mathml_without_math_tag(intent, options:)` — looks the child's
   * kind up in the render table (`./render.ts`) and renders it under THIS
   * context.
   */
  readonly render: (node: MathNode) => MathmlRendered;
}

/** The data shape of one kind — what a per-kind render file takes. */
export type NodeOf<K extends NodeKind> = Extract<MathNode, { readonly kind: K }>;

/** One render-table entry: the gem's `#to_mathml_without_math_tag` for one kind. */
export type RenderFn<K extends NodeKind> = (
  node: NodeOf<K>,
  context: RenderContext,
) => MathmlRendered;

/** Ruby truthiness for `if parameter_x` guards: only nil and false are falsy. */
export function present(value: unknown): boolean {
  return value !== null && value !== undefined && value !== false;
}

export function slotKind(value: NodeParameter | undefined): string | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const kind = (value as { readonly kind?: unknown }).kind;
  return typeof kind === "string" ? kind : undefined;
}

/**
 * The gem's `class_name` (core.rb:28-30): the Ruby class basename,
 * downcased — `Base#to_mathml_without_math_tag` routes `<munder>` on it,
 * `Power` checks it for `ubrace`/`obrace`, `Matrix#table_tag_only?` for
 * `lround`/`rround`, and the fenced/table paren pipeline distinguishes the
 * generic `"symbol"` by it. Alias names fold back through the same
 * projection the census uses (`rubyClassName`).
 */
export function classNameOf(value: NodeParameter | undefined): string | undefined {
  if (slotKind(value) === undefined) return undefined;
  return classBasename(rubyClassName(value as MathNode)).toLowerCase();
}

export function classBasename(rubyClass: string): string {
  return rubyClass.slice(rubyClass.lastIndexOf(":") + 1);
}

export function describeSlot(value: unknown): string {
  if (value === null || value === undefined) return "nil";
  if (typeof value === "string") return `the bare string ${JSON.stringify(value)}`;
  if (Array.isArray(value)) return "a bare list";
  if (typeof value === "object") return "an object";
  return `a ${typeof value}`;
}

/**
 * A strict `field.to_mathml_without_math_tag(intent, options:)` call: only a
 * node answers it. Everything else — a bare string (which the gem's own
 * parse of `""` or `left(right)` puts into a formula's value), a list, a
 * number, `null` where Ruby wrote no `&.` — raises `NoMethodError` in the
 * gem and `RenderError` here.
 */
export function renderChild(value: unknown, context: RenderContext, at: string): MathmlRendered {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const kind = (value as { readonly kind?: unknown }).kind;
    if (typeof kind === "string" && Object.hasOwn(NODE_SPECS, kind)) {
      return context.render(value as MathNode);
    }
  }
  throw new RenderError(
    `${at}: cannot render ${describeSlot(value)} — the gem raises NoMethodError here`,
    FORMAT,
    "unknown",
  );
}

/**
 * `UnaryFunction#mathml_value` (unary_function.rb:209-219): a list compacts
 * (nil entries dropped BEFORE rendering — `parameter_one.compact.map`) and
 * renders per element; a single node renders to a one-element array via
 * `Array(...)`; nil is `[]`. A rendered child that is itself an array (a
 * wrapperless formula) stays nested — `update_nodes` recurses it.
 */
export function mathmlValue(
  value: NodeParameter | undefined,
  context: RenderContext,
  at: string,
): MathmlRendered[] {
  if (value === null || value === undefined) return [];
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== null && item !== undefined)
      .map((item) => renderChild(item, context, at));
  }
  const rendered = renderChild(value, context, at);
  // `Array(x)`: an array stays itself, anything else wraps.
  return Array.isArray(rendered) ? [...rendered] : [rendered];
}

/**
 * `Core#validate_mathml_fields` (core.rb:185-191): nil answers nil (the
 * caller's `update_nodes` skips it), a LIST maps STRICTLY per element (a
 * nil entry inside raises NoMethodError in the gem), anything else renders
 * as one child.
 */
export function validateMathmlFields(
  field: NodeParameter | undefined,
  context: RenderContext,
  at: string,
): MathmlRendered {
  if (field === null || field === undefined) return null;
  if (Array.isArray(field)) return field.map((item) => renderChild(item, context, at));
  return renderChild(field, context, at);
}

/**
 * `wrap_mrow(node, intent)` (core.rb:488-493) demands `.name` of its
 * argument before anything else, so a nil, string, or spliced-array render
 * in that slot is a gem `NoMethodError` (probed: a wrapperless formula as a
 * big operator's third slot crashes) and a `RenderError` here. With
 * `intent` false the surviving element passes through unchanged; `Nary`
 * alone calls it with a literal `true` (nary.rb:64), wrapping anything not
 * already an `<mrow>`. This is the `requireElement` half; `wrapMrow` below
 * is the whole call.
 */
export function requireElement(rendered: MathmlRendered, kind: string, at: string): XmlElement {
  if (rendered instanceof XmlElement) return rendered;
  throw new RenderError(
    `${at}: rendered to ${describeSlot(rendered)} — the gem sends ` +
      ".name to it and raises NoMethodError",
    FORMAT,
    kind,
  );
}

/**
 * `wrap_mrow(node, intent)` (core.rb:488-493), whole: an `<mrow>` passes
 * through, a falsy `intent` returns the element unchanged, and otherwise the
 * element is wrapped in a fresh `<mrow>`. Under intent the wrap is what puts
 * every operand of a big operator behind one `arg="naryand"` carrier.
 */
export function wrapMrow(
  rendered: MathmlRendered,
  intent: boolean,
  kind: string,
  at: string,
): XmlElement {
  const element = requireElement(rendered, kind, at);
  if (element.name === "mrow" || !intent) return element;
  return new XmlElement("mrow").append(element);
}

/**
 * One attribute value as `OxEngine::Element#update_attrs` writes it
 * (ox_engine/element.rb:104-110): `value.to_s`, then the entity decode. The `to_s` is
 * reproducible for exactly the shapes `interpolatedValue` accepts on the
 * asciimath side — nil → `""` (an EMPTY attribute, not a skipped one),
 * strings, booleans, the non-finite floats — a nested plain hash (Ruby's
 * `Hash#to_s`, which is `Hash#inspect`; `Mpadded#to_mathml_without_math_tag`
 * hands its whole `options` straight to `set_attr`, and `options[:mpadded]`
 * is itself a hash for the `\hphantom`/`\vphantom`/`\smash` shapes — measured
 * on the oracle, `mpadded.rb`, `unicode_math/constants.rb::PHANTOM_SYMBOLS`)
 * — and ambiguous for a finite number (Ruby `5` vs `5.0`) or bytes
 * `String()` cannot match (a node's address-bearing inspect), which raise
 * instead.
 */
export function attributeText(value: unknown, kind: string, at: string): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return String(value);
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  if (isPlainHash(value)) return rubyHashInspect(value, kind, at);
  throw new RenderError(
    `${at}: attribute holds ${describeSlot(value)} — Ruby's to_s of it is bytes ` +
      "String() cannot reliably match",
    FORMAT,
    kind,
  );
}

/** Is this a plain attribute/option hash — not null, a list, or a node? */
export function isPlainHash(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    slotKind(value as NodeParameter) === undefined
  );
}

/**
 * A bare Ruby symbol/method-name shape (`/^[A-Za-z_]\w*[?!]?$/`): the label
 * syntax `Hash#inspect` prints as `key: value` (Ruby >= 3.4, the pinned
 * oracle's 4.0.1). Every key this port ever sees here came off a fixture's
 * JSON object, so a Ruby String key and a Ruby Symbol key are indistinguishable
 * by the time they reach this function — this treats every key as a symbol,
 * which is what `Mpadded#options` actually holds (`mpadded:`, `phantom:`,
 * `depth:`, `height:`, `width:`). A string-keyed hash would print
 * `"key" => value` instead and is not reproducible from here; nothing
 * measured on the oracle needs one yet.
 */
function isRubySymbolShaped(key: string): boolean {
  return /^[A-Za-z_]\w*[?!]?$/.test(key);
}

/**
 * One hash ENTRY's value as `Hash#inspect` prints it — `Object#inspect`,
 * not `#to_s`: `nil` prints `"nil"`, a string prints quoted. Recognises only
 * the shapes measured on the oracle inside `Mpadded#options[:mpadded]`
 * (strings and booleans); a finite number or anything else this port cannot
 * reproduce byte-for-byte raises, same as `attributeText`'s own top level.
 */
function rubyInspectValue(value: unknown, kind: string, at: string): string {
  if (value === null || value === undefined) return "nil";
  if (typeof value === "boolean") return String(value);
  if (typeof value === "string") {
    if (!/^[\x20-\x7e]*$/.test(value) || value.includes('"') || value.includes("\\")) {
      throw new RenderError(
        `${at}: nested hash string holds bytes Ruby's String#inspect escaping ` +
          "is not reproduced for here (only plain printable ASCII is)",
        FORMAT,
        kind,
      );
    }
    return `"${value}"`;
  }
  if (isPlainHash(value)) return rubyHashInspect(value, kind, at);
  throw new RenderError(
    `${at}: nested hash value holds ${describeSlot(value)} — Ruby's inspect of it is ` +
      "bytes this port does not reproduce",
    FORMAT,
    kind,
  );
}

/**
 * `Hash#to_s`/`#inspect` of a plain hash, entry order preserved (the same
 * order `assertReproducibleRubyHashOrder` already requires of the outer
 * hash). Measured on the oracle: `{depth: "0", height: "0"}.to_s` gives
 * `'{depth: "0", height: "0"}'`.
 */
function rubyHashInspect(hash: Record<string, unknown>, kind: string, at: string): string {
  assertReproducibleRubyHashOrder(hash, FORMAT, kind, at);
  const entries = Object.entries(hash).map(([key, value]) => {
    if (!isRubySymbolShaped(key)) {
      throw new RenderError(
        `${at}.${key}: nested hash key is not symbol-shaped — this port only reproduces ` +
          "Hash#inspect for symbol keys",
        FORMAT,
        kind,
      );
    }
    return `${key}: ${rubyInspectValue(value, kind, `${at}.${key}`)}`;
  });
  return `{${entries.join(", ")}}`;
}

/**
 * A `set_attr(hash)` call: every entry written in iteration order, each
 * value through `attributeText` and the engine wrapper's entity decode
 * (`Utility.html_entity_to_unicode` — core's decoder, surfaced as
 * `htmlEntityToUnicode`). The caller has already established the hash (the
 * guards differ per call site — `mpadded` passes options straight in where
 * `bar` checks `attributes && !attributes.empty?` first).
 */
export function setAttributesFromHash(
  element: XmlElement,
  hash: Record<string, unknown>,
  kind: string,
  at: string,
): XmlElement {
  assertReproducibleRubyHashOrder(hash, FORMAT, kind, at);
  for (const [key, value] of Object.entries(hash)) {
    element.setAttribute(key, htmlEntityToUnicode(attributeText(value, kind, `${at}.${key}`)));
  }
  return element;
}

/**
 * One attribute write through the wrapper's `[]=` (ox_engine/element.rb:22-24) — the
 * same `to_s` + entity decode as `set_attr`, for the single-attribute sites
 * (`dot`/`vec`/`tilde`/`overleftrightarrow`'s `accent`).
 */
export function setDecodedAttribute(
  element: XmlElement,
  name: string,
  value: unknown,
  kind: string,
  at: string,
): XmlElement {
  return element.setAttribute(name, htmlEntityToUnicode(attributeText(value, kind, at)));
}

/**
 * An `attributes`/`options` slot a gem site sends `.each`/`.dig`/`.reject`
 * to unguarded: a plain hash passes through, Ruby nil (null/undefined)
 * answers `null` for the caller's own `&.` handling, and anything else —
 * a node, list, string, number — raised `NoMethodError` or `TypeError`
 * in the gem (probed: `Frac.new(x, y, "zz")` and `Mpadded.new(x, "zz")`
 * both crash) and raises `RenderError` here, never a silently different
 * attribute set.
 */
export function hashOrNil(
  value: unknown,
  kind: string,
  at: string,
): Record<string, unknown> | null {
  if (value === null || value === undefined) return null;
  if (isPlainHash(value)) return value;
  throw new RenderError(
    `${at}: holds ${describeSlot(value)} — the gem sends hash methods to it and raises`,
    FORMAT,
    kind,
  );
}

/**
 * The `set_attr(attributes) if attributes && !attributes.empty?` guard the
 * accent family shares (`function/bar.rb`, `function/hat.rb`, `function/obrace.rb`, `function/ubrace.rb`,
 * `function/ul.rb`). Measured (probe-mathml-edges3): nil and false skip (truthiness),
 * an empty hash, empty string, and empty list skip (`.empty?` — Ruby's
 * String and Array both answer it), a plain hash writes its entries, a
 * non-empty string crashes the gem (`String#each`), and a non-empty LIST
 * writes pair-wise attributes (`["a","b"]` becomes `a="" b=""`) — a shape
 * this port REFUSES rather than reproduces: it is reachable from no parse,
 * its full matrix (nested pairs, non-string keys) is unmeasured, and a
 * silent partial imitation is the one wrong answer (recorded divergence,
 * TODO.plan/deferred.md).
 */
export function attributesForSetAttr(
  value: unknown,
  kind: string,
  at: string,
): Record<string, unknown> | null {
  if (value === null || value === undefined || value === false) return null;
  if (isPlainHash(value)) return Object.keys(value).length === 0 ? null : value;
  if (value === "" || (Array.isArray(value) && value.length === 0)) return null;
  throw new RenderError(
    `${at}: holds ${describeSlot(value)} — not a reproducible attribute hash ` +
      "(the gem crashes on most non-hash shapes and pair-explodes lists; " +
      "both map to this refusal)",
    FORMAT,
    kind,
  );
}

/**
 * A slot the gem appends with `<<`: `OxEngine::Element#<<` takes a String
 * verbatim and sends `.xml_nodes` to everything else (ox_engine/element.rb:42-45), so
 * only a string renders and every other non-nil value crashed the gem
 * (probed: `Left.new(5)`; booleans included — `to_asciimath` interpolates
 * `true`, this path does not). Nil is the caller's own guard.
 */
export function requireStringForAppend(value: unknown, kind: string, at: string): string {
  if (typeof value === "string") return value;
  throw new RenderError(
    `${at}: holds ${describeSlot(value)} — the gem appends it with << and raises NoMethodError`,
    FORMAT,
    kind,
  );
}

/**
 * `Formatter::Numbers::MathmlRenderer.plain_element`'s `result.to_s`
 * (formatter/numbers/mathml_renderer.rb:50-52) and every other reproducible `to_s`: nil →
 * `""`, a string → itself, a boolean → `"true"`/`"false"`, NaN and ±Infinity
 * → their one Ruby spelling. A FINITE number raises — JS cannot witness
 * Ruby's Integer/Float split (`5` vs `5.0`) — as does a hash or node, whose
 * Ruby `to_s` is bytes `String()` cannot match. The standing
 * degenerate-input ruling: every irreproducible shape is a loud
 * `RenderError`, never silently divergent bytes.
 */
export function interpolatedValue(value: unknown, kind: string, at: string): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return String(value);
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  throw new RenderError(
    `${at}: holds ${describeSlot(value)} — no gem parse puts one here, and Ruby's ` +
      `to_s of it is bytes String() cannot reliably match`,
    FORMAT,
    kind,
  );
}

/**
 * Inert-mask validation for callers that cannot perform the script rewrite.
 * `limits_default` is the only no-op decoding (`mask.to_i` congruent to 0
 * mod 4 with no %32 flag, e.g. nil or 0). Int and Nary perform the rewrite
 * through `maskedNaryScript` below.
 */
export function assertMaskIsInert(mask: unknown, kind: string, at: string): void {
  const value = maskToI(mask, kind, at);
  const decoded = maskOptions(value);
  if (decoded.length === 1 && decoded[0] === "limits_default") return;
  throw deferredFeatureError(
    "mask",
    `${at} holds mask ${String(value)}, which rewrites the script tag ` +
      "(limits/placeholder handling); only the inert limits_default decoding is supported",
    kind,
  );
}

/** Ruby's floored modulo: the result takes the divisor's sign. */
function floored(n: bigint, m: bigint): number {
  return Number(((n % m) + m) % m);
}

/**
 * `Core#get_mask_options` (core.rb:543-570): the mask integer read as a limit
 * code in its low two bits and a placeholder/opposite code in the next three,
 * both by FLOORED modulo, so a negative mask decodes too: `-1` is
 * `upper_limit_as_super_script` (`-1 % 4` is 3) plus `limits_opposite` and both
 * placeholders (`-4 % 32` is 28). A `%32` remainder outside the seven listed values (bits above 32 are
 * ignored) adds nothing.
 */
function maskOptions(mask: bigint): string[] {
  const options: string[] = [];
  const low = floored(mask, 4n);
  const limits = [
    "limits_default",
    "limits_under_over",
    "limits_sub_sup",
    "upper_limit_as_super_script",
  ];
  options.push(limits[low] as string);
  switch (floored(mask - BigInt(low), 32n)) {
    case 4:
      options.push("limits_opposite");
      break;
    case 8:
      options.push("show_low_limit_place_holder");
      break;
    case 12:
      options.push("limits_opposite", "show_low_limit_place_holder");
      break;
    case 16:
      options.push("show_up_limit_place_holder");
      break;
    case 20:
      options.push("limits_opposite", "show_up_limit_place_holder");
      break;
    case 24:
      options.push("show_low_limit_place_holder", "show_up_limit_place_holder");
      break;
    case 28:
      options.push("limits_opposite", "show_low_limit_place_holder", "show_up_limit_place_holder");
      break;
    default:
      break;
  }
  return options;
}

/**
 * `Core#masked_tag` (core.rb:741-781) as `Nary#to_mathml_without_math_tag`
 * (nary.rb:60) uses it: `masked_tag(subsup_tag) if self.options[:mask]` — the
 * return value is DISCARDED, so only what the method does to the tag IN PLACE
 * reaches the document. That is the tag's name and node list:
 *
 *   - a show-upper-placeholder mask on a slot that is `nil` renames the tag
 *     (`msub` to `msubsup`, anything else to `munderover`) and inserts
 *     `<mo>&#x2b1a;</mo>` at index 2; the lower one likewise (`msup` to
 *     `msubsup`) at index 1;
 *   - `limits_opposite` swaps the last two children of an `msubsup` or
 *     `munderover`;
 *   - `limits_under_over` / `limits_sub_sup` rename among the msub/msup/msubsup
 *     and munder/mover/munderover families.
 *
 * The `upper_limit_as_super_script` arm builds a fresh `munder` and returns it,
 * which `Nary` throws away, so it changes nothing — but it reads
 * `tag.nodes[1].name` first, and that read raises for a tag with no second
 * child.
 * Int keeps that return value and opts into the fresh replacement with
 * `returnRebuiltTag`; its caller supplies Core's literal parameter-two/three
 * nil tests rather than treating them as semantic lower/upper limits.
 *
 * The insert and the swap follow the Ruby Array semantics the Moxml-era
 * gem runs: `Array#insert` past the end pads with `nil` and
 * `XmlNode#replace_nodes` drops `nil`, so a placeholder on a shorter node
 * list lands at its end and a swap of a missing child drops that slot
 * (`Core#set_place_holder`, `Core#change_power_base_values`). Only the
 * `upper_limit_as_super_script` read of a missing second child still
 * refuses, because the gem raises there.
 *
 * The tag is returned as a new element because `XmlElement.name` is read-only.
 */
export function maskedNaryScript(
  script: XmlElement,
  mask: unknown,
  slots: { readonly lowerIsNil: boolean; readonly upperIsNil: boolean },
  kind: string,
  at: string,
  returnRebuiltTag = false,
): XmlElement {
  const options = maskOptions(maskToI(mask, kind, at));
  let name = script.name;
  const nodes: XmlChild[] = [...script.children];
  const refuse = (why: string): RenderError =>
    new RenderError(`${at}: ${why} — the gem raises on the nil it would carry`, FORMAT, kind);
  const insertPlaceholder = (index: number): void => {
    // Ruby Array#insert past the end pads with nil, which
    // XmlNode#replace_nodes drops: the placeholder lands at the end.
    nodes.splice(Math.min(index, nodes.length), 0, new XmlElement("mo").append("&#x2b1a;"));
  };
  if (options.includes("show_up_limit_place_holder") && slots.upperIsNil) {
    name = name === "msub" ? "msubsup" : "munderover";
    insertPlaceholder(2);
  }
  if (options.includes("show_low_limit_place_holder") && slots.lowerIsNil) {
    name = name === "msup" ? "msubsup" : "munderover";
    insertPlaceholder(1);
  }
  if (options.includes("limits_opposite") && (name === "munderover" || name === "msubsup")) {
    // Core#change_power_base_values reorders [0, 2, 1]; an index the node
    // lacks reads nil, and XmlNode#replace_nodes drops nil.
    const reordered = [nodes[0], nodes[2], nodes[1]].filter(
      (child): child is XmlChild => child !== undefined,
    );
    nodes.splice(0, nodes.length, ...reordered);
  }
  if (options.includes("limits_under_over")) {
    name = UNDER_OVER_NAMES.get(name) ?? name;
  } else if (options.includes("limits_sub_sup")) {
    name = SUB_SUP_NAMES.get(name) ?? name;
  } else if (options.includes("upper_limit_as_super_script")) {
    const lower = nodes[1];
    if (lower === undefined) {
      throw refuse("upper_limit_as_super_script reads the name of a second child that is missing");
    }
    // Int retains Core#masked_tag's returned replacement; Nary discards it.
    if (returnRebuiltTag && lower instanceof XmlElement && lower.name === "mrow") {
      const base = nodes[0];
      const upper = nodes[2];
      // Ruby XmlHelper.update_nodes skips nil children in this fresh rebuild.
      return new XmlElement("munder").append(new XmlElement("msup").append(base, upper), lower);
    }
  }
  return new XmlElement(name).append(nodes);
}

const UNDER_OVER_NAMES: ReadonlyMap<string, string> = new Map([
  ["msubsup", "munderover"],
  ["msub", "munder"],
  ["msup", "mover"],
]);

const SUB_SUP_NAMES: ReadonlyMap<string, string> = new Map([
  ["munderover", "msubsup"],
  ["munder", "msub"],
  ["mover", "msup"],
]);

/**
 * Ruby `to_i` for the mask read: nil is 0, a Float truncates, a String parses its leading integer; `true`, hashes and nodes raise NoMethodError in the gem.
 * A `bigint` because Ruby's integer is exact at any size and `maskOptions` reads its low bits.
 */
function maskToI(value: unknown, kind: string, at: string): bigint {
  if (value === null || value === undefined) return 0n;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      // Float::NAN.to_i / Float::INFINITY.to_i raise FloatDomainError.
      throw new RenderError(
        `${at}: mask ${String(value)} raises FloatDomainError in Ruby`,
        FORMAT,
        kind,
      );
    }
    return BigInt(Math.trunc(value));
  }
  if (typeof value === "string") return rubyToInteger(value);
  throw new RenderError(
    `${at}: mask holds ${describeSlot(value)} — Ruby's to_i raises NoMethodError on it`,
    FORMAT,
    kind,
  );
}

/**
 * The walk's own missing-symbol throw, distinguishable from an imitation —
 * the same WeakSet pattern as the asciimath renderer's, one set per format
 * because each format's boundary vouches only for its own throw sites
 * (see `../asciimath/render-shared.ts` for the full rationale: membership
 * cannot be read off, minted, or transplanted by input code, where an
 * `instanceof` test or a symbol-keyed mark could).
 */
const OWN_MISSING_SYMBOL_ERRORS = new WeakSet<MissingSymbolDataError>();

/** The symbol table's one deliberate non-RenderError throw, recorded as our own. */
export function missingSymbolDataError(symbolId: string): MissingSymbolDataError {
  const error = new MissingSymbolDataError(symbolId, FORMAT);
  OWN_MISSING_SYMBOL_ERRORS.add(error);
  return error;
}

/** Membership in the factory's set — shape and prototype prove nothing here. */
export function isOwnMissingSymbolDataError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    OWN_MISSING_SYMBOL_ERRORS.has(error as MissingSymbolDataError)
  );
}

/**
 * Class names outside a carrier's measured set raise `RenderError` — the
 * asciimath renderer's rule, verbatim (ARCHITECTURE.md §5, "parity gaps
 * fail loudly"): a name outside the set may carry its own
 * `to_mathml_without_math_tag` override this port has not measured, and a
 * silent carrier-default render would be a quiet divergence.
 */
export function unreachableName(kind: string, name: string): RenderError {
  return new RenderError(
    `No measured mathml rendering for ${kind} name "${name}" — it is not ` +
      "reachable from the AsciiMath transform, and the gem class may override " +
      "to_mathml_without_math_tag. Rendering a carrier default instead would diverge silently.",
    FORMAT,
    kind,
  );
}

/**
 * A deferred option or construct, refused BY NAME (the approved P1 scope
 * contract): the gem renders these, this port does not yet, and silence or
 * a plausible approximation is the one wrong answer. Each named feature has
 * a `TODO.plan/deferred.md` entry with its return trigger.
 */
export function deferredFeatureError(feature: string, detail: string, kind: string): RenderError {
  return new RenderError(
    `The "${feature}" feature of to_mathml is deferred (TODO.plan/deferred.md): ${detail}`,
    FORMAT,
    kind,
  );
}
