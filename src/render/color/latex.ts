/**
 * Mirrors `function/color.rb` — `Color#to_latex` (:41): the first slot
 * through `to_asciimath` with `/\s/` stripped (ASCII whitespace — the
 * no-break space stays); the second through `to_latex`; both nil-safe.
 *
 * The one render that crosses into asciimath: this file duplicates the
 * asciimath fragment that path needs (base symbols — every static symbol
 * class, TODO.plan/deferred.md, "Color renders only the measured AsciiMath
 * fragment" — numbers, quoted text, formula joins) rather than importing the
 * asciimath format (ARCHITECTURE.md §3, no cross-format imports); an operand
 * whose node KIND this fragment does not handle (a `fontStyle` or `fenced`
 * composite, whose asciimath render is a full sub-render this format does
 * not own) raises rather than diverging.
 */

import { RenderError } from "../../core/index";
import { htmlEntityToUnicode } from "../../core/nodes";
import { NODE_SPECS } from "../../core/normalize";
import { rubyArrayInspectOrThrow } from "../../core/ruby-semantics";
import {
  classBasename,
  describeSlot,
  FORMAT,
  interpolatedValue,
  isNode,
  type NodeOf,
  nilSafe,
  type RenderContext,
  s,
  stripRubyWhitespace,
} from "../../formats/latex/render-shared";
import { LATEX_COLOR_ASCIIMATH_SYMBOLS } from "../../generated/latex/render-tables";
import { VALUE_RENDERED_SYMBOL_IDS } from "../symbol/latex";

/**
 * The asciimath renders `Color#to_latex` needs for its first slot, for
 * every static symbol id — generated per id and verified through a full
 * Color render, the same measurement `MATHML_COLOR_SYMBOL_LITERALS`
 * re-emits mathml-side (their two generated copies are byte-identical, so
 * they cannot drift apart). An id outside this table would raise a
 * parity-gap RenderError, but none is: `static_symbol_classes` is
 * exhaustive over the ids a parsed symbol can carry.
 */
const COLOR_ASCIIMATH_SYMBOLS: ReadonlyMap<string, string> = LATEX_COLOR_ASCIIMATH_SYMBOLS;

export function renderColor(node: NodeOf<"color">, context: RenderContext): string {
  // `Color#to_latex` (`color.rb:41`): the first slot through to_asciimath
  // with `/\s/` stripped; the second through to_latex; both nil-safe.
  const one =
    node.parameterOne === null || node.parameterOne === undefined
      ? ""
      : stripRubyWhitespace(s(colorAsciimathValue(node.parameterOne, "color.parameterOne", true)));
  const two = nilSafe(node.parameterTwo, context, "color.parameterTwo");
  // A background colour is spelled as a LaTeX colorbox (`Color#to_latex`).
  if (
    node.options?.backgroundcolor !== null &&
    node.options?.backgroundcolor !== undefined &&
    node.options?.backgroundcolor !== false
  ) {
    return `\\colorbox{${one}}{${two}}`;
  }
  return `{\\color{${one}} ${two}}`;
}

/**
 * The minimal `to_asciimath` fragment `Color`'s first slot needs, duplicated
 * from the asciimath renderer rather than imported (§3; see the module
 * header). Every branch is oracle-measured (probe_tables.rb `color/*`); an
 * operand outside them is a parity gap and raises.
 *
 * `topLevel` marks the slot the gsub strip runs on DIRECTLY: a top-level
 * base symbol answers `to_asciimath` with its raw value, so a non-string
 * there crashes the gem's `&.gsub` (NoMethodError — probe
 * probe-latex-degenerate.rb, 2026-08-10: color-symbol-forced-true/nan/int-5
 * all raise), where the SAME symbol nested in a formula is `to_s`'d by the
 * join first and renders (color-formula-forced-true =>
 * `"{\color{true} x}"`). The admission is per level, exactly as probed.
 */
