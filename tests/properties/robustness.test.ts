import type { TestCase } from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { isRight } from "fp-ts/lib/Either.js";
import * as t from "io-ts";
import { describe, expect, test } from "vitest";
import {
  booleanFrom,
  codecTypeFromSeparatedValues,
  codecTypeFromString,
  DecimalFromPercentString,
  decimalFrom,
  floatFrom,
  integerFrom,
  matchPartial,
  nullFrom,
  TrimmedString,
  typeFromRegexp,
  typeFromSeparatedValues,
  typeFromString,
  ZeroFromNull,
} from "../../lib";
import {
  anything,
  fieldNames,
  lookAlike,
  numberTexts,
  optionValues,
  property,
  reach,
  regexpFlags,
  validNumberTexts,
} from "./support";

// Every codec, built with options drawn for each test case, on any input:
// decode returns an Either and never throws, what it decodes passes its own
// `is` (the bug class of MM-1223 and MM-1242), and a failure's root context
// holds the input. The scalar codecs' failures carry the input itself as
// their value (MM-1225).

/** A codec built for one test case, and inputs near what it decodes. */
interface Built {
  codec: t.Mixed;
  near: gs.PrintableGenerator<unknown>;
}

type Builder = (tc: TestCase) => Built;

/** A number codec's `regexp` option, and how it wraps a number in the input. */
function drawRegexpOption(tc: TestCase): {
  regexp?: RegExp;
  wrap: (text: string) => string;
} {
  const shape = tc.draw(gs.sampledFrom(["none", "named", "ended"]), "regexp");
  const flags = tc.draw(regexpFlags, "regexp flags");
  if (shape === "none") {
    return { wrap: (text) => text };
  }

  return shape === "named"
    ? {
        regexp: new RegExp(String.raw`qty=(\S*)`, flags),
        wrap: (text) => `qty=${text.trim()}`,
      }
    : {
        regexp: new RegExp("^([^;]*);", flags),
        wrap: (text) => `${text};`,
      };
}

/** Each named option absent, undefined, true or false. */
function drawFlags(tc: TestCase, ...names: string[]): Record<string, unknown> {
  const options: Record<string, unknown> = {};
  for (const name of names) {
    const flag = tc.draw(
      gs.sampledFrom(["absent", undefined, true, false] as const),
      name,
    );
    if (flag !== "absent") options[name] = flag;
  }
  return options;
}

const scalars: Record<string, Builder> = {
  integerFrom: (tc) => {
    const { regexp, wrap } = drawRegexpOption(tc);
    return {
      codec: integerFrom({ regexp }),
      near: gs.oneOf(validNumberTexts, gs.integers().map(String)).map(wrap),
    };
  },
  floatFrom: (tc) => {
    const { regexp, wrap } = drawRegexpOption(tc);
    return { codec: floatFrom({ regexp }), near: validNumberTexts.map(wrap) };
  },
  decimalFrom: (tc) => {
    const { regexp, wrap } = drawRegexpOption(tc);
    const decimals = tc.draw(
      gs.oneOf(
        gs.integers({ minValue: 0, maxValue: 6 }),
        gs.integers({ minValue: 0, maxValue: 500 }),
      ),
      "decimals",
    );
    const precision = tc.draw(
      gs.integers({ minValue: 1, maxValue: 1e9 }),
      "precision",
    );
    return {
      codec: decimalFrom({ decimals, precision, regexp }),
      near: validNumberTexts.map(wrap),
    };
  },
  DecimalFromPercentString: () => ({
    codec: DecimalFromPercentString,
    near: validNumberTexts.map((n) => `${n}%`),
  }),
  ZeroFromNull: () => ({ codec: ZeroFromNull, near: gs.none() }),
  booleanFrom: (tc) => {
    const given = tc.draw(
      gs.sampledFrom(["both", "true", "false"] as const),
      "values given",
    );
    const options = drawFlags(tc, "caseSensitive", "strict");
    if (given !== "false") options.true = tc.draw(optionValues, "true");
    if (given !== "true") options.false = tc.draw(optionValues, "false");
    return {
      codec: booleanFrom(options as Parameters<typeof booleanFrom>[0]),
      near: gs.oneOf(lookAlike(options.true), lookAlike(options.false)),
    };
  },
  nullFrom: (tc) => {
    const match = tc.draw(gs.arrays(anything, { maxSize: 4 }), "match");
    const options = { ...drawFlags(tc, "caseSensitive"), match };
    return {
      codec: nullFrom(options),
      near: gs.oneOf(gs.just(undefined), ...match.map(lookAlike)),
    };
  },
  TrimmedString: () => ({ codec: TrimmedString, near: gs.text() }),
};

