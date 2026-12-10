import type { TestCase } from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import * as t from "io-ts";
import { describe, expect, test } from "vitest";
import {
  codecTypeFromSeparatedValues,
  codecTypeFromString,
  Decimal,
  decimalFrom,
  integerFrom,
  TrimmedString,
  typeFromSeparatedValues,
  typeFromString,
} from "../../lib";
import { property, reach, right } from "./support";

// MM-1240 and MM-1233: the string encoders round-trip every record whose
// values fit, lose data in the documented way when they don't, and every
// schema either builds or throws a TypeError.

type Kind = "integer" | "text" | "decimal";

interface Field {
  name: string;
  kind: Kind;
  start: number;
  end: number;
}

const codecs: Record<Kind, t.Mixed> = {
  integer: integerFrom(),
  text: TrimmedString,
  decimal: decimalFrom({ decimals: 2 }),
};

const letters = "abcXYZ019-_.";

/** Fields laid out left to right, with gaps, named in another order. */
function drawLayout(tc: TestCase): Field[] {
  const count = tc.draw(gs.integers({ minValue: 1, maxValue: 5 }), "fields");
  const names = tc.draw(
    gs.permutations(["f0", "f1", "f2", "f3", "f4"].slice(0, count)),
    "names in position order",
  );
  let start = 0;
  return names.map((name) => {
    start += tc.draw(gs.integers({ minValue: 0, maxValue: 2 }), `${name}: gap`);
    const width = tc.draw(
      gs.integers({ minValue: 1, maxValue: 8 }),
      `${name}: width`,
    );
    const kind = tc.draw(
      gs.sampledFrom<Kind>(["integer", "text", "decimal"]),
      `${name}: kind`,
    );
    const field = { name, kind, start, end: start + width };
    start += width;
    return field;
  });
}

/** A value of `field`'s kind whose text fits its width. */
function drawFitting(tc: TestCase, { name, kind, start, end }: Field): unknown {
  const width = end - start;
  if (kind === "integer") {
    return tc.draw(
      gs.integers({
        minValue: width === 1 ? 0 : -(10 ** (width - 1) - 1),
        maxValue: 10 ** width - 1,
      }),
      name,
    );
  }

  if (kind === "text") {
    return tc
      .draw(gs.text({ alphabet: `${letters} `, maxSize: width }), name)
      .trim();
  }

  // digits, then up to 2 decimals if they fit
  const integer = tc.draw(
    gs.text({ alphabet: "0123456789", minSize: 1, maxSize: width }),
    `${name}: integer digits`,
  );
  const room = width - integer.length - 1;
  const fraction =
    room < 1
      ? ""
      : tc.draw(
          gs.text({ alphabet: "0123456789", maxSize: Math.min(2, room) }),
          `${name}: fraction digits`,
        );
  return new Decimal(fraction === "" ? integer : `${integer}.${fraction}`);
}

function schemaOf(fields: Field[]) {
  return Object.fromEntries(
    fields.map(({ name, kind, start, end }) => [
      name,
      { position: [start, end], codec: codecs[kind] },
    ]),
  );
}

function expectSameRecord(
  decoded: Record<string, unknown>,
  record: Record<string, unknown>,
) {
  expect(Object.keys(decoded).sort()).toEqual(Object.keys(record).sort());
  for (const [name, value] of Object.entries(record)) {
    if (value instanceof Decimal) {
      expect((decoded[name] as Decimal).eq(value)).toBe(true);
    } else {
      expect(decoded[name]).toStrictEqual(value);
    }
  }
}

