# frozen_string_literal: true

# Generates the data `src/formatting/` owns (ARCHITECTURE.md §3 rules 1-2 — a
# leaf service's generated data, under its own directory, is part of the leaf
# service), from two sources that answer two different questions:
#
#   1. the PARSE-time tables, read through the **loaded gem runtime** — the
#      locale -> decimal-marker table `locales.ts` serves the grammars, and the
#      locale -> group-marker table beside it — because for those the gem's
#      hand table `Formatter::SupportedLocales::LOCALES` IS the behaviour:
#      `decimal_for` is a straight fetch from it, and `Configuration#decimal`
#      is what the AsciiMath grammar reads (`asciimath/parse.rb:204`, used at
#      :18 and :86). Reading it is still not trusting it: every entry is
#      verified with live calls before emission (`verify_entry!`,
#      `verify_group_entry!` below).
#
#   2. the FORMATTER tables — every supported locale's resolved CLDR number
#      config (`locale-number-config.ts`), the number authorities
#      (`authorities.ts`) and the option vocabulary (`default-options.ts`) —
#      from the Ruby engine's export `exports/number-formatter.json` in
#      plurimath/plurimath-testsuite, the number formatter's single source of
#      truth for every engine (D1/D4 on plurimath#664). The export is what the
#      Ruby engine computed: rhoella's CLDR number config as `SymbolResolver`
#      resolves it, the `Authorities` data and `Formatter::Standard::
#      DEFAULT_OPTIONS` verbatim, and the case table with the strings Ruby
#      produces. This port keeps a byte-identical copy under
#      `test/fixtures/number-formatter/` (the pinned testsuite submodule
#      predates the export; the copy carries the testsuite commit it was taken
#      from), reads THAT, and — when the loaded gem carries the surface —
#      re-derives the export's `locales`, `authorities`, `default_options` and
#      `cases` sections live and refuses to emit on any difference
#      (`verify_export!`), so the tables are checked against the oracle the
#      same way the parse-time ones are. Nothing is re-derived by hand.
#
# Why the formatter's locale table is not the parse-time one: the gem's
# parse-time decimal marker comes from the hand table (`decimal_for`), while
# the formatter's locale layer is rhoella's CLDR config (`SymbolResolver#
# rhoella_locale_symbols`), and the two disagree for a few locales — `ar` and
# `fa` read `٫`/`٬` by the hand table and `.`/`,` by rhoella's resolution, `it-CH`
# groups with U+2019 by the hand table and `'` by rhoella's. Two tables, two
# sources, two verifications; neither replaces the other.
#
# Usage, from the plurimath-ts repository root:
#
#   BUNDLE_GEMFILE=/path/to/plurimath/Gemfile \
#     mise x -- bundle exec ruby scripts/generate-formatting-data.rb
#
# Options:
#   --gem PATH        gem checkout to treat as the oracle
#                     (default: the checkout bundler resolved `plurimath` from)
#   --export PATH     the number-formatter export to read
#                     (default: test/fixtures/number-formatter/number-formatter.json)
#   --out PATH        output root (default: <repo>/src/formatting/generated)
#   --allow-dirty     generate from a dirty checkout; the output is marked
#                     non-committable in the provenance file (§7)
#   --help
#
# Outputs:
#   src/formatting/generated/locale-decimals.ts       locale key -> decimal marker (parse time)
#   src/formatting/generated/locale-groups.ts         locale key -> group marker (hand table)
#   src/formatting/generated/locale-number-config.ts  locale key -> resolved CLDR number config
#   src/formatting/generated/authorities.ts           the number authorities
#   src/formatting/generated/default-options.ts       Formatter::Standard::DEFAULT_OPTIONS
#   src/formatting/generated/option-vocabulary.ts     the export's snake_case keys -> the port's option names
#   src/formatting/generated/provenance.ts            what the tables were generated from
#
# The generator is deterministic: two runs over the same oracle and the same
# export produce byte-identical output. No timestamps, no absolute paths; the
# parse-time tables keep the gem's declaration order because that order is data
# — it is what makes drift against a gem bump a straight diff — and the
# formatter tables keep the export's.

require "json"
require_relative "generate-core-data"

