/**
 * Mirrors `function/mspace.rb` — `Mspace#to_omml_without_math_tag` (:49):
 * `empty_tag`, the zero-width-space run ECMA-376 uses where there is no bare
 * space element.
 */

import { type NodeOf, plainRun } from "../../formats/omml/render-shared";
import type { XmlElement } from "../../xml/index";

export function renderMspace(_node: NodeOf<"mspace">): XmlElement {
  return plainRun("&#8203;");
}
