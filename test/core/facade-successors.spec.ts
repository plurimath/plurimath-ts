/**
 * The facade successor reader, proven against written profiles rather than
 * argued from the code.
 *
 * Two fixtures are used. The **real** pin is read against the real pinned
 * corpus: its 150 corpus successors must each replace only the targets its
 * profile measured (`omml` for the conformance rows, `asciimath` and `latex`
 * for the text entities rows, five targets for the escaped brace and the
 * reader's mspace rows, six for `mathml-layout-010`), and
 * `readCorpusCases()` must carry exactly those. The negatives are **synthetic**: a one-row corpus and a profile
 * written from scratch into a scratch directory, each damaged in one way, so
 * every refusal is exercised on a fixture that is valid for every other
 * reason. A negative test whose fixture was broken for some other reason
 * proves nothing.
 */

import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  ERROR_CATEGORIES,
  loadPinnedCorpus,
  type PayloadRecord,
  type PinnedCase,
  type PinnedCorpus,
} from "./corpus-pin";
import { REFUSAL_CATEGORIES } from "./facade-successor-profile";
import {
  type FacadeSelection,
  type FacadeSuccessorPins,
  PINS_SCHEMA,
  readFacadeSuccessorPins,
  selectFacadeSuccessors,
  selectFacadeSuccessorsForPayloads,
} from "./facade-successors";
import { readCorpusCases } from "./model-builder";

const scratches: string[] = [];

function scratch(): string {
  const root = mkdtempSync(join(tmpdir(), "plurimath-facade-"));
  scratches.push(root);
  return root;
}

afterAll(() => {
  for (const root of scratches) rmSync(root, { recursive: true, force: true });
});

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

const PAYLOAD = "payload";
const SOURCE = { path: "corpus/mathml/nary.yaml", id: "nary-1", sha256: sha256(PAYLOAD) };
const NAME = "writer-probe-v1";

/** A one-row corpus, the row's payload bytes recorded as the provenance. */
function corpus(rows: PinnedCase[], payloadSha = sha256(PAYLOAD)): PinnedCorpus {
  const record: PayloadRecord = { path: "mathml/nary.yaml", sha256: payloadSha, bytes: 0 };
  return {
    root: "/unused",
    provenance: {
      schema: "unused",
      committable: true,
      xmlEngine: "unused",
      oracleVersion: "unused",
      oracleCommit: "0".repeat(40),
      payloads: [record],
    },
    payloads: [
      { path: record.path, group: "nary", inputFormat: "mathml", targets: ["omml"], cases: rows },
    ],
    cases: rows,
    rejectionPayloads: [],
    rejections: [],
    callsPayloads: [],
    calls: [],
    pendingPayloads: [],
  };
}

function row(id: string, expected: Record<string, string>, refusals: Record<string, string> = {}) {
  return {
    id,
    group: "nary",
    input: "<math/>",
    inputFormat: "mathml",
    preprocessed: "<math/>",
    expected: new Map(Object.entries(expected)),
    refusals: new Map(Object.entries(refusals)),
    parseTree: null,
    model: null,
  } as unknown as PinnedCase;
}

const ROWS = [row("nary-1", { omml: "<m:oMathPara>old</m:oMathPara>" })];

/** A profile as the testsuite's generator writes it. */
function profile(cases: unknown[], name = NAME): string {
  return `${JSON.stringify(
    { schema: "plurimath-facade/successors/1", profile: name, producer: {}, cases },
    null,
    2,
  )}\n`;
}

function successor(expected: Record<string, unknown>, source = SOURCE, name = NAME) {
  return { id: `${source.id}-${name}`, source, expected };
}

/** A pin selecting each written profile, read from where it was written. */
function pins(...texts: string[]): FacadeSuccessorPins {
  const dir = join(scratch(), "facade");
  mkdirSync(dir, { recursive: true });
  return {
    schema: PINS_SCHEMA,
    testsuiteCommit: "0".repeat(40),
    profiles: texts.map((text, index) => {
      const name = index === 0 ? NAME : `writer-probe-${index + 1}-v1`;
      const path = join(dir, `${name}.json`);
      writeFileSync(path, text);
      return { name, path, sha256: sha256(text) };
    }),
  };
}

function select(text: string, rows = ROWS, payloadSha?: string): FacadeSelection {
  return selectFacadeSuccessors(corpus(rows, payloadSha), pins(text));
}

