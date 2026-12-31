/** Mirrors `function/mspace.rb` — `Mspace#to_html` (:45): always empty. */

import type { NodeOf } from "../../formats/html/render-shared";

export function renderMspace(_node: NodeOf<"mspace">): string {
  return "";
}