describe("codecTypeFromString", () => {
  const seen = reach<
    | "gap"
    | "names out of position order"
    | "negative"
    | "empty text"
    | "full slot"
  >();

  test(
    "decodes what it encodes, when every value fits its slot",
    property((tc) => {
      const fields = drawLayout(tc);
      const codec = codecTypeFromString(schemaOf(fields), "Row");
      const record = Object.fromEntries(
        fields.map((field) => [field.name, drawFitting(tc, field)]),
      );

      const encoded = codec.encode(record);
      expect(encoded.length).toBe(Math.max(...fields.map((f) => f.end)));
      expectSameRecord(right(codec.decode(encoded)), record);

      if (fields.some((f, i) => f.start > (fields[i - 1]?.end ?? 0)))
        seen(tc, "gap");
      if (fields.some((f, i) => i > 0 && f.name < fields[i - 1].name)) {
        seen(tc, "names out of position order");
      }
      for (const field of fields) {
        const value = record[field.name];
        if (typeof value === "number" && value < 0) seen(tc, "negative");
        if (value === "") seen(tc, "empty text");
        if (
          String(value instanceof Decimal ? value.toFixed() : value).length ===
          field.end - field.start
        ) {
          seen(tc, "full slot");
        }
      }
    }),
  );

  test("round trips reached gaps, reordered names, negatives, empty and full slots", () => {
    seen.expect(
      "gap",
      "names out of position order",
      "negative",
      "empty text",
      "full slot",
    );
  });

  const cut = reach<"cut" | "fits">();

  test(
    "cuts a text longer than its slot to the slot",
    property((tc) => {
      const width = tc.draw(gs.integers({ minValue: 1, maxValue: 6 }), "width");
      const value = tc.draw(
        gs.text({ alphabet: `${letters} `, maxSize: 12 }),
        "value",
      );
      const codec = codecTypeFromString(
        {
          a: { position: [0, width], codec: TrimmedString },
          z: { position: [width, width + 1], codec: TrimmedString },
        },
        "Cut",
      );

      cut(tc, value.length > width ? "cut" : "fits");
      const encoded = codec.encode({ a: value, z: "z" });
      expect(encoded).toHaveLength(width + 1);
      expect(right(codec.decode(encoded))).toStrictEqual({
        a: value.slice(0, width).trim(),
        z: "z",
      });
    }),
  );

  test("cut reached values that fit and values that don't", () => {
    cut.expect("cut", "fits");
  });
});

describe("codecTypeFromSeparatedValues", () => {
  const separators = [",", "|", ";", "\t", "::", " | "];

  function drawColumns(tc: TestCase) {
    const count = tc.draw(gs.integers({ minValue: 1, maxValue: 5 }), "fields");
    const columns = tc.draw(
      gs
        .permutations([0, 1, 2, 3, 4, 5, 6, 7])
        .map((all) => all.slice(0, count)),
      "columns",
    );
    return columns.map((column, i) => ({
      name: `f${String(i)}`,
      column,
      kind: tc.draw(
        gs.sampledFrom(["integer", "text"] as const),
        `f${String(i)}: kind`,
      ),
    }));
  }

  const seen = reach<
    "empty column" | "empty value" | "multi-character separator"
  >();

  test(
    "decodes what it encodes, when no value contains the separator",
    property((tc) => {
      const separator = tc.draw(gs.sampledFrom(separators), "separator");
      const fields = drawColumns(tc);
      const alphabet = Array.from(`${letters} `)
        .filter((c) => !separator.includes(c))
        .join("");
      const codec = codecTypeFromSeparatedValues(
        separator,
        Object.fromEntries(
          fields.map(({ name, column, kind }) => [
            name,
            {
              position: column,
              codec: kind === "integer" ? integerFrom() : t.string,
            },
          ]),
        ),
        "Row",
      );
      const record = Object.fromEntries(
        fields.map(({ name, kind }) => [
          name,
          kind === "integer"
            ? tc.draw(gs.integers(), name)
            : tc.draw(gs.text({ alphabet, maxSize: 8 }), name),
        ]),
      );

      const encoded = codec.encode(record);
      const cells = encoded.split(separator);
      const last = Math.max(...fields.map((f) => f.column));
      expect(cells).toHaveLength(last + 1);
      for (let column = 0; column <= last; column += 1) {
        if (!fields.some((f) => f.column === column)) {
          seen(tc, "empty column");
          expect(cells[column]).toBe("");
        }
      }
      if (Object.values(record).includes("")) seen(tc, "empty value");
      if (separator.length > 1) seen(tc, "multi-character separator");

      expect(right(codec.decode(encoded))).toStrictEqual(record);
    }),
  );

  test("round trips reached empty columns, empty values and long separators", () => {
    seen.expect("empty column", "empty value", "multi-character separator");
  });

  test(
    "splits a value that contains the separator: the first such field decodes to its text before the separator",
    property((tc) => {
      const separator = tc.draw(gs.sampledFrom([",", "|", ";"]), "separator");
      const fields = drawColumns(tc).map((f) => ({
        ...f,
        kind: "text" as const,
      }));
      const codec = codecTypeFromSeparatedValues(
        separator,
        Object.fromEntries(
          fields.map(({ name, column }) => [
            name,
            { position: column, codec: t.string },
          ]),
        ),
        "Row",
      );
      const record = Object.fromEntries(
        fields.map(({ name }) => [
          name,
          tc.draw(gs.text({ alphabet: `abc ${separator}`, maxSize: 6 }), name),
        ]),
      );
      const split = fields
        .filter(({ name }) => record[name].includes(separator))
        .sort((a, b) => a.column - b.column)
        .at(0);
      if (split === undefined) {
        // no value holds the separator
        tc.reject();
        return;
      }

      const decoded = right(codec.decode(codec.encode(record))) as Record<
        string,
        string
      >;
      expect(decoded[split.name]).toBe(record[split.name].split(separator)[0]);
      for (const field of fields.filter((f) => f.column < split.column)) {
        expect(decoded[field.name]).toBe(record[field.name]);
      }
    }),
  );
});