/** Scalars that read a string, for the fields of the record codecs. */
const fieldBuilders: Builder[] = [
  scalars.integerFrom,
  scalars.floatFrom,
  scalars.decimalFrom,
  scalars.DecimalFromPercentString,
  scalars.TrimmedString,
  () => ({ codec: t.string, near: gs.text() }),
  (tc) => {
    const [whenTrue, whenFalse] = tc.draw(
      gs.tuples(gs.text({ maxSize: 6 }), gs.text({ maxSize: 6 })),
      "true and false",
    );
    const caseSensitive = tc.draw(gs.booleans(), "caseSensitive");
    return {
      codec: booleanFrom({ true: whenTrue, false: whenFalse, caseSensitive }),
      near: gs.oneOf(lookAlike(whenTrue), lookAlike(whenFalse)),
    };
  },
  (tc) => {
    const match = tc.draw(
      gs.arrays(gs.text({ maxSize: 6 }), { maxSize: 3 }),
      "match",
    );
    return {
      codec: nullFrom({ match }),
      near: gs.oneOf(gs.just(""), ...match.map(lookAlike)),
    };
  },
];

interface Field extends Built {
  name: string;
}

/** Up to 4 fields with distinct names, each with a codec that reads a string. */
function drawFields(tc: TestCase): Field[] {
  const names = tc.draw(
    gs.arrays(fieldNames, { maxSize: 4, unique: true }),
    "field names",
  );
  return names.map((name) => {
    const build = tc.draw(
      gs.integers({ minValue: 0, maxValue: fieldBuilders.length - 1 }),
      `${name}: codec`,
    );
    return { name, ...fieldBuilders[build](tc) };
  });
}

/** A line with `text` written into each slot, cut or padded to fit it. */
function fixedLine(
  slots: { start: number; end: number; text: string }[],
): string {
  let line = "";
  for (const { start, end, text } of slots) {
    const width = end - start;
    line =
      line.padEnd(start, " ").substring(0, start) +
      text.slice(0, width).padEnd(width, " ") +
      line.substring(end);
  }
  return line;
}

/** A fixed-width record of drawn fields from `offset` on, and lines near it. */
function drawFixedWidth(tc: TestCase, offset: number) {
  let cursor = offset;
  const slots = drawFields(tc).map((field) => {
    const start =
      cursor + tc.draw(gs.integers({ minValue: 0, maxValue: 3 }), "gap");
    const end =
      start +
      tc.draw(
        gs.integers({ minValue: 0, maxValue: 12 }),
        `${field.name}: width`,
      );
    cursor = end;
    return { ...field, start, end };
  });
  const schema = Object.fromEntries(
    slots.map(({ name, codec, start, end }) => [
      name,
      { position: [start, end], codec },
    ]),
  );
  const near = gs.composite((inner) =>
    fixedLine(
      slots.map(({ name, near, start, end }) => ({
        start,
        end,
        text: String(inner.draw(near, name)),
      })),
    ),
  );
  return { schema, near };
}

/** Separators: strings, and regexps with a string each matches. */
const separators = gs.oneOf<{ separator: string | RegExp; sample: string }>(
  gs
    .oneOf(
      gs.sampledFrom([",", "|", ";", "\t", "::", ", ", ""]),
      gs.text({ minSize: 1, maxSize: 3 }),
    )
    .map((separator) => ({ separator, sample: separator })),
  gs.sampledFrom([
    { separator: /\s*,\s*/, sample: " , " },
    { separator: /[;|]/, sample: "|" },
    { separator: /(,)/, sample: "," },
    { separator: /\t+/g, sample: "\t\t" },
  ]),
);

/** A separated-values record of drawn fields, and lines near it. */
function drawSeparated(tc: TestCase, regexps: boolean) {
  const { separator, sample } = tc.draw(
    regexps
      ? separators
      : separators.filter((s) => typeof s.separator === "string"),
    "separator",
  );
  const columns = drawFields(tc).map((field) => ({
    ...field,
    column: tc.draw(
      gs.integers({ minValue: 0, maxValue: 6 }),
      `${field.name}: column`,
    ),
  }));
  const schema = Object.fromEntries(
    columns.map(({ name, codec, column }) => [
      name,
      { position: column, codec },
    ]),
  );
  const near = gs.composite((inner) => {
    const cells: (string | undefined)[] = [];
    for (const { name, near, column } of columns) {
      cells[column] = String(inner.draw(near, name));
    }
    return Array.from(cells, (cell) => cell ?? "").join(sample);
  });
  return { separator, schema, near };
}