function colorAsciimathValue(value: unknown, at: string, topLevel = false): string | null {
  if (!isNode(value)) {
    throw new RenderError(
      `${at}: cannot render ${describeSlot(value)} — the gem raises NoMethodError here`,
      FORMAT,
      "color",
    );
  }
  switch (value.kind) {
    case "symbol": {
      const id = value.id ?? classBasename(NODE_SPECS.symbol.rubyClass);
      if (VALUE_RENDERED_SYMBOL_IDS.has(id)) {
        // `Symbols::Symbol#to_asciimath`: `value.nil? ? "" : value`, the
        // value's entity references decoded (plurimath#683).
        if (topLevel && value.value !== null && value.value !== undefined) {
          if (typeof value.value !== "string") {
            throw new RenderError(
              `${at}: holds ${describeSlot(value.value)} — the gem's color strip sends ` +
                "gsub to the raw to_asciimath answer, and only a string answers it " +
                "(NoMethodError there)",
              FORMAT,
              "color",
            );
          }
          return htmlEntityToUnicode(value.value);
        }
        return htmlEntityToUnicode(interpolatedValue(value.value, "color", at));
      }
      const literal = COLOR_ASCIIMATH_SYMBOLS.get(id);
      if (literal !== undefined) return literal;
      throw new RenderError(
        `color.parameterOne: no measured asciimath value for symbol id "${id}" — ` +
          "the gem renders this slot through to_asciimath, and this renderer " +
          "carries only the measured slice (see COLOR_ASCIIMATH_SYMBOLS).",
        FORMAT,
        "color",
      );
    }
    case "number": {
      // `Number#to_asciimath` rides the same `Formatter::Numbers::TextRenderer`
      // as its latex twin, whose non-`FormattedNumber` arm is `result.to_s`
      // (`text_renderer.rb:25`) — and for an Array that `to_s` IS `inspect`.
      // So a list HERE renders, where a bare list in the slot itself crashes
      // the gem: measured on the pinned oracle `00c52783`,
      // `Color(Number([]), Symbol("x")).to_latex(options: {})` is
      // `"{\color{[]} x}"`, while `Color([], Symbol("x"))` raises
      // NoMethodError (undefined method `to_asciimath` for an instance of
      // Array). The admission is the NUMBER's, not the slot's, which is why
      // it sits in this branch and not beside the `isNode` guard above.
      //
      // The `/\s/` strip in `renderColor` runs on the finished string, so a
      // separator space vanishes exactly as the gem's does — `[nil, nil]`
      // renders `"{\color{[nil,nil]} x}"` — and so does a space INSIDE an
      // element: `["a b"]` renders `'{\color{["ab"]} x}'`. A `\n` inside an
      // element survives, because inspect already turned it into `\` and `n`.
      const number: unknown = value.value;
      if (Array.isArray(number)) {
        return rubyArrayInspectOrThrow(number, FORMAT, "color", `${at}.value`);
      }
      return interpolatedValue(number, "color", at);
    }
    case "text": {
      // `Text#to_asciimath`: quoted, `unicode[:name]` unwrapped, entities decoded.
      const text = value.parameterOne;
      if (text === null || text === undefined) return '""';
      if (typeof text !== "string") {
        throw new RenderError(
          `${at}: text holds ${describeSlot(text)} — the gem raises NoMethodError here`,
          FORMAT,
          "color",
        );
      }
      return `"${htmlEntityToUnicode(text.replace(/unicode\[:(\w+)\]/g, "$1"))}"`;
    }
    case "formula":
    case "mrow": {
      const list = value.value;
      if (!Array.isArray(list)) {
        throw new RenderError(
          `${at}.value: is ${describeSlot(list)}, not a list — the gem raises NoMethodError here`,
          FORMAT,
          "color",
        );
      }
      return list.map((item) => s(colorAsciimathValue(item, `${at}.value`))).join(" ");
    }
    default:
      throw new RenderError(
        `color.parameterOne: no measured asciimath rendering for a "${value.kind}" node — ` +
          "the gem renders this slot through to_asciimath, and this renderer " +
          "carries only the measured fragment (see colorAsciimathValue).",
        FORMAT,
        "color",
      );
  }
}