describe("schemas", () => {
  const numbers = [
    0,
    1,
    2,
    5,
    40,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    2 ** 53,
  ];
  const fixedSeen = reach<"valid" | "invalid">();
  const columnSeen = reach<"valid" | "invalid">();

  test(
    "a fixed-width position builds when it is [start, end] with 0 <= start <= end, and throws a TypeError otherwise",
    property((tc) => {
      const position = tc.draw(
        gs.oneOf(
          // pairs, half of them in order
          gs.tuples(gs.sampledFrom(numbers), gs.sampledFrom(numbers)),
          gs.arrays(gs.sampledFrom(numbers), { minSize: 0, maxSize: 3 }),
        ),
        "position",
      );
      const [start, end] = position;
      const valid =
        position.length === 2 &&
        Number.isSafeInteger(start) &&
        Number.isSafeInteger(end) &&
        start >= 0 &&
        start <= end;
      fixedSeen(tc, valid ? "valid" : "invalid");

      for (const build of [typeFromString, codecTypeFromString]) {
        const make = () => build({ a: { position, codec: t.string } }, "X");
        if (valid) {
          const codec = make();
          expect(codec.schema.a).toEqual([start, end]);
          expect(Object.isFrozen(codec.schema)).toBe(true);
          expect(right(codec.decode("x".repeat(Math.min(end, 50))))).toEqual({
            a: "x".repeat(Math.min(end, 50)).substring(start, end),
          });
        } else {
          expect(make).toThrow(TypeError);
        }
      }
    }),
  );

  test(
    "a column builds when it is an integer from 0, and throws a TypeError otherwise",
    property((tc) => {
      const position = tc.draw(gs.sampledFrom(numbers), "position");
      const valid = Number.isSafeInteger(position) && position >= 0;
      columnSeen(tc, valid ? "valid" : "invalid");

      for (const build of [
        typeFromSeparatedValues,
        codecTypeFromSeparatedValues,
      ]) {
        const make = () =>
          build(",", { a: { position, codec: t.unknown } }, "X");
        if (valid) {
          expect(make().schema.a).toBe(position);
        } else {
          expect(make).toThrow(TypeError);
        }
      }
    }),
  );

  test("schemas reached valid and invalid positions and columns", () => {
    fixedSeen.expect("valid", "invalid");
    columnSeen.expect("valid", "invalid");
  });
});
