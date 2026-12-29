/**
 * Mirrors `function/unary_function.rb` — `UnaryFunction#to_latex` (:61) and
 * `#latex_value` (:221) — plus the name arms for the gem classes the census
 * folds into this carrier with their *own* `to_latex` overrides: `left.rb`
 * (:30), `right.rb` (:30), `glb.rb` (:11), `lcm.rb` (:25), `mbox.rb` (:15),
 * `tr.rb` (:33). Every other name in `MEASURED_UNARY_NAMES` below renders the
 * carrier default.
 *
 * Measured pins worth naming, because source-reading gets them wrong:
 * `Glb` and `Lcm` render with no backslash (`glb{x}`, `lcm{x}`); every other
 * unary name gets `\\#{class_name}{…}` with arrays joined by " ".
 * `Left`/`Right` map their stored paren through
 * `Latex::Constants::LEFT_RIGHT_PARENTHESIS.invert` with `.` on a miss — a
 * node in the slot is a hash-lookup miss (`.`), never an inspect leak, so
 * unlike the asciimath side there is nothing to refuse.
 */

import type { MathNode, NodeOptions, NodeParameter } from "../../core/index";
import { RenderError } from "../../core/index";
import {
  describeSlot,
  FORMAT,
  interpolatedValue,
  isNode,
  isPipeSymbol,
  type NodeOf,
  type RenderContext,
  renderChild,
  s,
  unreachableName,
} from "../../formats/latex/render-shared";
import {
  LATEX_LEFT_RIGHT_PARENS,
  LATEX_UNARY_CARRIER_NAMES,
} from "../../generated/latex/render-tables";

/**
 * `Latex::Constants::LEFT_RIGHT_PARENTHESIS.invert`, generated row by row
 * through `Left`/`Right` renders on the oracle. This is the complete
 * inverted constant — `&#x2016;` maps to `\|` because Ruby's `Hash#invert`
 * keeps the LAST key for a duplicated value — so any string missing here is
 * a genuine gem-side miss, which renders `.`.
 */
const LEFT_RIGHT_PARENS: ReadonlyMap<string, string> = LATEX_LEFT_RIGHT_PARENS;

/**
 * The class names this carrier has measured behaviour for. Three sources,
 * and only the first is generated:
 *
 *   - the AsciiMath-reachable set — every `get_class` basename from the
 *     generated reachability census with this carrier (the latex-owned
 *     projection, `LATEX_UNARY_CARRIER_NAMES`);
 *   - `Tr`, which the transform constructs directly without `get_class`
 *     (`newTr` in `../../formats/asciimath/transform.ts`);
 *   - `Hom`, which the transform never constructs at all, but whose
 *     `to_latex` is the carrier's own, so `renderUnaryDefault` below
 *     already emits the gem's bytes.
 *
 * `Hom` is measured, not read off the class list: on the pinned oracle
 * `Hom.instance_method(:to_latex).owner` is `UnaryFunction`, and of the 48
 * classes the census aliases onto this carrier it is the only one both
 * outside the reachable set and carrier-default here. It takes the
 * backslash, unlike `Glb`/`Lcm` above: `Hom.new(Symbol("x"))` renders
 * `"\\hom{x}"` and `Hom.new(nil)` renders `"\\hom{}"`.
 *
 * A name outside the set raises rather than rendering the carrier default,
 * because the gem class it denotes may override `to_latex`
 * (`unreachableName` in `../../formats/latex/render-shared.ts`).
 *
 * The last two entries are gem-derived data typed by hand — the exception
 * `TODO.plan/deferred.md` records under "The carrier name-guard sets are
 * partly hand-listed"; both are held by behavioural pins in
 * `test/formats/latex/renderer.spec.ts`.
 */
const MEASURED_UNARY_NAMES: ReadonlySet<string> = new Set([
  ...LATEX_UNARY_CARRIER_NAMES,
  "Tr",
  "Hom",
]);

/**
 * The codepoints `String#inspect` writes as a NAMED escape rather than as
 * `\uXXXX`, measured in the sweep `inspectString` below describes.
 */