const records: Record<string, Builder> = {
  typeFromRegexp: (tc) => {
    const flags = tc.draw(regexpFlags, "flags");
    const word = gs.text({ maxSize: 6 });
    const shape = tc.draw(
      gs.sampledFrom(["number-word", "a,b", "optional group"] as const),
      "pattern",
    );
    if (shape === "number-word") {
      return {
        codec: typeFromRegexp(
          new RegExp(String.raw`(?<a>-?\d+)-(?<b>\w*)`, flags),
          t.type({ a: integerFrom(), b: t.string }),
        ),
        near: gs
          .tuples(gs.integers(), word)
          .map(([n, w]) => `${String(n)}-${w}`),
      };
    }
    if (shape === "a,b") {
      return {
        codec: typeFromRegexp(
          new RegExp("^(?<a>[^,]*),(?<b>[^,]*)$", flags),
          t.type({ a: t.string, b: TrimmedString }),
        ),
        near: gs.tuples(word, word).map(([a, b]) => `${a},${b}`),
      };
    }
    return {
      codec: typeFromRegexp(
        new RegExp(String.raw`(?<a>\d+)?:(?<b>.*)`, flags),
        t.type({ a: t.union([integerFrom(), t.undefined]), b: t.string }),
      ),
      near: gs
        .tuples(
          gs.oneOf(
            gs.just(""),
            gs.text({ alphabet: "0123456789", minSize: 1, maxSize: 5 }),
          ),
          word,
        )
        .map(([a, b]) => `${a}:${b}`),
    };
  },
  typeFromString: (tc) => {
    const { schema, near } = drawFixedWidth(tc, 0);
    return { codec: typeFromString(schema, "Fixed"), near };
  },
  codecTypeFromString: (tc) => {
    const { schema, near } = drawFixedWidth(tc, 0);
    return { codec: codecTypeFromString(schema, "Fixed"), near };
  },
  typeFromSeparatedValues: (tc) => {
    const { separator, schema, near } = drawSeparated(tc, true);
    return { codec: typeFromSeparatedValues(separator, schema, "Rows"), near };
  },
  codecTypeFromSeparatedValues: (tc) => {
    const { separator, schema, near } = drawSeparated(tc, false);
    return {
      codec: codecTypeFromSeparatedValues(separator as string, schema, "Rows"),
      near,
    };
  },
  matchPartial: (tc) => {
    const kinds = tc.draw(
      gs.arrays(gs.characters(), { maxSize: 4, unique: true }),
      "kinds",
    );
    const width = Math.max(1, ...kinds.map((kind) => kind.length));
    const cases = kinds.map((kind) => ({
      kind: kind.padEnd(width, " "),
      ...drawFixedWidth(tc, width),
    }));
    return {
      codec: matchPartial(
        codecTypeFromString(
          { kind: { position: [0, width], codec: t.string } },
          "Kind",
        ),
        cases.map(({ kind, schema }) => [
          t.type({ kind: t.literal(kind) }),
          codecTypeFromString(schema, `Case ${kind}`),
        ]) as [t.Mixed, t.Mixed][],
      ),
      near:
        cases.length === 0
          ? gs.text()
          : gs.oneOf(
              ...cases.map(({ kind, near }) =>
                near.map((line) => `${kind}${line.slice(width)}`),
              ),
            ),
    };
  },
};

describe("robustness", () => {
  for (const [name, build] of Object.entries({ ...scalars, ...records })) {
    const seen = reach<"decoded" | "failed">();
    const scalar = name in scalars;

    test(
      `${name}: decode never throws, what it decodes passes is, and failures hold the input`,
      property((tc) => {
        const { codec, near } = build(tc);
        // near half the time, so that every codec decodes some
        const input = tc.draw(
          gs.oneOf(near, gs.oneOf(numberTexts, anything)),
          "input",
        );
        const result = codec.decode(input);

        if (isRight(result)) {
          seen(tc, "decoded");
          expect(codec.is(result.right)).toBe(true);
          return;
        }

        seen(tc, "failed");
        expect(result.left.length).toBeGreaterThan(0);
        // Object.is, so that comparing reads nothing from the input
        for (const error of result.left) {
          expect(Object.is(error.context[0].actual, input)).toBe(true);
          if (scalar) {
            expect(Object.is(error.value, input)).toBe(true);
          }
        }
      }),
    );

    test(`${name}: inputs both decoded and failed`, () => {
      seen.expect("decoded", "failed");
    });
  }
});
