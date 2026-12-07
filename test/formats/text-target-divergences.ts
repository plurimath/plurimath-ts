/**
 * Corpus cases where the port's LaTeX or AsciiMath bytes are not the pinned
 * row's, and why — for the two `render-parity.spec.ts` corpus layers.
 *
 * A divergence here is never a guess at the gem's bytes. Each entry names the
 * bytes the port writes today (`port`) and the bytes the pinned row records
 * (`gem`), and each is pinned both ways in the specs: a port whose bytes move,
 * or one that starts writing the row's bytes, fails and the entry is revisited.
 * Every entry has an entry in TODO.plan/deferred.md.
 *
 * The difference from `KNOWN_DIVERGENCES` in the OMML and HTML specs is what
 * the row's bytes mean. There the port carries a change the gem made and the
 * pin does not; here the gem REFUSES the target (the testsuite records it in a
 * profile this pin does not select), the pinned row still carries the bytes
 * from before that refusal, and the port does not refuse.
 */

export interface TextTargetDivergence {
  /** The port's exact bytes today. */
  readonly port: string;
  /** The bytes the pinned row records for the gem. */
  readonly gem: string;
  readonly reason: string;
}

const INVISIBLE_SEPARATOR =
  "The gem refuses this row in both text notations: an `actuarial` enclosure has no LaTeX or AsciiMath spelling (writer-fidelity-v2, a profile this pin does not select), so the pinned row still carries the bytes from before that refusal. The port does not refuse the enclosure, and since plurimath#683 writes the invisible separator as a character where it wrote the reference.";

export const TEXT_TARGET_DIVERGENCES: Readonly<
  Record<"asciimath" | "latex", ReadonlyMap<string, TextTargetDivergence>>
> = {
  latex: new Map([
    [
      "mathml-scripts-018",
      { port: "a_{n \u{2063} i}", gem: "a_{n &#x2063; i}", reason: INVISIBLE_SEPARATOR },
    ],
  ]),
  asciimath: new Map([
    [
      "mathml-scripts-018",
      { port: "a_(n \u{2063} i)", gem: "a_(n &#x2063; i)", reason: INVISIBLE_SEPARATOR },
    ],
  ]),
};

/**
 * The same two writers' answers in the port's measured fixtures, where the
 * recorded bytes are not the port's. Two reasons, and no others:
 *
 *  - `pinned-oracle`: the fixture is measured at this port's frozen oracle pin
 *    (plurimath 0.11.20) and CI regenerates it there, so its bytes cannot be
 *    edited in place; plurimath#683 decodes the reference, the port follows
 *    the gem, and the row keeps the pin's bytes until the oracle pin moves.
 *    Each entry's `port` bytes are the gem's own answer at the fix commit,
 *    measured row by row with the oracle.
 *  - `refused-today`: the gem refuses the row today, so neither the pin's
 *    bytes nor the port's are the gem's current answer.
 *
 * Keyed by the fixture, then by a label each spec builds from its own row.
 */
export type FixtureDivergenceWhy = "pinned-oracle" | "refused-today";

export interface FixtureTextDivergence {
  readonly port: string;
  readonly gem: string;
  readonly why: FixtureDivergenceWhy;
}

export const FIXTURE_DIVERGENCE_REASONS: Readonly<Record<FixtureDivergenceWhy, string>> = {
  "pinned-oracle":
    "measured at the frozen oracle pin (plurimath 0.11.20) before plurimath#683 decoded entity references in LaTeX and AsciiMath; the port follows the gem, and the row keeps the pin's bytes until the oracle pin moves",
  "refused-today":
    "the gem refuses the row today (an `actuarial` enclosure has no LaTeX or AsciiMath spelling, writer-fidelity-v2); the fixture was measured before that refusal, the port does not refuse, and since plurimath#683 it writes the invisible separator as a character",
};

export type FixtureWithTextDivergences =
  | "binary-function/render-kinds"
  | "html/model-fixtures"
  | "unitsml/probe-fixtures"
  | "unitsml/standalone-input";

export const FIXTURE_TEXT_DIVERGENCES: Readonly<
  Record<FixtureWithTextDivergences, ReadonlyMap<string, FixtureTextDivergence>>