module FormattingDataGenerator
  class Error < StandardError; end

  REPO_ROOT = File.expand_path("..", __dir__)
  GENERATOR_PATH = "scripts/generate-formatting-data.rb"
  OUT_REL = "src/formatting/generated"

  # The vendored export and its sidecar (module doc, source 2). The sidecar
  # names the testsuite commit the copy was taken from and the payload hash;
  # both are checked before anything is emitted.
  EXPORT_REL = "test/fixtures/number-formatter/number-formatter.json"
  EXPORT_SIDECAR_REL = "test/fixtures/number-formatter/provenance.json"
  EXPORT_SCHEMA = "plurimath-export/number-formatter/1"
  # The export's home once the testsuite submodule is re-pinned past its
  # current commit: when both exist they must be the same bytes.
  SUBMODULE_EXPORT_REL = "submodules/plurimath-testsuite/exports/number-formatter.json"

  # Every file whose bytes can change what this generator emits: itself, the
  # core-data generator it borrows the TypeScript emission and provenance
  # helpers from, and the corpus generator that file in turn borrows git and
  # hashing helpers from. All three are hashed into the provenance file, for
  # the reason `generate-core-data.rb` states: hashing only the entry point
  # would let a change to a shared file move the table while the recorded hash
  # stayed identical.
  GENERATOR_INPUT_PATHS = [
    GENERATOR_PATH,
    CoreDataGenerator::GENERATOR_PATH,
    CorpusGenerator::GENERATOR_PATH,
  ].freeze

  # `decimal_for` takes its fallback as a parameter; this one can never
  # collide with a real marker, so a row missing its `:decimal` key is caught
  # rather than emitted as the fallback.
  MISSING = Object.new

  # The export's snake_case option keys -> the port's option vocabulary
  # (`FormatterSymbolOptions`, src/formatting/number-format.ts). An option the
  # export carries and this table does not name is a vocabulary change to map
  # deliberately, so it is refused rather than passed through unseen.
  OPTION_KEYS = {
    "base" => "base",
    "base_postfix" => "basePostfix",
    "base_prefix" => "basePrefix",
    "decimal" => "decimal",
    "digit_count" => "digitCount",
    "e" => "e",
    "exponent_sign" => "exponentSign",
    "extends" => "extends",
    "fraction_group" => "fractionGroup",
    "fraction_group_digits" => "fractionGroupDigits",
    "group" => "group",
    "group_digits" => "groupDigits",
    "hanging" => "hanging",
    "hex_capital" => "hexCapital",
    "minimum_grouping_digits" => "minimumGroupingDigits",
    "notation" => "notation",
    "number_sign" => "numberSign",
    "padding" => "padding",
    "padding_digits" => "paddingDigits",
    "padding_group_digits" => "paddingGroupDigits",
    "precision" => "precision",
    "secondary_group_digits" => "secondaryGroupDigits",
    "significant" => "significant",
    "times" => "times",
  }.freeze

  # The locale config tuple `locale-number-config.ts` emits, in order: the
  # symbol keys `SymbolResolver#table_keys` carries (minus the percent sign,
  # which the pipeline does not read but the config states), then the grouping
  # keys. Null is "the config does not state it".
  LOCALE_TUPLE = %i[decimal group group_digits secondary_group_digits minimum_grouping_digits plusSign minusSign percentSign].freeze

  module_function

  # --- measurement: the parse-time tables ----------------------------------

  def supported_locales
    Plurimath::Formatter::SupportedLocales
  end

  # The gem's keys are Symbols (`:"sr-Cyrl-ME"`, `:fil`); the port's are their
  # String forms. `key_for` accepts both spellings (`locale.to_sym` fallback),
  # so the projection is sound only while both resolve to the same marker —
  # asserted per entry, not assumed.
  def measured_marker(key)
    marker = supported_locales.decimal_for(key, default: MISSING)
    if marker.equal?(MISSING) || !marker.is_a?(::String) || marker.empty?
      raise Error, "#{key.inspect}: decimal_for answered #{marker.inspect}, not a marker"
    end

    as_string = supported_locales.decimal_for(key.to_s, default: MISSING)
    unless as_string == marker
      raise Error, "#{key.inspect}: the String spelling resolves to " \
                   "#{as_string.inspect}, the Symbol spelling to #{marker.inspect}"
    end

    marker
  end

  # `Formula#value` with exactly one `Math::Number` node -> its text, anything
  # else -> nil. No rescue: every probed input parses without raising (even an
  # out-of-locale U+066B becomes a generic `Symbols::Symbol`), so an exception
  # here is a behaviour change to investigate, not a shape to classify.
  def parsed_single_number(text, locale)
    formula =
      if locale.nil?
        Plurimath::Math.parse(text, :asciimath)
      else
        Plurimath::Math.parse(text, :asciimath, locale: locale)
      end
    nodes = formula.value
    return nil unless nodes.is_a?(::Array) && nodes.length == 1

    node = nodes.first
    node.value if node.instance_of?(Plurimath::Math::Number)
  end

  # The behaviour the marker exists to switch (module doc in
  # src/formatting/locales.ts): under its own marker `1<marker>5` is one
  # number; under every other marker the table holds, it is not.
  def verify_entry!(locale, marker, all_markers)
    own = "1#{marker}5"
    unless parsed_single_number(own, locale) == own
      raise Error, "#{locale}: parse(#{own.inspect}) did not read one Number " \
                   "#{own.inspect} — decimal_for and the grammar disagree"
    end

    (all_markers - [marker]).each do |other|
      text = "1#{other}5"
      next unless parsed_single_number(text, locale) == text

      raise Error, "#{locale}: also reads #{text.inspect} as one Number, so " \
                   "#{other.inspect} acts as a second decimal marker"
    end
  end

  # `SupportedLocales.symbols_for` is public (unlike the private `LOCALES`
  # projection this generator used to read straight off the constant): reading
  # through it, rather than `LOCALES[key]` directly, keeps this measurement on
  # the same public surface `decimal_for` uses, so a future refactor of the
  # constant's shape breaks this generator the same way it would break the
  # gem's own `decimal_for`.
  def measured_group(key)
    marker = supported_locales.symbols_for(key).fetch(:group, MISSING)
    if marker.equal?(MISSING) || !marker.is_a?(::String) || marker.empty?
      raise Error, "#{key.inspect}: symbols_for(...).fetch(:group) answered " \
                   "#{marker.inspect}, not a marker"
    end

    as_string = supported_locales.symbols_for(key.to_s).fetch(:group, MISSING)
    unless as_string == marker
      raise Error, "#{key.inspect}: the String spelling's group is " \
                   "#{as_string.inspect}, the Symbol spelling's is #{marker.inspect}"
    end

    marker
  end

  # The live render call `Formatter::Standard` cannot serve (module doc
  # above): the base `NumberFormatter`, given no `symbols:` of its
  # own, resolves symbols off the locale — the hand table where the runtime
  # has no rhoella data, rhoella's config where it has. This table is the
  # former (the no-rhoella fallback law, Opal's), so the probe renders with
  # rhoella answering as a runtime without its data does (`CldrError`, the
  # case `SymbolResolver#rhoella_locale_symbols` rescues); rhoella's own
  # config is the formatter table's, source 2. A seven-digit integer
  # exercises two group boundaries under the gem's default `group_digits: 3`
  # for every `group` marker the hand table carries, so a marker that lands
  # in the wrong place would still be caught even if it happened to also be
  # a substring elsewhere. (The Indian secondary size does not reach this
  # probe, `en-IN`'s above all: its expectation follows the table's own
  # grouping, `grouped_with_marker` below.)
  GROUP_PROBE_INTEGER = "1234567"

  def rendered_with_locale_defaults(locale)
    without_rhoella_config do
      Plurimath::NumberFormatter.new(locale, symbols: {})
        .localized_number(GROUP_PROBE_INTEGER)
    end
  end

  # For the probe only, restored after: `::Rhoella.number_format` raises as
  # it does without the CLDR data, so the gem takes its hand-table fallback.
  def without_rhoella_config
    require "rhoella"
    original = ::Rhoella.method(:number_format)
    ::Rhoella.define_singleton_method(:number_format) { |*| raise ::Rhoella::CldrError, "probe" }
    yield
  ensure
    ::Rhoella.define_singleton_method(:number_format, original)
  end

  # `Integer#format_groups` over the probe, under the hand table's own
  # grouping: `en-IN` alone states `secondary_group_digits` (the Indian 3-2-2
  # pattern, `12,34,567`); `minimum_grouping_digits` (pt-PT, it-CH) is below
  # the probe's length. Mirrors the gem's loop rather than calling the
  # formatter, so the expectation stays the table's.
  def grouped_with_marker(marker, locale = nil)
    secondary = locale ? supported_locales.symbols_for(locale).fetch(:secondary_group_digits, 0) : 0
    tokens = []
    size = 3
    string = GROUP_PROBE_INTEGER
    until string.empty?
      tokens << string.slice([string.size - size, 0].max, size)
      string = string[0...-tokens.last.size]
      size = secondary if secondary.positive?
    end
    tokens.reverse.join(marker)
  end

  # The behaviour the marker exists to switch, rendered rather than parsed:
  # under its own marker the probe integer groups exactly as expected, and
  # under every other marker the table holds, it does not.
  def verify_group_entry!(locale, group, all_groups)
    rendered = rendered_with_locale_defaults(locale)
    expected = grouped_with_marker(group, locale)
    unless rendered == expected
      raise Error, "#{locale}: rendering #{GROUP_PROBE_INTEGER.inspect} under its own " \
                   "locale defaults gave #{rendered.inspect}, expected #{expected.inspect} " \
                   "using group #{group.inspect}"
    end

    (all_groups - [group]).each do |other|
      next unless rendered == grouped_with_marker(other, locale)

      raise Error, "#{locale}: also matches grouping with #{other.inspect}, so " \
                   "#{group.inspect} is not distinguishable from it by rendering alone"
    end
  end

  def locale_rows
    keys = supported_locales::LOCALES.keys
    raise Error, "the gem's locale table is empty" if keys.empty?

    unless keys.all?(::Symbol)
      raise Error, "the gem's locale keys are no longer Symbols"
    end

    rows = keys.map { |key| [key.to_s, measured_marker(key), measured_group(key)] }
    locales = rows.map(&:first)
    unless locales.uniq.length == locales.length
      raise Error, "duplicate locale keys after String projection: " \
                   "#{locales.tally.select { |_, n| n > 1 }.keys.join(', ')}"
    end

    markers = rows.map { |_, decimal, _| decimal }.uniq
    groups = rows.map { |_, _, group| group }.uniq
    rows.each do |locale, marker, group|
      verify_entry!(locale, marker, markers)
      verify_group_entry!(locale, group, groups)
    end
    rows
  end

  # `Configuration::DEFAULT_DECIMAL` is what a fresh configuration serves and
  # what a locale-less parse reads — both verified, since the constant alone
  # proves neither.
  def measured_default_marker
    declared = Plurimath::Configuration::DEFAULT_DECIMAL
    unless declared.is_a?(::String) && !declared.empty?
      raise Error, "DEFAULT_DECIMAL is #{declared.inspect}, not a marker"
    end

    fresh = Plurimath::Configuration.new.decimal
    unless fresh == declared
      raise Error, "a fresh Configuration#decimal is #{fresh.inspect}, " \
                   "not DEFAULT_DECIMAL #{declared.inspect}"
    end

    own = "1#{declared}5"
    unless parsed_single_number(own, nil) == own
      raise Error, "a locale-less parse(#{own.inspect}) did not read one Number"
    end

    declared
  end

  # `Formatter::Standard::DEFAULT_OPTIONS[:group]` is what a `Standard`
  # instance falls back to for every locale (module doc above — that
  # defaulting is exactly what shadows a non-"en" locale's own group marker),
  # and it agrees with `FormatOptions::DEFAULT_GROUP`, the fallback the render
  # pipeline itself uses when no symbol supplies `:group` at all. Both are
  # verified against a live default-options render, not trusted as constants.
  def measured_default_group_marker
    declared = Plurimath::Formatter::Standard::DEFAULT_OPTIONS.fetch(:group)
    unless declared.is_a?(::String) && !declared.empty?
      raise Error, "Formatter::Standard::DEFAULT_OPTIONS[:group] is " \
                   "#{declared.inspect}, not a marker"
    end

    format_options_default = Plurimath::Formatter::Numbers::FormatOptions::DEFAULT_GROUP
    unless format_options_default == declared
      raise Error, "FormatOptions::DEFAULT_GROUP is #{format_options_default.inspect}, " \
                   "not #{declared.inspect}"
    end

    rendered = Plurimath::Formatter::Standard.new.localized_number(GROUP_PROBE_INTEGER)
    expected = grouped_with_marker(declared)
    unless rendered == expected
      raise Error, "Formatter::Standard.new with no options rendered " \
                   "#{GROUP_PROBE_INTEGER.inspect} as #{rendered.inspect}, expected " \
                   "#{expected.inspect} using the declared default group #{declared.inspect}"
    end

    declared
  end

  # --- measurement: the export ---------------------------------------------

  # The vendored export, checked against its sidecar before it is read: the
  # sidecar's payload hash must be the file's, so a hand-edited or half-copied
  # export is refused rather than generated from. The export's own
  # `provenance` block names the Ruby commit, version, rhoella version and
  # generator that produced it.
  def load_export(path)
    raise Error, "the export #{relative(path)} is missing" unless File.file?(path)

    bytes = File.binread(path)
    document = JSON.parse(bytes)
    unless document.is_a?(::Hash) && document["schema"] == EXPORT_SCHEMA
      raise Error, "#{relative(path)} is not a #{EXPORT_SCHEMA} document"
    end

    provenance = document.fetch("provenance")
    %w[commit version ruby rhoella generator case_table_sha256].each do |key|
      raise Error, "#{relative(path)}: provenance.#{key} is missing" unless provenance.key?(key)
    end

    { "document" => document, "sha256" => CorpusGenerator.sha256(bytes) }
  end

  def load_export_sidecar(path)
    raise Error, "the export sidecar #{relative(path)} is missing" unless File.file?(path)

    sidecar = JSON.parse(File.binread(path))
    payload = sidecar.fetch("payload")
    source = sidecar.fetch("source")
    raise Error, "#{relative(path)}: source.commit is missing" unless source["commit"].to_s.match?(/\A[0-9a-f]{40}\z/)

    sidecar
  end

  def verify_export_copy!(export, sidecar, path)
    payload_sha = sidecar.fetch("payload")["sha256"]
    unless payload_sha == export["sha256"]
      raise Error, "#{relative(path)} hashes to #{export['sha256']}, but the sidecar " \
                   "records #{payload_sha} — re-copy the export together with its sidecar"
    end

    table_sha = export["document"].fetch("provenance")["case_table_sha256"]
    unless sidecar["payload"]["case_table_sha256"] == table_sha
      raise Error, "#{relative(path)}: the sidecar's case_table_sha256 is not the export's"
    end

    # The export's home in the testsuite, once the submodule carries it: the
    # same bytes, or the vendored copy is stale.
    home = File.join(REPO_ROOT, SUBMODULE_EXPORT_REL)
    return unless File.file?(home)

    home_sha = CorpusGenerator.sha256(File.binread(home))
    return if home_sha == export["sha256"]

    raise Error, "#{relative(path)} is stale: the testsuite submodule's " \
                 "#{SUBMODULE_EXPORT_REL} hashes to #{home_sha}, the copy to #{export['sha256']}"
  end

  # The export's sections, recomputed through the loaded gem and compared —
  # the same drift guard the parse-time tables get from their live calls. Only
  # a gem that carries the number-authority surface (0.12.4: `Authorities`,
  # `hanging`) can answer; an older oracle skips this with a notice, and the
  # committed tables then rest on the export's own recorded provenance.
  def export_surface?
    Plurimath::Formatter::Numbers.const_defined?(:Authorities) &&
      Plurimath::Formatter::Standard::DEFAULT_OPTIONS.key?(:hanging)
  end

  # `scripts/export-number-formatter.rb`'s `deep_stringify`: Symbols as
  # strings, hashes in key order — the form the export is written in.
  def deep_stringify(value)
    case value
    when Hash then value.keys.sort.to_h { |key| [key.to_s, deep_stringify(value[key])] }
    when Array then value.map { |item| deep_stringify(item) }
    when Symbol then value.to_s
    else value
    end
  end

  # The export's option hashes back to the keys the gem reads.
  def deep_symbolize(value)
    case value
    when Hash then value.to_h { |key, item| [key.to_sym, deep_symbolize(item)] }
    when Array then value.map { |item| deep_symbolize(item) }
    else value
    end
  end

  def verify_export!(document)
    unless export_surface?
      warn "generate-formatting-data: the oracle #{Plurimath::VERSION} predates the " \
           "number-authority surface; the export is emitted as recorded, not re-derived"
      return
    end

    live = {
      "default_options" => deep_stringify(Plurimath::Formatter::Standard::DEFAULT_OPTIONS),
      "authorities" => deep_stringify(Plurimath::Formatter::Numbers::Authorities::DATA),
      "locales" => Plurimath::Formatter::SupportedLocales::LOCALES.keys.to_h do |locale|
        resolver = Plurimath::Formatter::Numbers::SymbolResolver.new(locale, symbols: {}, localize_number: nil)
        [locale.to_s, deep_stringify(resolver.resolve)]
      end,
    }
    live.each do |section, value|
      next if document.fetch(section) == value

      raise Error, "the export's #{section} section differs from what the oracle " \
                   "#{Plurimath::VERSION} computes — re-export it (plurimath-testsuite " \
                   "scripts/export-number-formatter.rb) and re-copy it"
    end
    declared = Plurimath::Formatter::Numbers::Authorities.ids.map(&:to_s)
    unless document.fetch("authorities").keys == declared
      raise Error, "the export's authorities are not in the gem's declaration order " \
                   "(#{declared.join(', ')}): the unknown-authority refusal lists that " \
                   "order — re-export and re-copy it"
    end
    verify_export_cases!(document.fetch("cases"))
  end

  # Every case, replayed through the gem exactly as the export script builds
  # it (`build_formatter`, then `localized_number(input, format: call)`): the
  # expected string, or the ConfigurationError's message. The export writes
  # option keys as strings; the gem reads symbol keys (`symbols[:group_digits]`
  # — a string-keyed option is silently ignored, not refused), so the replay
  # symbolizes every hash it hands over, as the export's own Ruby table has
  # them. The exact profile answers through `exact_number` (plurimath#694).
  def verify_export_cases!(cases)
    cases.each do |kase|
      symbols = deep_symbolize(kase["symbols"])
      formatter =
        if kase["profile"] == "standard"
          options = symbols.merge(authority: kase["authority"], format: kase["format"]).compact
          Plurimath::Formatter::Standard.new(
            locale: kase["locale"], string_format: kase["localize_number"], options: options,
          )
        else
          Plurimath::NumberFormatter.new(
            kase["locale"],
            localize_number: kase["localize_number"],
            symbols: symbols,
            authority: kase["authority"],
          )
        end
      call = kase["inline"] || (kase["profile"] == "standard" ? nil : kase["format"]) || {}
      call = deep_symbolize(call) unless call.is_a?(::String)
      begin
        live =
          if kase["profile"] == "exact"
            formatter.exact_number(kase["input"], format: call)
          else
            formatter.localized_number(kase["input"], format: call)
          end
        expected = kase["expected"]
        raise Error, "case #{kase['id'].inspect}: Ruby answers #{live.inspect}, the export #{expected.inspect}" unless live == expected
      rescue Plurimath::ConfigurationError => e
        recorded = kase.dig("error", "message")
        raise Error, "case #{kase['id'].inspect}: Ruby refuses with #{e.message.inspect}, the export #{recorded.inspect}" unless recorded == e.message
      end
    end
  end

  # --- the export's shapes --------------------------------------------------

  def mapped_options(hash, at)
    hash.sort.to_h do |key, value|
      camel = OPTION_KEYS[key]
      raise Error, "#{at}: option #{key.inspect} has no port vocabulary (OPTION_KEYS)" unless camel

      unless value.nil? || value.is_a?(::String) || value.is_a?(::Integer) || value == true || value == false
        raise Error, "#{at}.#{key}: cannot emit #{value.class} as an option value"
      end

      [camel, CoreDataGenerator.ts_flat(value)]
    end
  end

  # `Authorities.ids`: the export's `authorities` are in the gem's declaration
  # order (the export script keeps it; `verify_export!` checks it), which is
  # what the unknown-authority refusal lists.
  def export_authority_ids(document)
    document.fetch("authorities").keys
  end

  def export_locale_rows(document)
    export = document.fetch("locales")
    rows = export.keys.map do |locale|
      config = export.fetch(locale)
      tuple = LOCALE_TUPLE.map do |key|
        value = config[key.to_s]
        raise Error, "locales.#{locale}: #{key} is missing" if value.nil? && %i[decimal group group_digits].include?(key)

        value
      end
      [locale, tuple]
    end

    gem_locales = supported_locales::LOCALES.keys.map(&:to_s)
    unless rows.map(&:first) == gem_locales
      raise Error, "the export's locales are not the gem's SupportedLocales keys in " \
                   "order: #{rows.map(&:first).then { |l| l - gem_locales }} / #{gem_locales - rows.map(&:first)}"
    end
    rows
  end

  # --- payloads -------------------------------------------------------------

  def ts_header(description)
    CoreDataGenerator.ts_doc(<<~TEXT.chomp)
      GENERATED FILE — do not edit, regenerate.

      Emitted by #{GENERATOR_PATH} from the Plurimath Ruby gem, the oracle
      (ARCHITECTURE.md §1).
      What it was generated from is in `#{OUT_REL}/provenance.ts`.

      #{description}
    TEXT
  end

  def emit_locale_decimals_file(out_root, default_marker, rows)
    markers = rows.map { |_, decimal, _| decimal }
    marker_count = markers.uniq.length
    tuple_lines = rows.map do |locale, marker, _|
      "  [#{CoreDataGenerator.ts_string(locale)}, #{CoreDataGenerator.ts_string(marker)}],"
    end
    sections = [
      ts_header(<<~TEXT.chomp),
        `Formatter::SupportedLocales::LOCALES`, projected onto its `decimal`
        column, in the gem's declaration order — drift against a gem bump is a
        straight diff. Read through the loaded gem, never off the source text,
        and verified entry by entry before emission: `decimal_for` answers the
        same marker for the Symbol and the String spelling of every key, and a
        live `Math.parse` reads `1<marker>5` as a single Number under the
        entry's own locale while refusing to under each of the other markers
        the table holds.

        This is the PARSE-time table: the marker the grammars read. The
        formatter's own locale layer — rhoella's CLDR number config, which
        disagrees with the hand table for `ar`, `fa` and `it-CH` — is
        `./locale-number-config.ts`, from the Ruby engine's export.

        The `group` column is emitted alongside it, in `./locale-groups.ts` —
        a render-time concern rather than a parse-time one, so it is a
        sibling file rather than a column here (ARCHITECTURE.md §9).
      TEXT
      [
        CoreDataGenerator.ts_doc(
          "Ruby: `Plurimath::Configuration::DEFAULT_DECIMAL` — verified as what a\n" \
          "fresh `Configuration#decimal` serves and what a locale-less parse reads.",
        ),
        "export const DEFAULT_DECIMAL_MARKER = " \
        "#{CoreDataGenerator.ts_string(default_marker)};",
      ].join("\n"),
      [
        CoreDataGenerator.ts_doc(
          "Locale key -> decimal marker: #{rows.length} entries, #{marker_count} distinct\n" \
          "markers. `as const`, because `LocaleKey` — the closed union\n" \
          "`src/formatting/locales.ts` exports — is derived from these tuples' literal\n" \
          "types; a widened `string[][]` would silently reopen it.",
        ),
        "export const LOCALE_DECIMAL_MARKERS = [",
        *tuple_lines,
        "] as const;",
      ].join("\n"),
    ]
    CoreDataGenerator.write_ts(File.join(out_root, "locale-decimals.ts"), sections)
  end

  def emit_locale_groups_file(out_root, default_group, rows)
    groups = rows.map { |_, _, group| group }
    group_count = groups.uniq.length
    tuple_lines = rows.map do |locale, _, group|
      "  [#{CoreDataGenerator.ts_string(locale)}, #{CoreDataGenerator.ts_string(group)}],"
    end
    sections = [
      ts_header(<<~TEXT.chomp),
        `Formatter::SupportedLocales::LOCALES`, projected onto its `group`
        column, in the gem's declaration order — the same order `./
        locale-decimals.ts` keeps for the `decimal` column, so the two tables'
        rows line up by index as well as by key.

        Nothing at PARSE time reads this column (only `decimal` feeds the
        AsciiMath grammar), so it has no read-back-by-parse verification to
        reuse. It is verified instead by a live RENDER call, and deliberately
        NOT through `Formatter::Standard` — measured on the oracle,
        `Formatter::Standard.new(locale: "de").localized_number("1234567")`
        answers `"1,234,567"`, not the German `"1.234.567"`, because the
        profile's defaults layer states `:decimal`/`:group` before the locale's
        entry is ever merged in, so a `Standard` always renders the "en" symbols
        unless the caller passes `decimal`/`group` explicitly. The base
        `Plurimath::NumberFormatter` class has no such defaulting: given an
        empty `symbols:` hash, it resolves symbols off the locale's
        config — rhoella's where the bundle has it, this hand table otherwise —
        so that is the live call this generator verifies against: rendering a
        seven-digit probe integer under the locale's own group marker, and
        confirming none of the table's OTHER markers would have produced the
        same rendering.

        The hand table is the formatter's no-rhoella fallback (Opal); the
        formatter's runtime locale layer in this port is the Ruby engine's
        export, `./locale-number-config.ts`.
      TEXT
      [
        CoreDataGenerator.ts_doc(
          "Ruby: `Formatter::Standard::DEFAULT_OPTIONS[:group]`, which agrees with\n" \
          "`Formatter::Numbers::FormatOptions::DEFAULT_GROUP` — verified as what a\n" \
          "default-options `Formatter::Standard` actually renders a multi-group\n" \
          "integer with.",
        ),
        "export const DEFAULT_GROUP_MARKER = " \
        "#{CoreDataGenerator.ts_string(default_group)};",
      ].join("\n"),
      [
        CoreDataGenerator.ts_doc(
          "Locale key -> group marker: #{rows.length} entries, #{group_count} distinct\n" \
          "markers. `as const`, for the same reason `./locale-decimals.ts` marks its\n" \
          "tuples `as const` — a widened `string[][]` would erase the literal types a\n" \
          "closed union could otherwise derive from these.",
        ),
        "export const LOCALE_GROUP_MARKERS = [",
        *tuple_lines,
        "] as const;",
      ].join("\n"),
    ]
    CoreDataGenerator.write_ts(File.join(out_root, "locale-groups.ts"), sections)
  end

  # Every object literal is emitted EXPANDED, one property per line with a
  # trailing comma, and every `new Map([...])` argument one entry per line:
  # Biome keeps an object literal expanded when the source has a newline after
  # its `{`, and breaks a Map/array argument that does not fit — so the emitted
  # bytes are already what `pnpm lint` would print (`write_ts` checks the width
  # and the characters; `pnpm lint` on the result checks the layout).
  def ts_object(entries, indent, at)
    if entries.empty?
      "{}"
    else
      pad = "  " * indent
      inner = entries.map do |key, value|
        raise Error, "#{at}: key #{key.inspect} is not an identifier" unless key.match?(/\A[A-Za-z_][A-Za-z0-9_]*\z/)

        "#{pad}  #{key}: #{value},"
      end
      (["{", *inner, "#{pad}}"]).join("\n")
    end
  end

  def ts_map(entries, indent, at)
    if entries.empty?
      "new Map([])"
    else
      pad = "  " * indent
      inner = entries.map do |key, value|
        [
          "#{pad}  [",
          "#{pad}    #{CoreDataGenerator.ts_string(key)},",
          *value.lines.map(&:chomp).map { |line| "#{pad}    #{line}" }.then { |lines| lines[0..-2] + ["#{lines.last},"] },
          "#{pad}  ],",
        ].join("\n")
      end
      (["new Map([", *inner, "#{pad}])"]).join("\n")
    end
  end

  # `sources[]`: one expanded object per entry (module doc on `ts_object`).
  def ts_source(source, at, indent = 4)
    entries = source.sort.map do |key, value|
      raise Error, "#{at}.sources: #{key.inspect} is not a string" unless value.is_a?(::String)

      [key, CoreDataGenerator.ts_string(value)]
    end
    ts_object(entries, indent, at)
  end

  # An array of already-emitted items, one per line at `indent`; empty is `[]`.
  def ts_array(items, indent)
    return "[]" if items.empty?

    pad = "  " * indent
    (["[", *items.map { |item| "#{pad}  #{item}," }, "#{pad}]"]).join("\n")
  end

  # One authority record per entry, its properties at indent 3 and every
  # nested value at indent 3 — the layout Biome prints (module doc on
  # `ts_object`).
  def emit_authorities_file(out_root, document)
    export = document.fetch("authorities")
    ids = export_authority_ids(document)
    entries = export.keys.map do |id|
      record = export.fetch(id)
      at = "authorities.#{id}"
      record["sources"] ||= []
      languages = record.fetch("languages", {}).keys.sort.map do |key|
        [key, ts_object(mapped_options(record["languages"][key], "#{at}.languages.#{key}"), 0, at)]
      end
      formats = record.fetch("formats", {}).keys.sort.map do |key|
        [key, ts_object(mapped_options(record["formats"][key], "#{at}.formats.#{key}"), 0, at)]
      end
      [
        "  [",
        "    #{CoreDataGenerator.ts_string(id)},",
        "    {",
        "      id: #{CoreDataGenerator.ts_string(id)},",
        "      publisher: #{CoreDataGenerator.ts_string(record.fetch("authority"))},",
        "      inherits: #{CoreDataGenerator.ts_flat(record["inherits"])},",
        "      sources: #{ts_array(record["sources"].map { |source| ts_source(source, at) }, 3)},",
        "      languages: #{ts_map(languages, 3, at)},",
        "      options: #{ts_object(mapped_options(record.fetch("options", {}), at), 3, at)},",
        "      formats: #{ts_map(formats, 3, at)},",
        "    },",
        "  ],",
      ].join("\n")
    end

    sections = [
      ts_header(<<~TEXT.chomp),
        `Formatter::Numbers::Authorities::DATA` (`authorities.rb`) — the number
        authorities: how a publishing authority typesets numbers (ISO 80000-1,
        ITU, the BIPM SI Brochure, the ISO 2533 table formats, Metanorma's own),
        as data in the formatter's option vocabulary. Read from the Ruby
        engine's export (`exports/number-formatter.json`, plurimath-testsuite),
        re-derived through the loaded gem before emission (`verify_export!`).

        `AUTHORITY_IDS` is `Authorities.ids` — the declaration order, which is
        what the `unknown number authority` refusal lists. Each record's
        `options` are its own (`inherits` ⊕ `languages[locale]` ⊕ own is
        resolved at run time, `src/formatting/numbers/authorities.ts`), its
        `formats` the named formats with their `extends` chains unresolved, and
        its `sources` where the convention comes from. Option keys are the
        port's (`groupDigits`, `hanging`, ...); a value that was a Ruby Symbol
        (`:fold`, `:e`, `:plus`) travels as its string.
      TEXT
      [
        CoreDataGenerator.ts_doc(
          "Where a convention is published: `sources[].std`, with the `clause`,\n" \
          "`edition` and `note` the data records.",
        ),
        "export interface AuthoritySource {",
        "  readonly std: string;",
        "  readonly clause?: string;",
        "  readonly edition?: string;",
        "  readonly note?: string;",
        "}",
        "",
        CoreDataGenerator.ts_doc(
          "One symbol layer in the port's option vocabulary (`groupDigits: 3`,\n" \
          "`hanging: \"isolate\"`, ...); `null` is Ruby's nil.",
        ),
        "export type AuthorityOptions = Readonly<Record<string, string | number | null>>;",
        "",
        CoreDataGenerator.ts_doc(
          "A named format's own options, with the format it `extends` when it has one\n" \
          "(resolved at run time, `Authority#format`).",
        ),
        "export type AuthorityFormatOptions = AuthorityOptions & { readonly extends?: string };",
        "",
        CoreDataGenerator.ts_doc(
          "One authority, as `Authorities::DATA[id]` states it.",
        ),
        "export interface NumberAuthority {",
        "  readonly id: string;",
        "  /** The body the convention publishes for (`authority:`). */",
        "  readonly publisher: string;",
        "  /** `inherits:` — the authority whose options come first, or `null`. */",
        "  readonly inherits: string | null;",
        "  readonly sources: readonly AuthoritySource[];",
        "  /** `languages:` — options per language key (`\"en\"`, `\"fr\"`). */",
        "  readonly languages: ReadonlyMap<string, AuthorityOptions>;",
        "  readonly options: AuthorityOptions;",
        "  /** `formats:` — the named formats, `extends` unresolved. */",
        "  readonly formats: ReadonlyMap<string, AuthorityFormatOptions>;",
        "}",
      ].join("\n"),
      [
        CoreDataGenerator.ts_doc(
          "`Authorities.ids`, in the declaration order the unknown-authority refusal lists.",
        ),
        "export const AUTHORITY_IDS: readonly string[] = #{CoreDataGenerator.ts_value(ids, 0, "export const AUTHORITY_IDS: readonly string[] = ".length)};",
      ].join("\n"),
      [
        CoreDataGenerator.ts_doc(
          "Authority id -> its record: #{ids.length} authorities, in `AUTHORITY_IDS` order.",
        ),
        "export const NUMBER_AUTHORITIES: ReadonlyMap<string, NumberAuthority> = new Map([",
        *entries,
        "]);",
      ].join("\n"),
    ]
    CoreDataGenerator.write_ts(File.join(out_root, "authorities.ts"), sections)
  end

  def emit_locale_number_config_file(out_root, rows)
    tuple_lines = rows.map do |locale, tuple|
      "  [#{CoreDataGenerator.ts_string(locale)}, #{CoreDataGenerator.ts_flat(tuple)}],"
    end
    sections = [
      ts_header(<<~TEXT.chomp),
        Every supported locale's resolved CLDR number config — the formatter's
        locale layer (`SymbolResolver#rhoella_locale_symbols` /
        `#locale_symbols`, `symbol_resolver.rb`): rhoella's `number_format` as
        the Ruby engine resolves it, or the hand table where rhoella has none
        (the resolver's own order). Read from the Ruby engine's export
        (`exports/number-formatter.json`, plurimath-testsuite — its `locales`
        section IS `SymbolResolver.new(locale, symbols: {}, localize_number:
        nil).resolve` for every `SupportedLocales` key), re-derived through the
        loaded gem before emission (`verify_export!`).

        This is the FORMATTER's table, not the grammars' (`./locale-decimals.ts`
        is the hand table's decimal marker): the two disagree for `ar` and `fa`
        (`٫`/`٬` by hand, `.`/`,` by rhoella) and for `it-CH` (U+2019 by hand,
        `'` by rhoella). The gem reads rhoella at runtime and accepts every
        CLDR locale it carries; this port reads the same config as data for the
        96 `SupportedLocales` entries — the fallback law the gem's no-rhoella
        runtimes (Opal) follow with the hand table.

        Each tuple is one locale's config, positional: `decimal`, `group`,
        `group_digits` (the primary grouping size), `secondary_group_digits`
        (`null` when the pattern states none — the Indian 3-2-2 pattern carries
        2), `minimum_grouping_digits` (`null` when it is the CLDR default of
        1; `es`, `pt-PT` and `it-CH` carry 2), then the `plusSign`, `minusSign`
        and `percentSign` the config states (`null` when absent).
      TEXT
      [
        CoreDataGenerator.ts_doc(
          "One locale's resolved number config, positional — see the module doc for\n" \
          "the column order.",
        ),
        "export type LocaleNumberConfig = readonly [",
        "  decimal: string,",
        "  group: string,",
        "  groupDigits: number,",
        "  secondaryGroupDigits: number | null,",
        "  minimumGroupingDigits: number | null,",
        "  plusSign: string | null,",
        "  minusSign: string | null,",
        "  percentSign: string | null,",
        "];",
      ].join("\n"),
      [
        CoreDataGenerator.ts_doc(
          "Locale key -> its config: #{rows.length} entries, the gem's `SupportedLocales`\n" \
          "declaration order. A `Map`, like every other keyed table here: Biome\n" \
          "unquotes a PascalCase key and `useNamingConvention` then rejects it, so a\n" \
          "keyed object literal cannot be both formatted and linted.",
        ),
        "export const LOCALE_NUMBER_CONFIGS: ReadonlyMap<string, LocaleNumberConfig> = new Map([",
        *tuple_lines,
        "]);",
      ].join("\n"),
    ]
    CoreDataGenerator.write_ts(File.join(out_root, "locale-number-config.ts"), sections)
  end

  def emit_default_options_file(out_root, document)
    options = mapped_options(document.fetch("default_options"), "default_options")
    body = options.map { |key, value| "  #{key}: #{value}," }
    sections = [
      ts_header(<<~TEXT.chomp),
        `Formatter::Standard::DEFAULT_OPTIONS` (`standard.rb`) — the option
        vocabulary every engine mirrors, with the standard profile's own
        values. Read from the Ruby engine's export (`exports/number-formatter.json`,
        its `default_options` section), re-derived through the loaded gem
        before emission (`verify_export!`).

        The profile's `defaults:` layer — the values `Formatter::Standard`
        places above the locale config and below any authority — is this
        vocabulary minus `precision` and `digitCount` (`apply_default_symbols`,
        `standard.rb:65`; `DEFAULTS_LAYER_KEYS` in `src/formatting/number-format.ts`
        selects them). The base profile (`NumberFormatter`) has no defaults:
        its `fractionGroup`/`fractionGroupDigits` fallbacks are none, where
        this profile states `"'"` and 3.

        Keys are the port's option names; a value that was a Ruby Symbol
        (`:isolate`, `:basic`) travels as its string, a nil as `null`.
      TEXT
      [
        CoreDataGenerator.ts_doc(
          "`Formatter::Standard::DEFAULT_OPTIONS`, #{options.length} keys, in the export's order.",
        ),
        "export const STANDARD_DEFAULT_OPTIONS: Readonly<Record<string, string | number | null>> = {",
        *body,
        "};",
      ].join("\n"),
    ]
    CoreDataGenerator.write_ts(File.join(out_root, "default-options.ts"), sections)
  end

  # The export's option keys are the gem's (`group_digits`); the port's
  # option vocabulary is camelCase (`groupDigits`). The mapping is deliberate
  # (OPTION_KEYS above), so it is emitted as data: a new export key without a
  # port name fails HERE, before the engines can replay the export and miss
  # an option silently.
  def emit_option_vocabulary_file(out_root, document)
    # Every mapping the generator applies when it reads the export
    # (`mapped_options` refuses an export key OPTION_KEYS does not name, and
    # `verify_export!` re-derives the export through the loaded gem, so the
    # file cannot go stale against the gem's vocabulary).
    mapped = OPTION_KEYS.keys.sort.map { |key| [key, CoreDataGenerator.ts_string(OPTION_KEYS[key])] }
    sections = [
      ts_header(<<~TEXT.chomp),
        The option-key mapping between the Ruby engine's export (the gem's
        snake_case option keys) and this port's option vocabulary
        (`FormatterSymbolOptions`' camelCase members, number-format.ts), one
        entry per key. Emitted from the mapping the generator itself applies
        when it reads the export — `mapped_options` refuses an export key it
        does not name, and `verify_export!` re-derives the export through the
        loaded gem before emission, so the file cannot go stale against the
        gem's vocabulary.

        `scripts/export-number-formatter.rb` writes hashes with the export's
        keys; every engine translating them to its own vocabulary is exactly
        the mapping this file states — a key the export carries and this file
        does not name is a vocabulary change to make deliberately.
      TEXT
      [
        CoreDataGenerator.ts_doc(
          "Export key -> port option name (#{mapped.length} keys). A `Map`, like every\n" \
          "other keyed table here: Biome unquotes a PascalCase key and\n" \
          "`useNamingConvention` then rejects it, so a keyed object literal cannot be\n" \
          "both formatted and linted.",
        ),
        "export const OPTION_VOCABULARY: ReadonlyMap<string, string> = new Map([",
        *mapped.map { |key, camel| "  [#{CoreDataGenerator.ts_string(key)}, #{camel}]," },
        "]);",
      ].join("\n"),
    ]
    CoreDataGenerator.write_ts(File.join(out_root, "option-vocabulary.ts"), sections)
  end

  # --- driver --------------------------------------------------------------

  def relative(path)
    File.expand_path(path).delete_prefix("#{REPO_ROOT}/")
  end

  # Sorted by path, so adding an input cannot reorder the emitted file.
  def generator_input_hashes
    GENERATOR_INPUT_PATHS.sort.to_h do |path|
      absolute = File.join(REPO_ROOT, path)
      raise Error, "generator input #{path} is missing" unless File.file?(absolute)

      [path, CorpusGenerator.sha256(File.binread(absolute))]
    end
  end

  def parse_options(argv)
    options = CoreDataGenerator.parse_options(argv, out_default: File.join(REPO_ROOT, OUT_REL))
    until argv.empty?
      case (arg = argv.shift)
      when "--export" then options[:export] = File.expand_path(argv.shift.to_s)
      else raise Error, "unknown option #{arg.inspect}"
      end
    end
    options[:export] ||= File.join(REPO_ROOT, EXPORT_REL)
    options
  end

  def run(argv)
    options = parse_options(argv)
    if options[:help]
      puts CoreDataGenerator.usage(GENERATOR_PATH)
      return 0
    end

    loaded_gem_dir = CorpusGenerator.loaded_gem_dir
    gem_dir = options[:gem] || loaded_gem_dir
    if options[:gem] && options[:gem] != loaded_gem_dir
      raise Error, <<~MESSAGE
        --gem #{options[:gem]} is not the checkout bundler loaded
        (#{loaded_gem_dir}). Point BUNDLE_GEMFILE at the same checkout, so the
        recorded provenance describes the code that actually ran.
      MESSAGE
    end
    dirty = CoreDataGenerator.check_checkouts!(gem_dir, options[:out], options[:allow_dirty])

    export = load_export(options[:export])
    sidecar = load_export_sidecar(File.join(File.dirname(options[:export]), File.basename(EXPORT_SIDECAR_REL)))
    verify_export_copy!(export, sidecar, options[:export])
    document = export["document"]
    verify_export!(document)
    export_provenance = document.fetch("provenance")

    default_marker = measured_default_marker
    default_group = measured_default_group_marker
    rows = locale_rows
    locale_rows_export = export_locale_rows(document)
    provenance = CoreDataGenerator.build_provenance(
      GENERATOR_PATH, generator_input_hashes, gem_dir, dirty, options[:allow_dirty],
      extra: {
        "exportPath" => EXPORT_REL,
        "exportSha256" => export["sha256"],
        "exportTestsuiteCommit" => sidecar.fetch("source")["commit"],
        "exportOracleVersion" => export_provenance["version"],
        "exportOracleCommit" => export_provenance["commit"],
        "exportRubyVersion" => export_provenance["ruby"],
        "exportRhoellaVersion" => export_provenance["rhoella"],
        "exportGeneratorSha256" => export_provenance.dig("generator", "sha256"),
        "exportCaseTableSha256" => export_provenance["case_table_sha256"],
        "exportVerified" => export_surface?,
      },
    )

    written = [
      emit_locale_decimals_file(options[:out], default_marker, rows),
      emit_locale_groups_file(options[:out], default_group, rows),
      emit_locale_number_config_file(options[:out], locale_rows_export),
      emit_authorities_file(options[:out], document),
      emit_default_options_file(options[:out], document),
      emit_option_vocabulary_file(options[:out], document),
      CoreDataGenerator.emit_provenance_file(
        options[:out], provenance,
        header_section: CoreDataGenerator.ts_doc(<<~TEXT.chomp),
          GENERATED FILE — do not edit, regenerate.

          Emitted by #{GENERATOR_PATH} from the Plurimath Ruby gem, the oracle
          (ARCHITECTURE.md §1), and from the Ruby engine's number-formatter
          export (`#{EXPORT_REL}`, a byte-identical copy of
          plurimath-testsuite's `exports/number-formatter.json`).

          What every file under `#{OUT_REL}/` was generated from.

          Separate from the core and format provenance files because a separate
          generator wrote it: the formatting leaf service owns its own data (§3
          rules 1-2), and each generator records its own inputs (§7).

          `generator` names the script that was run; `generatorInputs` hashes every
          Ruby file whose bytes can change the table, keyed by its
          repository-relative path — that script, plus the two generators it
          borrows emission, git and hashing helpers from. Hashing only the entry
          point would let a change to a shared file move the table while the
          recorded hash stayed identical.

          The `oracle*` fields name the gem the parse-time tables were measured
          with. The `export*` fields name the export the formatter tables were
          read from: its path and hash, the testsuite commit the copy was taken
          from, and the Ruby commit, version, interpreter, rhoella version,
          generator hash and case-table hash the export itself records.
          `exportVerified` says whether the loaded oracle carried the
          number-authority surface, so the export's sections and cases were
          re-derived and compared before emission.

          Otherwise deliberately path-free: dirty file lists would churn on every
          unrelated edit.
        TEXT
        interface_name: "FormattingGeneratedProvenance",
        const_name: "FORMATTING_GENERATED_PROVENANCE",
      ),
    ]
    written.sort.each { |path| puts "  #{relative(path)}" }
    decimal_count = rows.map { |_, decimal, _| decimal }.uniq.length
    group_count = rows.map { |_, _, group| group }.uniq.length
    puts "#{rows.length} locales, #{decimal_count} distinct decimal markers " \
         "(default #{default_marker.inspect}, verified by parse), " \
         "#{group_count} distinct group markers " \
         "(default #{default_group.inspect}, verified by render)"
    puts "export #{export_provenance['version']}@#{export_provenance['commit'][0, 7]}: " \
         "#{document.fetch('authorities').length} authorities, #{locale_rows_export.length} locale configs, " \
         "#{document.fetch('cases').length} cases#{export_surface? ? ' (verified against the oracle)' : ' (not verified: oracle predates the surface)'}"
    puts "committable: #{provenance['committable']}"
    0
  end
end

if $PROGRAM_NAME == __FILE__
  begin
    exit FormattingDataGenerator.run(ARGV)
  rescue FormattingDataGenerator::Error, CoreDataGenerator::Error, CorpusGenerator::Error => e
    warn "generate-formatting-data: #{e.message}"
    exit 1
  end
end