const INSPECT_NAMED_ESCAPES: ReadonlyMap<number, string> = new Map([
  [0x07, "\\a"],
  [0x08, "\\b"],
  [0x09, "\\t"],
  [0x0a, "\\n"],
  [0x0b, "\\v"],
  [0x0c, "\\f"],
  [0x0d, "\\r"],
  [0x1b, "\\e"],
  [0x22, '\\"'],
  [0x5c, "\\\\"],
]);

/**
 * `Array#inspect` — what `"#{array}"` actually produces — for the element
 * shapes measured on the pinned oracle `00c52783`, and `null` for anything
 * else, which the caller turns into the shared judge's refusal.
 *
 * Reproducing this is not optional here: `Mbox#to_latex` interpolates its slot
 * raw, so a list in the slot reaches Ruby's `inspect` and is rendered rather
 * than refused. Measured, `Mbox.new([nil]).to_latex` is `"\\mbox{[nil]}"`,
 * `[[]]` is `"\\mbox{[[]]}"` and `["x"]` is `"\\mbox{[\"x\"]}"`. Only the
 * ELEMENTS decide: an empty list is not a special case, and a non-empty one is
 * not automatically unreproducible.
 *
 * What is admitted:
 *
 *   - `nil`, `true`, `false` — `"nil"`, `"true"`, `"false"`, measured;
 *   - nested arrays, recursively, joined by `", "` (measured: `[nil, nil]` is
 *     `"[nil, nil]"`, comma AND space);
 *   - strings, through `inspectString` below;
 *   - the NON-FINITE numbers. Measured, `[Float::INFINITY]` is
 *     `"[Infinity]"`, `[-Float::INFINITY]` is `"[-Infinity]"` and
 *     `[Float::NAN]` is `"[NaN]"`, which is exactly what JavaScript's
 *     `String()` gives. `interpolatedValue` admits the same three at the top
 *     of the slot, and this is the same judgement one level down;
 *   - the EMPTY hash, `"{}"` (measured, and `{}` nested or beside other
 *     elements too).
 *
 * And what is refused:
 *
 *   - every FINITE number. This one is a CONSERVATIVE POLICY, not a claim that
 *     each finite value is ambiguous, and saying so is the point: plenty of
 *     them are perfectly reproducible. Measured, `[0.5]`, `[-0.5]`, `[1.25]`,
 *     `[0.1]`, `[0.000123]` and `[1234567890.5]` all inspect exactly as
 *     JavaScript's `String()` spells them, and refusing those loses nothing
 *     but capability.
 *
 *     The tempting narrower rule — "a number with a fractional part cannot be
 *     an Integer, so admit it" — was measured and does NOT hold. Ruby's
 *     `Float#to_s` turns exponential below 1e-4 while JavaScript's turns at
 *     1e-6, and the two spell an exponent differently even where both use one:
 *
 *       1e-5    ruby "1.0e-05"   js "0.00001"
 *       1e-6    ruby "1.0e-06"   js "0.000001"
 *       1e-7    ruby "1.0e-07"   js "1e-7"
 *       1.5e-7  ruby "1.5e-07"   js "1.5e-7"
 *
 *     All four have a fractional part, so that rule would emit invented bytes
 *     for every one of them. A correct rule exists — non-integral AND at least
 *     1e-4 in magnitude — but its threshold is Ruby's, inferred from a handful
 *     of points rather than derived, and getting it wrong means wrong bytes
 *     where the blanket refusal only means a loud `RenderError`. A smaller
 *     true rule beats a larger one that needs an exception.
 *
 *     The integral case is the one that is genuinely undecidable: `[5]` and
 *     `[5.0]` inspect as `"[5]"` and `"[5.0]"` from the same JavaScript value.
 *     `interpolatedValue` refuses finite numbers at the top of the slot on the
 *     same policy, and the two staying consistent is deliberate;
 *   - a node. Its inspect embeds a heap address, which is nondeterministic;
 *   - a NON-EMPTY hash. Measured, `[{a: 1}]` inspects as `"[{a: 1}]"` with a
 *     Symbol key and `[{"a" => 1}]` as `"[{\"a\" => 1}]"` with a String one;
 *     a JavaScript object key carries no such distinction. (The unicodemath
 *     side assumes Symbol keys instead — TODO.plan/deferred.md, "Ruby Float vs
 *     JavaScript number in option interpolation". Refusing is the choice
 *     available here, where there is no option-shaped precedent to lean on.)
 */