describe("the facade successor pin", () => {
  it("names the selected profiles, taken at the commit the pin records", () => {
    const pin = readFacadeSuccessorPins();
    expect(pin.schema).toBe(PINS_SCHEMA);
    expect(pin.profiles.map((entry) => entry.name)).toStrictEqual([
      "writer-omml-conformance-v4",
      "writer-escaped-brace-v2",
      "writer-text-entities-v2",
      "reader-mpadded-spacing-v1",
      "reader-mstack-geometry-v1",
      "reader-mfenced-separators-v2",
      "reader-mspace-v1",
    ]);
    expect(pin.testsuiteCommit).toBe("d802b965b57138c43e04d820ec71163fe9a90d05");
    for (const entry of pin.profiles) {
      expect(entry.path).toBe(`test/fixtures/testsuite-pins/facade/${entry.name}.json`);
    }
  });

  it("refuses a pin with another schema", () => {
    const path = join(scratch(), "pins.json");
    writeFileSync(
      path,
      JSON.stringify({
        schema: "plurimath.ts-facade-successor-pins/2",
        // biome-ignore lint/style/useNamingConvention: the pin's wire name
        testsuite_commit: "0".repeat(40),
        profiles: [],
      }),
    );
    expect(() => readFacadeSuccessorPins(path)).toThrow(/schema is/);
  });

  it("turns an output into a refusal in the corpus reader's categories alone", () => {
    expect(REFUSAL_CATEGORIES).toStrictEqual(ERROR_CATEGORIES);
  });
});

