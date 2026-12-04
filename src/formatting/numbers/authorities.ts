/**
 * `Formatter::Numbers::Authorities` (`authorities.rb`) — the number
 * authorities: how a publishing authority typesets numbers, as data in the
 * formatter's own option vocabulary. An authority is opt-in (`authority`) and
 * never changes the default output; the locale's CLDR number config stays the
 * layer it is merged over.
 *
 * The DATA is generated (`../generated/authorities.ts`, from the Ruby SSOT's
 * `exports/number-formatter.json` — the hand-table law `authorities.rb` states:
 * every runtime derives its table from the one file). This module is
 * `Authority`'s behaviour over it: the option chain (`inherits` ⊕
 * `languages[locale]` ⊕ own) and the named formats (`extends` chains, names
 * normalized `_` → `-`), with the gem's two refusals.
 */

import { unknownNumberAuthority, unknownNumberFormat } from "../errors";
import {
  AUTHORITY_IDS,
  type AuthorityOptions,
  NUMBER_AUTHORITIES,
  type NumberAuthority,
} from "../generated/authorities";

/** `Authorities.ids` (`authorities.rb:65`), in the declaration order the unknown-authority refusal lists. */
export function authorityIds(): readonly string[] {
  return AUTHORITY_IDS;
}

/**
 * `Authorities.fetch` (`authorities.rb:70`): the record for a String/Symbol
 * id; anything else is taken as its `to_s`, and an unknown id fails loudly
 * with the known set.
 *
 * @throws the `:unknown_number_authority` `ConfigurationError` (`../errors.ts`)
 */
export function fetchAuthority(id: unknown, format: string): NumberAuthority {
  const key = typeof id === "string" ? id : String(id);
  const record = NUMBER_AUTHORITIES.get(key);
  if (record === undefined) throw unknownNumberAuthority(key, AUTHORITY_IDS, format);
  return record;
}

/** `Authority#language_options` (`authorities.rb:127`): the language key, then its primary subtag, else nothing. */
function languageOptions(record: NumberAuthority, locale: string): AuthorityOptions {
  return record.languages.get(locale) ?? record.languages.get(locale.split("-")[0] as string) ?? {};
}

/**
 * `Authority#options_for` (`authorities.rb:98`): the inherited authority's
 * options for the locale first, then the language's, then the authority's own
 * — later layers win. The parents' named formats are NOT inherited.
 */
export function authorityOptions(
  record: NumberAuthority,
  locale: string,
  format: string,
): AuthorityOptions {
  const parent =
    record.inherits === null
      ? {}
      : authorityOptions(fetchAuthority(record.inherits, format), locale, format);
  return { ...parent, ...languageOptions(record, locale), ...record.options };
}

/**
 * `Authority#format` (`authorities.rb:105`): a named format with its `extends`
 * chain resolved on the same authority, the chain first.
 *
 * @throws the `:unknown_number_format` `ConfigurationError` (`../errors.ts`)
 */
export function authorityFormat(
  record: NumberAuthority,
  name: unknown,
  format: string,
): AuthorityOptions {
  const key = (typeof name === "string" ? name : String(name)).replaceAll("_", "-");
  const raw = record.formats.get(key);
  if (raw === undefined) {
    throw unknownNumberFormat(key, record.id, [...record.formats.keys()], format);
  }

  const { extends: parent, ...own } = raw;
  const inherited = parent === undefined ? {} : authorityFormat(record, parent, format);
  return { ...inherited, ...own };
}

/**
 * `NumberFormatter#authority_options` (`number_formatter.rb:112`): the
 * authority's options for the locale, its named format layered over them;
 * nothing without an authority.
 */
export function authorityOptionsFor(
  authority: string | null,
  locale: string,
  namedFormat: string | null,
  format: string,
): AuthorityOptions {
  if (authority === null) return {};

  const record = fetchAuthority(authority, format);
  const options = authorityOptions(record, locale, format);
  return namedFormat === null
    ? options
    : { ...options, ...authorityFormat(record, namedFormat, format) };
}