function rubyInspect(value: unknown): string | null {
  if (value === null || value === undefined) return "nil";
  if (value === true) return "true";
  if (value === false) return "false";
  if (typeof value === "string") return inspectString(value);
  if (typeof value === "number") return Number.isFinite(value) ? null : String(value);
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const item of value) {
      const part = rubyInspect(item);
      if (part === null) return null;
      parts.push(part);
    }
    return `[${parts.join(", ")}]`;
  }
  // A hash, but only the empty one — `isNode` keeps a node out, and a node is
  // the only other object shape a slot can hold.
  if (typeof value === "object" && !isNode(value) && Object.keys(value).length === 0) return "{}";
  return null;
}

/**
 * `String#inspect`, from an exhaustive sweep of U+0000..U+02FF on the pinned
 * oracle `00c52783` — every codepoint in that range whose inspect body is not
 * the character itself, and there are 67 of them.
 *
 * The rules, all from that sweep:
 *
 *   - `"` and `\` take a backslash;
 *   - `#` takes one ONLY before `{`, `$` or `@` — `"a#x"` inspects as `"a#x"`,
 *     `'a#{b}'` as `"a\#{b}"`;
 *   - U+0007..U+000D and U+001B have named forms (`\a \b \t \n \v \f \r \e`);
 *   - every other codepoint below U+0020, plus U+007F..U+009F, is `\uXXXX`
 *     with FOUR digits and UPPERCASE hex — `\u001A`, not `\u001a`;
 *   - U+00A0..U+02FF pass through verbatim (é is `"é"`, not an escape).
 *
 * `JSON.stringify` is close but not equal, and the difference was overstated
 * here before: comparing its body against Ruby's over all 768 swept
 * codepoints, **725 agree and 43 do not**. `\n`, `\t`, `\b`, `\f`, `\r`,
 * `\"`, `\\` and U+0000..U+0006 and U+0010..U+0019 are spelled identically by
 * both — the hex ones because their four digits hold no letter for the case to
 * differ on. The 43 that differ are exactly:
 *
 *   - U+0007, U+000B and U+001B, where Ruby writes the named `\a`, `\v` and
 *     `\e` and JSON writes hex;
 *   - U+000E, U+000F, U+001A and U+001C..U+001F — seven codepoints whose hex
 *     digits DO hold a letter, so Ruby's uppercase and JSON's lowercase part;
 *   - all 33 of U+007F..U+009F, which Ruby escapes and JSON leaves bare.
 *
 * Nothing in U+0020..U+007E differs, and nothing above U+009F does. The `#`
 * lookahead is a further difference, but a two-character one rather than a
 * codepoint, so it is outside that count.
 *
 * Above U+02FF the answer is `null`, refusing rather than guessing. That
 * ceiling is this sweep's, not a fact about Ruby: measured, `"π"` inspects as
 * `"π"` and would render fine, while U+10FFFF inspects as `"\u{10FFFF}"` — a
 * BRACED form this table does not carry. Ruby's rule up there is about which
 * codepoints it considers printable, and pinning that needs its own sweep.
 */