describe("the selected profiles, against the pinned corpus", () => {
  const selection = selectFacadeSuccessors(loadPinnedCorpus());

  it("supersede 150 corpus rows and name 88 renderer rows and eight observations they do not replay", () => {
    expect(selection.profiles).toStrictEqual([
      "writer-omml-conformance-v4",
      "writer-escaped-brace-v2",
      "writer-text-entities-v2",
      "reader-mpadded-spacing-v1",
      "reader-mstack-geometry-v1",
      "reader-mfenced-separators-v2",
      "reader-mspace-v1",
    ]);
    expect(selection.byFrozenId.size).toBe(150);
    expect(selection.rendererRows).toHaveLength(88);
    expect(selection.observationRows).toStrictEqual([
      "mathml-authored-parser-115-writer-text-entities-v2",
      "mathml-authored-parser-294-reader-mfenced-separators-v2",
      "mathml-authored-parser-349-reader-mfenced-separators-v2",
      "mathml-authored-section-4-393-reader-mfenced-separators-v2",
      "mathml-authored-section-4-642-reader-mfenced-separators-v2",
      "mathml-authored-parser-720-reader-mspace-v1",
      "mathml-authored-parser-951-reader-mspace-v1",
      "mathml-authored-section-3-254-reader-mspace-v1",
    ]);
  });

  it("change only the named targets, under an id that names the frozen row", () => {
    // The frozen rows, before any successor: `loadPinnedCorpus()`, not
    // `readCorpusCases()`, which carries the successors this test is about.
    const frozen = new Map<string, PinnedCase>(
      loadPinnedCorpus().cases.map((entry) => [entry.id, entry] as const),
    );
    // What each profile measured: the conformance profile changes `omml`
    // alone in 57 rows, `asciimath` and `latex` beside it in 3, and all five
    // of mathml-over-under-019's targets (the reader's mspace model); the
    // text entities profile changes asciimath and latex in 35 rows; the
    // escaped brace profile every target the LaTeX escape reached but LaTeX;
    // the mspace reader changes the targets whose writers spell the kept
    // space in its two rows.
    const five = ["asciimath", "html", "mathml", "omml", "unicodemath"];
    const all = ["asciimath", "html", "latex", "mathml", "omml", "unicodemath"];
    const mspaced = ["asciimath", "latex", "mathml", "omml", "unicodemath"];
    const text = ["asciimath", "latex"];
    const widened = ["asciimath", "latex", "omml"];
    const tally = {
      conformance: 0,
      widened: 0,
      text: 0,
      escaped: 0,
      mpadded: 0,
      mstack: 0,
      mfenced: 0,
      mspace: 0,
      mspacedConformance: 0,
    };
    for (const [id, successor] of selection.byFrozenId) {
      const entry = frozen.get(id);
      if (entry === undefined) throw new Error(`${id}: not a frozen row`);
      const escaped = id === "latex-fence-curly-escaped";
      expect(successor.id).toBe(`${id}-${escaped ? "writer-escaped-brace-v2" : successor.profile}`);
      expect([...successor.expected.keys()].sort()).toStrictEqual(
        [...entry.expected.keys()].sort(),
      );
      expect([...successor.refusals.keys()].sort()).toStrictEqual(
        [...entry.refusals.keys()].sort(),
      );
      const changed = [...successor.expected.keys()]
        .filter((target) => successor.expected.get(target) !== entry.expected.get(target))
        .sort();
      if (escaped) {
        expect(changed, id).toStrictEqual(five);
        tally.escaped += 1;
      } else if (successor.profile === "reader-mpadded-spacing-v1") {
        // The reader change moves the model and the mathml target alone.
        expect(id).toBe("mathml-layout-011");
        expect(changed, id).toStrictEqual(["mathml"]);
        tally.mpadded += 1;
      } else if (successor.profile === "reader-mstack-geometry-v1") {
        // The mstack reader change moves the model and the mathml target alone.
        expect(changed, id).toStrictEqual(["mathml"]);
        tally.mstack += 1;
      } else if (successor.profile === "reader-mfenced-separators-v2") {
        // The mfenced reader change moves the model alone: no writer spells
        // the separator option yet.
        expect(changed, id).toStrictEqual([]);
        tally.mfenced += 1;
      } else if (successor.profile === "reader-mspace-v1") {
        // The mspace reader change moves the model and every target whose
        // writer spells the kept space: layout-010 carries six, scripts-010
        // lacks the html target.
        expect(changed, id).toStrictEqual(id === "mathml-layout-010" ? all : mspaced);
        tally.mspace += 1;
      } else if (id === "mathml-over-under-019") {
        // v4 re-measures this row with the reader's mspace model; five
        // targets move with it.
        expect(successor.profile).toBe("writer-omml-conformance-v4");
        expect(changed, id).toStrictEqual(mspaced);
        tally.mspacedConformance += 1;
      } else if (successor.profile === "writer-text-entities-v2") {
        expect(changed, id).toStrictEqual(text);
        tally.text += 1;
      } else if (changed.includes("latex")) {
        expect(changed, id).toStrictEqual(widened);
        tally.widened += 1;
      } else {
        expect(changed, id).toStrictEqual(["omml"]);
        tally.conformance += 1;
      }
    }
    expect(tally).toStrictEqual({
      conformance: 57,
      widened: 3,
      text: 35,
      escaped: 1,
      mpadded: 1,
      mstack: 8,
      mfenced: 42,
      mspace: 2,
      mspacedConformance: 1,
    });
  });

  it("carries a reader change's model, and only a reader change's", () => {
    const brace = selection.byFrozenId.get("latex-fence-curly-escaped");
    if (brace === undefined) throw new Error("the escaped brace row is not superseded");
    if (brace.model === undefined) throw new Error("the escaped brace successor carries no model");
    const fields = brace.model as {
      fields: { value: { fields: Record<string, { class: string }> }[] };
    };
    const fenced = fields.fields.value[0] as {
      fields: Record<string, { class: string } | undefined>;
    };
    if (fenced === undefined) throw new Error("the model holds no fence");
    expect(fenced.fields.parameter_one?.class).toBe("Math::Symbols::Paren::Lcurly");
    expect(fenced.fields.parameter_three?.class).toBe("Math::Symbols::Paren::Rcurly");
    const mpadded = selection.byFrozenId.get("mathml-layout-011");
    if (mpadded?.model === undefined) throw new Error("the mpadded successor carries no model");
    expect(JSON.stringify(mpadded.model)).toContain('"lspace":"0.2em"');
    const mstack = selection.byFrozenId.get("mathml-partial-017");
    if (mstack?.model === undefined) throw new Error("the mstack successor carries no model");
    expect(JSON.stringify(mstack.model)).toContain('"position":1');
    const mfenced = selection.byFrozenId.get("mathml-fences-005");
    if (mfenced?.model === undefined) throw new Error("the mfenced successor carries no model");
    expect(JSON.stringify(mfenced.model)).toContain('"separators":","');
    const mspace = selection.byFrozenId.get("mathml-layout-010");
    if (mspace?.model === undefined) throw new Error("the mspace successor carries no model");
    expect(JSON.stringify(mspace.model)).toContain('"class":"Math::Function::Mspace"');
    expect(JSON.stringify(mspace.model)).toContain('"height":"3ex"');
    // The rows already superseded by writer profiles whose re-versioned
    // profiles carry a reader's model as well: the mfenced change reached
    // eight, the mspace change reached mathml-over-under-019.
    const supersededWithReaderModel = new Set([
      "mathml-over-under-019",
      "mathml-over-under-029",
      "mathml-over-under-030",
      "mathml-over-under-032",
      "mathml-over-under-033",
      "mathml-fences-018",
      "mathml-fences-019",
      "mathml-fences-020",
      "mathml-fences-026",
    ]);
    for (const [id, successor] of selection.byFrozenId) {
      if (
        id !== "latex-fence-curly-escaped" &&
        id !== "mathml-layout-011" &&
        !supersededWithReaderModel.has(id) &&
        successor.profile !== "reader-mstack-geometry-v1" &&
        successor.profile !== "reader-mfenced-separators-v2" &&
        successor.profile !== "reader-mspace-v1"
      ) {
        expect(successor.model).toBeUndefined();
      }
    }
  });

  it("is what readCorpusCases carries, and nothing else is", () => {
    const superseded = readCorpusCases().filter((entry) => entry.successor !== undefined);
    expect(superseded.map((entry) => entry.id).sort()).toStrictEqual(
      [...selection.byFrozenId.keys()].sort(),
    );
    for (const entry of superseded) {
      expect(entry.expected).toBe(entry.successor?.expected);
      expect(entry.refusals).toBe(entry.successor?.refusals);
    }
  });
});

