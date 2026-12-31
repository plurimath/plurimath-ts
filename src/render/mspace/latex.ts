/**
 * Mirrors `function/mspace.rb` — `Mspace#to_latex` (:33): `\hspace{<width>}`
 * when a width is authored (Ruby truthiness, so an empty string still spells
 * the command), the empty string otherwise.
 */

import { type NodeOf, present } from "../../formats/latex/render-shared";

export function renderMspace(node: NodeOf<"mspace">): string {
  return present(node.width) ? `\\hspace{${node.width}}` : "";
}