function inspectString(value: string): string | null {
  let out = "";
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index] as string;
    const codepoint = character.codePointAt(0) as number;
    if (codepoint > 0x2ff) return null;
    const named = INSPECT_NAMED_ESCAPES.get(codepoint);
    if (named !== undefined) {
      out += named;
      continue;
    }
    if (codepoint < 0x20 || (codepoint >= 0x7f && codepoint <= 0x9f)) {
      out += `\\u${codepoint.toString(16).toUpperCase().padStart(4, "0")}`;
      continue;
    }
    // `#` is escaped only where Ruby would have read an interpolation.
    if (character === "#" && ["{", "$", "@"].includes(value[index + 1] ?? "")) {
      out += "\\#";
      continue;
    }
    out += character;
  }
  return `"${out}"`;
}

export function renderUnaryFunction(
  node: NodeOf<"unaryFunction">,
  context: RenderContext,
): string | null {
  const name = node.name;
  switch (name) {
    case "None":
      // `none.rb:9`: `def to_latex(**); end` — nil, kept as nil (`Nary.new(
      // None.new)` renders "\\int", measured).
      return null;
    case "Left":
    case "Right": {
      // `"\\left #{latex_paren}"` (`left.rb:30`): the stored paren through
      // the inverted constant, `.` on any miss — including a NODE in the
      // slot, which is a hash-lookup miss in Ruby (measured).
      const keyword = name === "Left" ? "\\left" : "\\right";
      const paren = node.parameterOne;
      const mapped = typeof paren === "string" ? (LEFT_RIGHT_PARENS.get(paren) ?? ".") : ".";
      return `${keyword} ${mapped}`;
    }
    case "Glb":
    case "Lcm":
      // `"glb{…}"`, `"lcm{…}"` — no backslash (`glb.rb:11`, `lcm.rb:25`).
      return `${name.toLowerCase()}{${s(latexValue(node.parameterOne, context, `${name.toLowerCase()}.parameterOne`))}}`;
    case "Mbox": {
      // `mbox.rb:15-17`: `"\\mbox{#{parameter_one}}"`. Raw interpolation, so
      // this is one of the two Mbox overrides that do NOT delegate to `Text` —
      // `Text#to_latex` writes `\text{…}`, and delegating would have emitted
      // the wrong command. (`to_html`, which hands back `parameter_one`
      // itself, is the other; the remaining four do delegate.) It is not
      // `latex_value` either: no child is rendered, so this takes the same
      // interpolation judge `Left`/`Right` take on the asciimath side.
      //
      // Measured on the pinned oracle `00c52783`: `Mbox.new("hi")` →
      // `"\\mbox{hi}"`, `Mbox.new("a b")` → `"\\mbox{a b}"`, `Mbox.new(nil)`
      // and `Mbox.new("")` → `"\\mbox{}"`, `Mbox.new(5)` → `"\\mbox{5}"`,
      // `Mbox.new(true)` → `"\\mbox{true}"` — an integer and a boolean write
      // their own bytes, NOT empty braces. A NODE interpolates Ruby's default
      // `Object#to_s`, a heap address
      // (`"\\mbox{#<Plurimath::Math::Symbols::Symbol:0x00007a71...>}"`), which
      // is not reproducible and which `interpolatedValue` refuses.
      const slot = node.parameterOne;
      // Composites are answered HERE rather than inside `interpolatedValue`,
      // which also serves `../number/latex.ts` and `../color/latex.ts`. Those
      // slots do NOT reach Ruby through a bare `"#{}"`: `Number#to_latex` goes
      // through `Formatter::Numbers::TextRenderer`, and Color's nested raw
      // symbol list goes through a join that answers `""` for `[]`. A list
      // means a different thing at each of the three, so widening the shared
      // judge would have been wrong at two of them.
      //
      // Arrays AND hashes, because `to_s` on both IS `inspect` — measured,
      // `Mbox.new({}).to_latex` is `"\\mbox{{}}"`. Scalars are deliberately
      // not routed here: `"#{}"` on a String is the string itself, not its
      // quoted inspect, so they keep going to the judge below.
      if (Array.isArray(slot) || (typeof slot === "object" && slot !== null && !isNode(slot))) {
        const inspected = rubyInspect(slot);
        // A list holding something Ruby renders unreproducibly falls through
        // to the shared judge, which refuses every array with the reason that
        // covers it.
        if (inspected !== null) return `\\mbox{${inspected}}`;
      }
      return `\\mbox{${interpolatedValue(slot, node.kind, "mbox.parameterOne")}}`;
    }
    case "Phantom":
      // `phantom.rb:15`: `"\\#{class_name}{#{latex_value}}"` — the carrier
      // default's own line, repeated in the class.
      return renderUnaryDefault("phantom", node.parameterOne, context);
    case "Substack": {
      // `substack.rb:19`: `"\\substack{#{compact.map(to_latex).join(' \\\\ ')}}"`.
      // An absent slot leaves the braces empty (`&.`); a non-list slot dies in
      // `compact`.
      const rows = node.parameterOne;
      if (rows === null || rows === undefined) return "\\substack{}";
      if (!Array.isArray(rows)) {
        throw new RenderError(
          `substack.parameterOne: is ${describeSlot(rows)}, not a list — the gem raises NoMethodError on compact`,
          FORMAT,
          node.kind,
        );
      }
      const rendered = rows
        .filter((row) => row !== null && row !== undefined)
        .map((row) => s(renderChild(row, context, "substack.parameterOne")));
      return `\\substack{${rendered.join(" \\\\ ")}}`;
    }
    case "Tr":
      return renderTr(node, context);
    case "Longdiv":
    case "Scarries":
      // `longdiv.rb:12-14`, `scarries.rb:13-15`: `latex_value(options:)` alone
      // — no `\#{class_name}{...}` wrapper.
      return s(latexValue(node.parameterOne, context, `${name.toLowerCase()}.parameterOne`));
    case "Merror":
    case "Msline":
      // `merror.rb:9`, `msline.rb:9`: `def to_latex(**); end` — always nil.
      return "";
    case "Msgroup":
      // `msgroup.rb:14-16`: `parameter_one.map { |param| param.to_latex(options:) }.join` —
      // a strict list, no `&.` per member, no separator.
      return renderMsgroupList(node.parameterOne, context, node.kind);
    case "Mglyph":
      // `mglyph.rb:13-15`: `parameter_one[:alt]` — the alt attribute alone.
      return mglyphAlt(node.parameterOne, node.kind);
    case "Ms":
      // `ms.rb:13-15`: `"\\text{#{lquote}#{parameter_one}#{rquote}}"` — the
      // authored quotes when present, the typographic default otherwise.
      return `\\text{${msQuote(node, "lquote", "“")}${msValue(node.parameterOne, node.kind)}${msQuote(node, "rquote", "”")}}`;
    default:
      if (!MEASURED_UNARY_NAMES.has(name)) throw unreachableName(node.kind, name);
      return renderUnaryDefault(name.toLowerCase(), node.parameterOne, context);
  }
}