describe("a written profile", () => {
  it("replaces the named output and leaves the rest of the row", () => {
    const selection = select(profile([successor({ omml: "<m:oMathPara>new</m:oMathPara>" })]));
    expect(selection.byFrozenId.get("nary-1")?.expected.get("omml")).toBe(
      "<m:oMathPara>new</m:oMathPara>",
    );
    expect(selection.byFrozenId.get("nary-1")?.id).toBe("nary-1-writer-probe-v1");
    expect(selection.rendererRows).toStrictEqual([]);
  });

  it("writes {output: ...} as the frozen row's cases/2 spelling of an output", () => {
    const selection = select(
      profile([successor({ omml: { output: "<m:oMathPara>new</m:oMathPara>" } })]),
    );
    expect(selection.byFrozenId.get("nary-1")?.expected.get("omml")).toBe(
      "<m:oMathPara>new</m:oMathPara>",
    );
  });

  it("turns an output into a refusal when the profile records one", () => {
    const selection = select(
      profile([successor({ omml: { error: { category: "parse_error" } } })]),
    );
    const selected = selection.byFrozenId.get("nary-1");
    if (selected === undefined) throw new Error("the successor was not selected");
    expect(selected.expected.has("omml")).toBe(false);
    expect(selected.refusals.get("omml")).toBe("parse_error");
  });

  it("refuses a profile whose name is not the one the pin selected", () => {
    const text = profile([successor({ omml: "new" })], "writer-other-v1");
    expect(() => select(text)).toThrow(/facade profile differs from the selected name/);
  });

  it("refuses a file whose sha256 is not the pinned one", () => {
    const text = profile([successor({ omml: "new" })]);
    const pin = pins(text);
    const damaged: FacadeSuccessorPins = {
      ...pin,
      profiles: pin.profiles.map((entry) => ({ ...entry, sha256: "0".repeat(64) })),
    };
    expect(() => selectFacadeSuccessors(corpus(ROWS), damaged)).toThrow(/the pin records/);
  });

  const refusals: {
    readonly label: string;
    readonly text: string;
    readonly message: RegExp;
    readonly rows?: PinnedCase[];
    readonly payloadSha?: string;
  }[] = [
    {
      label: "a successor whose id does not name its source",
      text: profile([{ ...successor({ omml: "new" }), id: "nary-1-other-v1" }]),
      message: /ID must name its source and profile/,
    },
    {
      label: "a successor naming a payload the pin does not hold",
      text: profile([successor({ omml: "new" }, { ...SOURCE, path: "corpus/mathml/other.yaml" })]),
      message: /holds no payload/,
    },
    {
      label: "a successor whose source checksum differs",
      text: profile([successor({ omml: "new" }, { ...SOURCE, sha256: "0".repeat(64) })]),
      message: /source checksum differs/,
    },
    {
      label: "a frozen payload whose bytes moved away from the profile's source",
      text: profile([successor({ omml: "new" })]),
      message: /source checksum differs/,
      payloadSha: sha256("moved"),
    },
    {
      label: "a successor whose frozen row is absent",
      text: profile([successor({ omml: "new" }, { ...SOURCE, id: "nary-2" })]),
      message: /expected exactly one frozen source row/,
    },
    {
      label: "a successor whose frozen row is duplicated",
      text: profile([successor({ omml: "new" })]),
      message: /expected exactly one frozen source row/,
      rows: [...ROWS, ...ROWS],
    },
    {
      label: "a successor naming a target the row does not carry",
      text: profile([successor({ html: "new" })]),
      message: /does not carry \(/,
    },
    {
      label: "a refusal turned back into an output",
      text: profile([successor({ html: "new" })]),
      message: /does not carry as an output/,
      rows: [row("nary-1", { omml: "old" }, { html: "parse_error" })],
    },
    {
      label: "a successor that does not change the expectation",
      text: profile([successor({ omml: "<m:oMathPara>old</m:oMathPara>" })]),
      message: /must change the named expectation/,
    },
    {
      label: "a value in no known spelling",
      text: profile([successor({ omml: { output: "a", error: { category: "parse_error" } } })]),
      message: /cannot change an outcome's representation/,
    },
    {
      label: "a refusal with a category this reader does not know",
      text: profile([successor({ omml: { error: { category: "other" } } })]),
      message: /error.category is "other"/,
    },
    {
      label: "a duplicate successor id",
      text: profile([successor({ omml: "a" }), successor({ omml: "b" })]),
      message: /duplicate facade successor/,
    },
    {
      label: "an entry that is neither kind",
      text: profile([{ id: "nary-1-writer-probe-v1", source: SOURCE }]),
      message: /neither an output, a renderer nor a render observation successor/,
    },
  ];

  it.each(refusals)("refuses $label", ({ text, message, rows = ROWS, payloadSha }) => {
    expect(() => select(text, rows, payloadSha)).toThrow(message);
  });

  it("refuses a row superseded by two selected profiles", () => {
    const second = successor({ omml: "b" }, SOURCE, "writer-probe-2-v1");
    expect(() =>
      selectFacadeSuccessors(
        corpus(ROWS),
        pins(profile([successor({ omml: "a" })]), profile([second], "writer-probe-2-v1")),
      ),
    ).toThrow(/superseded by two selected profiles/);
  });

  it("selects nothing when the pin names no profile", () => {
    const selection = selectFacadeSuccessors(corpus(ROWS), {
      schema: PINS_SCHEMA,
      testsuiteCommit: "0".repeat(40),
      profiles: [],
    });
    expect(selection.byFrozenId.size).toBe(0);
    expect(selection.profiles).toStrictEqual([]);
  });

  it("selects over payloads a caller read itself, with the same checks", () => {
    const text = profile([successor({ omml: "new" })]);
    const rawRows = ROWS.map((entry) => ({
      id: entry.id,
      expected: Object.fromEntries(entry.expected),
    }));
    const payload = { path: "mathml/nary.yaml", sha256: sha256(PAYLOAD), rows: rawRows };
    const pins_ = pins(text);
    const selection = selectFacadeSuccessorsForPayloads([payload], pins_);
    expect(selection.byFrozenId.get("nary-1")?.expected.get("omml")).toBe("new");
    expect(() =>
      selectFacadeSuccessorsForPayloads([{ ...payload, sha256: sha256("moved") }], pins_),
    ).toThrow(/source checksum differs/);
    expect(() =>
      selectFacadeSuccessorsForPayloads([{ ...payload, path: "mathml/other.yaml" }], pins_),
    ).toThrow(/holds no payload/);
    expect(() => selectFacadeSuccessorsForPayloads([{ ...payload, rows: [] }], pins_)).toThrow(
      /expected exactly one frozen source row/,
    );
  });

  it("selects a reader's model-only corpus successor, keeping the frozen outcomes", () => {
    const model = { class: "Math::Formula", fields: { value: [] } };
    const selection = select(profile([{ id: `nary-1-${NAME}`, source: SOURCE, model }]));
    const selected = selection.byFrozenId.get("nary-1");

    expect(selected?.expected.get("omml")).toBe("<m:oMathPara>old</m:oMathPara>");
    expect(selected?.refusals.size).toBe(0);
    expect(selected?.model).toStrictEqual(model);
  });

  it("refuses a model-only successor on a non-corpus source or beside another kind", () => {
    const model = { class: "Math::Formula", fields: { value: [] } };
    const renderer = {
      path: "fixtures/renderer-expectations.yaml",
      id: "renderer-x",
      sha256: "0".repeat(64),
    };
    expect(() =>
      select(profile([{ id: `renderer-x-${NAME}`, source: renderer, model }]), []),
    ).toThrow(/model successor must reference a corpus row/);

    const combined = {
      id: `nary-1-${NAME}`,
      source: SOURCE,
      model,
      refusals: [
        {
          // biome-ignore lint/style/useNamingConvention: the profile's wire name
          render_slot: "v1",
          // biome-ignore lint/style/useNamingConvention: the profile's wire name
          assertion_line: 1,
          // biome-ignore lint/style/useNamingConvention: the profile's wire name
          error_class: "Plurimath::Math::ParseError",
          message: "x",
        },
      ],
    };
    expect(() => select(profile([combined]))).toThrow(
      /model successor must be an output successor or stand alone/,
    );
  });
});

describe("a renderer successor", () => {
  it("is counted, never applied", () => {
    const selection = select(
      profile([
        {
          id: `renderer-mathml-1-${NAME}`,
          source: {
            path: "fixtures/renderer-expectations.yaml",
            id: "renderer-mathml-1",
            sha256: "0".repeat(64),
          },
          // biome-ignore lint/style/useNamingConvention: the profile's wire names
          renderer_assertions: [{ assertion_line: 10, expected: "<m:r/>" }],
        },
      ]),
      [],
    );
    expect(selection.byFrozenId.size).toBe(0);
    expect(selection.rendererRows).toStrictEqual([`renderer-mathml-1-${NAME}`]);
  });

  it("refuses one naming another file", () => {
    expect(() =>
      select(
        profile([
          {
            id: `r-1-${NAME}`,
            source: { path: "fixtures/other.yaml", id: "r-1", sha256: "0".repeat(64) },
            // biome-ignore lint/style/useNamingConvention: the profile's wire name
            renderer_assertions: [],
          },
        ]),
        [],
      ),
    ).toThrow(/renderer successor must reference renderer fixtures/);
  });
});

describe("a render observation", () => {
  const parser = {
    path: "fixtures/xml-parser-expectations.yaml",
    id: "mathml-authored-parser-1",
    sha256: "0".repeat(64),
  };

  it("is counted by name, never applied", () => {
    const selection = select(
      profile([
        {
          id: `mathml-authored-parser-1-${NAME}`,
          source: parser,
          // biome-ignore lint/style/useNamingConvention: the profile's wire names
          render_observation: {
            // biome-ignore lint/style/useNamingConvention: the profile's wire names
            parse_id: "mathml-authored-parser-1",
            method: "latex",
            expected: "\\text{a b}",
          },
        },
      ]),
      [],
    );
    expect(selection.byFrozenId.size).toBe(0);
    expect(selection.rendererRows).toStrictEqual([]);
    expect(selection.observationRows).toStrictEqual([`mathml-authored-parser-1-${NAME}`]);
  });

  it("refuses one naming another file", () => {
    expect(() =>
      select(
        profile([
          {
            id: `mathml-authored-parser-1-${NAME}`,
            source: { ...parser, path: "fixtures/other.yaml" },
            // biome-ignore lint/style/useNamingConvention: the profile's wire name
            render_observation: {},
          },
        ]),
        [],
      ),
    ).toThrow(/render observation must reference a parser fixture/);
  });
});

describe("a model observation", () => {
  const parser = {
    path: "fixtures/xml-parser-expectations.yaml",
    id: "mathml-authored-parser-1",
    sha256: "0".repeat(64),
  };

  it("is counted by name, never applied", () => {
    const selection = select(
      profile([
        {
          id: `mathml-authored-parser-1-${NAME}`,
          source: parser,
          // biome-ignore lint/style/useNamingConvention: the profile's wire name
          model_observation: { parse_id: "subject", expected: {} },
        },
      ]),
      [],
    );
    expect(selection.byFrozenId.size).toBe(0);
    expect(selection.rendererRows).toStrictEqual([]);
    expect(selection.observationRows).toStrictEqual([`mathml-authored-parser-1-${NAME}`]);
  });

  it("refuses one naming another file", () => {
    expect(() =>
      select(
        profile([
          {
            id: `mathml-authored-parser-1-${NAME}`,
            source: { ...parser, path: "fixtures/other.yaml" },
            // biome-ignore lint/style/useNamingConvention: the profile's wire name
            model_observation: { parse_id: "subject", expected: {} },
          },
        ]),
        [],
      ),
    ).toThrow(/model observation must reference a parser fixture/);
  });
});
