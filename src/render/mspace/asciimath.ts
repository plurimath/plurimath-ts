/** Mirrors `function/mspace.rb` — `Mspace#to_asciimath` (:37): always empty. */

import type { NodeOf } from "../../formats/asciimath/render-shared";

export function renderMspace(_node: NodeOf<"mspace">): string {
  return "";
}
