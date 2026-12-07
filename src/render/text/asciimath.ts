/**
 * Mirrors `function/text.rb` — `Text#to_asciimath` (:28):
 * `"\"#{html_entity_to_unicode(parse_text('asciimath') || parameter_one)}\""` —
 * for asciimath, `parse_text` only unwraps `unicode[:name]` tokens to their
 * names, and the entity references a markup reader kept are decoded
 * (plurimath#683: an entity is neither AsciiMath nor LaTeX). Nil interpolates
 * to nothing; anything but a string dies in `gsub`.
 */

import { RenderError } from "../../core/index";
import { htmlEntityToUnicode } from "../../core/nodes";
import { describeSlot, FORMAT, type NodeOf } from "../../formats/asciimath/render-shared";

export function renderText(node: NodeOf<"text">): string {
  const parameterOne = node.parameterOne;
  if (parameterOne === null || parameterOne === undefined) return '""';
  if (typeof parameterOne !== "string") {
    throw new RenderError(
      `text.parameterOne: holds ${describeSlot(parameterOne)} — the gem raises NoMethodError here`,
      FORMAT,
      "text",
    );
  }
  return `"${htmlEntityToUnicode(parameterOne.replace(/unicode\[:(\w+)\]/g, "$1"))}"`;
}
