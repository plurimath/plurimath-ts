import {
  type NodeOf,
  ommlSlot,
  present,
  type RenderContext,
  wordRunProperties,
} from "../../formats/omml/render-shared";
import { XmlElement } from "../../xml/index";

export function renderAbs(node: NodeOf<"abs">, context: RenderContext): XmlElement {
  // ECMA-376 CT_DPr is a sequence: begChr?, sepChr?, endChr?, grow?, shp?,
  // ctrlPr?, and the run properties belong to its ctrlPr.
  const properties = new XmlElement("m:dPr").append(
    present(node.openParen) ? null : new XmlElement("m:begChr").setAttribute("m:val", "|"),
    new XmlElement("m:sepChr").setAttribute("m:val", ""),
    present(node.closeParen) ? null : new XmlElement("m:endChr").setAttribute("m:val", "|"),
    new XmlElement("m:grow"),
    new XmlElement("m:ctrlPr").append(wordRunProperties(false)),
  );
  return new XmlElement("m:d").append(
    properties,
    ommlSlot(node.parameterOne, "e", context, node.kind, "abs.parameterOne"),
  );
}
