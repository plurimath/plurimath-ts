/**
 * Mirrors `function/mspace.rb` — `Mspace#to_mathml_without_math_tag` (:25):
 * `<mspace width="…" height="…" depth="…"/>`, each attribute written only
 * when the field is Ruby-truthy (`attributes[:width] = width if width`; an
 * empty string is truthy in Ruby, so it is written too), in the order Ruby's
 * hash literal builds: width, height, depth. The element carries no children
 * and is always self-closing.
 */

import { type NodeOf, present, setDecodedAttribute } from "../../formats/mathml/render-shared";
import { XmlElement } from "../../xml/index";

const ATTRIBUTES = ["width", "height", "depth"] as const;

export function renderMspace(node: NodeOf<"mspace">): XmlElement {
  const mspace = new XmlElement("mspace");
  for (const name of ATTRIBUTES) {
    const value = node[name];
    if (!present(value)) continue;
    // `XmlNode#[]=` runs every attribute write through the wrapper's entity
    // decode (`html_entity_to_unicode(value.to_s)`).
    setDecodedAttribute(mspace, name, value, node.kind, `mspace.${name}`);
  }
  return mspace;
}