/**
 * `UnaryFunction#to_latex` (`unary_function.rb:61`):
 * `"\\#{class_name}{#{latex_value}}"`. Exported for the kind files of gem
 * classes that inherit it unchanged (`../sqrt/latex.ts`, `../abs/latex.ts`, ...).
 */
export function renderUnaryDefault(
  className: string,
  parameterOne: NodeParameter | undefined,
  context: RenderContext,
): string {
  return `\\${className}{${s(latexValue(parameterOne, context, `${className}.parameterOne`))}}`;
}

/**
 * `UnaryFunction#latex_value` (`unary_function.rb:221`): nil stays nil, a
 * list compacts and joins with " " (asciimath joins with "" — measured
 * difference), anything else renders directly. Exported for the inheriting
 * kind files (`../ceil/latex.ts`, `../mpadded/latex.ts`, `../linebreak/latex.ts`).
 */
export function latexValue(
  value: NodeParameter | undefined,
  context: RenderContext,
  at: string,
): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== null && item !== undefined)
      .map((item) => s(renderChild(item, context, at)))
      .join(" ");
  }
  return renderChild(value, context, at);
}

function renderTr(node: NodeOf<"unaryFunction">, context: RenderContext): string {
  // `Tr#to_latex` (`tr.rb:33`): drop the `|` tds (either the td itself, or
  // its first cell), then join with " & ". The second reject check reads
  // `td.parameter_one.first`, so a td without a cell LIST crashes in the gem.
  const tds = node.parameterOne;
  if (!Array.isArray(tds)) {
    throw new RenderError(
      `tr.parameterOne: is ${describeSlot(tds)}, not a list — the gem raises NoMethodError here`,
      FORMAT,
      node.kind,
    );
  }
  const kept: MathNode[] = [];
  for (const td of tds) {
    if (isPipeSymbol(td)) continue;
    const cells = isNode(td) ? (td as { readonly parameterOne?: unknown }).parameterOne : undefined;
    if (!Array.isArray(cells)) {
      throw new RenderError(
        `tr.parameterOne: a td holds ${describeSlot(cells)} instead of a cell list — ` +
          "the gem raises NoMethodError here",
        FORMAT,
        node.kind,
      );
    }
    if (cells.length > 0 && isPipeSymbol(cells[0])) continue;
    kept.push(td as MathNode);
  }
  return kept.map((td) => s(renderChild(td, context, "tr.parameterOne"))).join(" & ");
}