> = {
  "binary-function/render-kinds": new Map([
    [
      "mathml-menclose-actuarial|asciimath",
      { port: "a_(n \u{2063} i)", gem: "a_(n &#x2063; i)", why: "refused-today" },
    ],
    [
      "mathml-menclose-actuarial|latex",
      { port: "a_{n \u{2063} i}", gem: "a_{n &#x2063; i}", why: "refused-today" },
    ],
  ]),
  "html/model-fixtures": new Map([
    [
      "corpus-html|<i>¯</i><i>x</i>|asciimath",
      { port: '¯ "x"', gem: '&#xaf; "x"', why: "pinned-oracle" },
    ],
    [
      "corpus-html|<i>¯</i><i>x</i>|latex",
      { port: "¯ \\text{x}", gem: "&#xaf; \\text{x}", why: "pinned-oracle" },
    ],
    [
      "corpus-html|<i>¯</i><i>ab</i>|asciimath",
      { port: '¯ "a" "b"', gem: '&#xaf; "a" "b"', why: "pinned-oracle" },
    ],
    [
      "corpus-html|<i>¯</i><i>ab</i>|latex",
      { port: "¯ \\text{a} \\text{b}", gem: "&#xaf; \\text{a} \\text{b}", why: "pinned-oracle" },
    ],
    [
      "corpus-html|<i>¯</i><i>a&#x2b;b</i>|asciimath",
      { port: '¯ "a" + "b"', gem: '&#xaf; "a" + "b"', why: "pinned-oracle" },
    ],
    [
      "corpus-html|<i>¯</i><i>a&#x2b;b</i>|latex",
      {
        port: "¯ \\text{a} + \\text{b}",
        gem: "&#xaf; \\text{a} + \\text{b}",
        why: "pinned-oracle",
      },
    ],
    [
      "corpus-html|<i>¯</i><i><i>¯</i><i>a</i></i>|asciimath",
      { port: '¯ ¯ "a"', gem: '&#xaf; &#xaf; "a"', why: "pinned-oracle" },
    ],
    [
      "corpus-html|<i>¯</i><i><i>¯</i><i>a</i></i>|latex",
      { port: "¯ ¯ \\text{a}", gem: "&#xaf; &#xaf; \\text{a}", why: "pinned-oracle" },
    ],
    ["entities|&quot;|asciimath", { port: '"', gem: "&#x22;", why: "pinned-oracle" }],
    ["entities|&quot;|latex", { port: '"', gem: "&#x22;", why: "pinned-oracle" }],
    ["entities|&a;|asciimath", { port: "&a;", gem: "&#x26;a;", why: "pinned-oracle" }],
    ["entities|&a;|latex", { port: "&a;", gem: "&#x26;a;", why: "pinned-oracle" }],
    [
      "malformed-entities|&#x10FFFF;|asciimath",
      { port: "\u{10FFFF}", gem: "&#x10ffff;", why: "pinned-oracle" },
    ],
    [
      "malformed-entities|&#x10FFFF;|latex",
      { port: "\u{10FFFF}", gem: "&#x10ffff;", why: "pinned-oracle" },
    ],
  ]),
  "unitsml/probe-fixtures": new Map([
    [
      '"unitsml(m/s)"|{"multiplier":"space"}|asciimath',
      {
        port: "rm(m) \u{2062} rm(s)^(- 1)",
        gem: "rm(m) &#x2062; rm(s)^(- 1)",
        why: "pinned-oracle",
      },
    ],
    [
      '"unitsml(m/s)"|{"multiplier":"space"}|latex',
      {
        port: "\\mathrm{m} \u{2062} \\mathrm{s}^{- 1}",
        gem: "\\mathrm{m} &#x2062; \\mathrm{s}^{- 1}",
        why: "pinned-oracle",
      },
    ],
  ]),
  "unitsml/standalone-input": new Map([
    ["uA|asciimath", { port: "rm(µA)", gem: "rm(&#xb5;A)", why: "pinned-oracle" }],
    ["uA|latex", { port: "\\mathrm{µA}", gem: "\\mathrm{&#xb5;A}", why: "pinned-oracle" }],
  ]),
};
