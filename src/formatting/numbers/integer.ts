/**
 * `Formatter::Numbers::Integer` (`integer.rb`) — the integer side's hex
 * capitalization, padding and digit grouping (`Integer#format_groups`). The
 * base conversion (`number_to_base`) is `base-notation.ts`'s `numberToBase`,
 * applied by `number-renderer.ts` before the fraction step.
 *
 * Grouping, as the gem states it (`Integer::HANGING_MODES`, `format_groups`):
 *
 *   - the least-significant group is `groupDigits` wide; every group above it
 *     is `secondaryGroupDigits` wide when that is positive (CLDR
 *     `secondaryGroupingSize` — the Indian 3-2-2 pattern), else `groupDigits`;
 *   - CLDR `minimumGroupingDigits` (UTS #35): a number with fewer than
 *     `minimumGroupingDigits + groupDigits` digits is not grouped at all —
 *     counted on the PADDED digit string, because the gem pads first;
 *   - `hanging` — BIPM SI Brochure §5.4.4: `"isolate"` (the default) keeps a
 *     lone leading digit on its own (`1 234`), `"fold"` merges it into the next
 *     group (`1234`) — but only when there are exactly two groups, so
 *     `12345` is still `12 345` and `1234567` is `1 234 567`.
 *
 * Every length here is a count of characters, as Ruby's `String#length` is,
 * so the digits are handled as code points: a padding character outside the
 * BMP is one digit to the gem and must be one here too.
 */

import { type BaseNotation, capitalizeHexDigits } from "./base-notation";

/** `Integer::HANGING_MODES`. */
export const HANGING_MODES = ["isolate", "fold"] as const;
export type Hanging = (typeof HANGING_MODES)[number];

export interface IntegerFormat {
  readonly baseNotation: BaseNotation;
  readonly group: string;
  readonly groupDigits: number;
  /** CLDR `secondaryGroupingSize`: the width of every group above the first; `0` = none. */
  readonly secondaryGroupDigits: number;
  /** CLDR `minimumGroupingDigits` (UTS #35); `1` is the CLDR default. */
  readonly minimumGroupingDigits: number;
  /** `FormatOptions#hanging`: `"isolate"` (the default) or `"fold"`. */
  readonly hanging: Hanging;
  readonly padding: string;
  readonly paddingDigits: number;
  readonly paddingGroupDigits: number;
}

/** `Integer#padding_target_width` (`integer.rb:59`). */
function paddingTargetWidth(length: number, format: IntegerFormat): number {
  let width = length;
  if (format.paddingDigits > 0) width = Math.max(width, format.paddingDigits);
  if (format.paddingGroupDigits <= 0) return width;

  const remainder = width % format.paddingGroupDigits;
  return remainder === 0 ? width : width + format.paddingGroupDigits - remainder;
}

/** `Integer#pad_integer` — left-pad with the padding character up to the target width. */
function padInteger(digits: readonly string[], format: IntegerFormat): readonly string[] {
  const target = paddingTargetWidth(digits.length, format);
  return target > digits.length
    ? [...format.padding.repeat(target - digits.length), ...digits]
    : digits;
}

/** `Integer#chop_group` (`integer.rb:53`): the last `size` characters, or the whole string when shorter. */
function chopGroup(chars: readonly string[], size: number): readonly string[] {
  return chars.slice(Math.max(chars.length - size, 0));
}

/**
 * `Integer#fold_hanging_digit` (`integer.rb:85`): under `fold`, a lone leading
 * digit joins the one group behind it — only when there are exactly two groups.
 */
function foldHangingDigit(tokens: string[], hanging: Hanging): void {
  if (hanging !== "fold") return;
  const leading = tokens[tokens.length - 1] as string;
  if (tokens.length !== 2 || [...leading].length !== 1) return;

  tokens.pop();
  tokens[0] = leading + tokens[0];
}

/**
 * `Integer#format_groups` (`integer.rb:24`): capitalize (`numbers_only`), pad,
 * then chop groups off the right — `groupDigits` first, then
 * `secondaryGroupDigits` — and join them with the group marker.
 * `groupDigits: 0` disables grouping (the padding still applies).
 */
export function formatIntegerGroups(integerDigits: string, format: IntegerFormat): string {
  let chars = padInteger([...capitalizeHexDigits(integerDigits, format.baseNotation)], format);
  const size = format.groupDigits;
  if (size <= 0 || chars.length < format.minimumGroupingDigits + size) {
    return chars.join("");
  }

  const tokens: string[] = [];
  let groupSize = size;
  while (chars.length > 0) {
    const token = chopGroup(chars, groupSize);
    tokens.push(token.join(""));
    chars = chars.slice(0, chars.length - token.length);
    if (format.secondaryGroupDigits > 0) groupSize = format.secondaryGroupDigits;
  }
  foldHangingDigit(tokens, format.hanging);
  return tokens.reverse().join(format.group);
}