/**
 * `Msgroup#to_latex` (`msgroup.rb:14-16`): `parameter_one.map { |param|
 * param.to_latex(options:) }.join`. Like the asciimath twin, the slot must be
 * a list and each member is read without `&.`.
 */
function renderMsgroupList(
  value: NodeParameter | undefined,
  context: RenderContext,
  kind: string,
): string {
  if (!Array.isArray(value)) {
    throw new RenderError(
      `msgroup.parameterOne: is ${describeSlot(value)}, not a list — the gem raises NoMethodError calling map`,
      FORMAT,
      kind,
    );
  }
  return value
    .map((item, index) => {
      if (item === null || item === undefined) {
        throw new RenderError(
          `msgroup.parameterOne[${index}]: is nil — the gem raises NoMethodError calling to_latex on it`,
          FORMAT,
          kind,
        );
      }
      return s(renderChild(item, context, `msgroup.parameterOne[${index}]`));
    })
    .join("");
}

/** The slot as an options record — `Mglyph.new`'s default and the only shape measured. */
function mglyphRecord(value: NodeParameter | undefined, kind: string): NodeOptions {
  if (
    value !== null &&
    value !== undefined &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !("kind" in value)
  ) {
    return value as NodeOptions;
  }
  throw new RenderError(
    `mglyph.parameterOne: is ${describeSlot(value)}, not an options record — the gem calls [] on it, ` +
      "which raises for anything else",
    FORMAT,
    kind,
  );
}

/** `mglyph.rb:13-15`: `parameter_one[:alt]`, interpolated raw; an absent key is nil → `""`. */
function mglyphAlt(value: NodeParameter | undefined, kind: string): string {
  const alt = mglyphRecord(value, kind).alt;
  if (alt === null || alt === undefined) return "";
  if (typeof alt === "string") return alt;
  throw new RenderError(
    `mglyph.parameterOne.alt: is ${describeSlot(alt)}, not a string — the gem interpolates it raw, ` +
      "and only a string is measured",
    FORMAT,
    kind,
  );
}

/** The authored MathML quote when the model carries one, the default otherwise. */
function msQuote(node: NodeOf<"unaryFunction">, key: string, fallback: string): string {
  const value = node.options?.[key];
  if (value === undefined || value === null) return fallback;
  if (typeof value === "string") return value;
  throw new RenderError(
    `ms.options.${key}: is ${describeSlot(value)} — only a string is measured`,
    FORMAT,
    node.kind,
  );
}

/** `ms.rb:13-15`: `parameter_one` interpolated raw; only nil and a string are measured. */
function msValue(value: NodeParameter | undefined, kind: string): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  throw new RenderError(
    `ms.parameterOne: is ${describeSlot(value)} — only a string or nil is measured; interpolating ` +
      "anything else risks a non-reproducible #inspect",
    FORMAT,
    kind,
  );
}
