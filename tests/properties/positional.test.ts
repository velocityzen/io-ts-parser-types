import type { TestCase } from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { isRight } from "fp-ts/lib/Either.js";
import * as t from "io-ts";
import { describe, expect, test } from "vitest";
import {
  booleanFrom,
  codecTypeFromSeparatedValues,
  codecTypeFromString,
  Decimal,
  decimalFrom,
  floatFrom,
  integerFrom,
  nullFrom,
  TrimmedString,
  typeFromSeparatedValues,
  typeFromString,
} from "../../lib";
import { fieldNames, property, reach, right, scanNumber } from "./support";

// MM-1240 and MM-1233: the string encoders round-trip every record whose
// values fit, lose data in the documented way when they don't, and every
// schema either builds or throws a TypeError naming the field.

const kinds = [
  "integer",
  "float",
  "decimal",
  "text",
  "boolean",
  "null",
] as const;
type Kind = (typeof kinds)[number];

interface Value {
  kind: Kind;
  codec: t.Mixed;
  value: unknown;
  /** what the encoder writes for the value */
  text: string;
}

/** A value of any kind, the codec that reads it back, and its text. */
function drawValue(tc: TestCase, name: string): Value {
  const kind = tc.draw(gs.sampledFrom(kinds), `${name}: kind`);
  switch (kind) {
    case "integer": {
      const n = tc.draw(gs.integers(), name);
      return { kind, codec: integerFrom(), value: n, text: String(n) };
    }
    case "float": {
      const x = tc.draw(
        gs.floats({ allowNan: false, allowInfinity: false }),
        name,
      );
      return { kind, codec: floatFrom(), value: x, text: String(x) };
    }
    case "decimal": {
      const decimals = tc.draw(
        gs.integers({ minValue: 0, maxValue: 30 }),
        `${name}: decimals`,
      );
      const sign = tc.draw(gs.sampledFrom(["", "-"]), `${name}: sign`);
      const integer = tc.draw(
        gs.text({ alphabet: "0123456789", minSize: 1, maxSize: 40 }),
        `${name}: integer digits`,
      );
      const fraction = tc.draw(
        gs.text({ alphabet: "0123456789", maxSize: decimals }),
        `${name}: fraction digits`,
      );
      const value = new Decimal(`${sign}${integer}.${fraction}0`);
      return {
        kind,
        codec: decimalFrom({ decimals }),
        value,
        text: value.toFixed(),
      };
    }
    case "text": {
      const text = tc.draw(gs.text(), name).trim();
      return { kind, codec: TrimmedString, value: text, text };
    }
    case "boolean": {
      const b = tc.draw(gs.booleans(), name);
      const caseSensitive = tc.draw(gs.booleans(), `${name}: caseSensitive`);
      return {
        kind,
        codec: booleanFrom({ true: "true", false: "false", caseSensitive }),
        value: b,
        text: String(b),
      };
    }
    case "null": {
      const others = tc.draw(
        gs.arrays(gs.text({ maxSize: 4 }), { maxSize: 3 }),
        `${name}: other matches`,
      );
      return {
        kind,
        codec: nullFrom({ match: ["", ...others] }),
        value: null,
        text: "",
      };
    }
  }
}

/** Whether `decoded` holds what `value` was encoded from. */
function same(decoded: unknown, { kind, value, text }: Value): boolean {
  if (kind === "decimal") {
    return decoded instanceof Decimal && decoded.eq(value as Decimal);
  }
  // String(-0) is "0"
  return kind === "float" || kind === "integer"
    ? Object.is(decoded, Number(text))
    : Object.is(decoded, value);
}

const counts = gs.oneOf(
  gs.integers({ minValue: 0, maxValue: 4 }),
  gs.integers({ minValue: 0, maxValue: 30 }),
);

describe("codecTypeFromString", () => {
  const seen = reach<
    | "no fields"
    | "gap"
    | "names out of position order"
    | "empty slot"
    | "full slot"
    | Kind
  >();

  test(
    "decodes what it encodes, when every value fits its slot",
    property((tc) => {
      const names = tc.draw(
        gs.arrays(fieldNames, {
          unique: true,
          minSize: tc.draw(counts, "fields"),
          maxSize: 30,
        }),
        "names in position order",
      );
      let cursor = 0;
      const fields = names.map((name) => {
        const value = drawValue(tc, name);
        const start =
          cursor +
          tc.draw(
            gs.oneOf(
              gs.just(0),
              gs.integers({ minValue: 0, maxValue: 3 }),
              gs.integers({ minValue: 0, maxValue: 40 }),
            ),
            `${name}: gap`,
          );
        const end =
          start +
          value.text.length +
          tc.draw(
            gs.oneOf(gs.just(0), gs.integers({ minValue: 0, maxValue: 10 })),
            `${name}: room`,
          );
        cursor = end;
        return { name, start, end, ...value };
      });
      const codec = codecTypeFromString(
        Object.fromEntries(
          fields.map(({ name, start, end, codec }) => [
            name,
            { position: [start, end], codec },
          ]),
        ),
        "Row",
      );
      const record = Object.fromEntries(
        fields.map(({ name, value }) => [name, value]),
      );

      const encoded = codec.encode(record);
      expect(encoded).toHaveLength(cursor);
      const decoded = right(codec.decode(encoded)) as Record<string, unknown>;
      expect(Object.keys(decoded).sort()).toEqual(names.toSorted());
      for (const field of fields) {
        expect(same(decoded[field.name], field)).toBe(true);
      }

      if (fields.length === 0) seen(tc, "no fields");
      for (const [i, field] of fields.entries()) {
        seen(tc, field.kind);
        if (field.start > (i === 0 ? 0 : fields[i - 1].end)) seen(tc, "gap");
        if (i > 0 && field.name < fields[i - 1].name) {
          seen(tc, "names out of position order");
        }
        if (field.start === field.end) seen(tc, "empty slot");
        if (
          field.text.length > 0 &&
          field.text.length === field.end - field.start
        ) {
          seen(tc, "full slot");
        }
      }
    }),
  );

  test("round trips reached every kind of value and slot", () => {
    seen.expect(
      "no fields",
      "gap",
      "names out of position order",
      "empty slot",
      "full slot",
      ...kinds,
    );
  });

  const cut = reach<"cut" | "fits" | "cut to nothing" | "cut number fails">();

  test(
    "cuts a value longer than its slot to the slot",
    property((tc) => {
      const width = tc.draw(
        gs.oneOf(
          // 0 and 1 cut a number to nothing or to its sign
          gs.integers({ minValue: 0, maxValue: 1 }),
          gs.integers({ minValue: 0, maxValue: 6 }),
          gs.integers({ minValue: 0, maxValue: 60 }),
        ),
        "width",
      );
      const number = tc.draw(gs.booleans(), "a number");
      const value = number
        ? tc.draw(gs.integers(), "value")
        : tc.draw(gs.text({ maxSize: 120 }), "value");
      const codec = codecTypeFromString(
        {
          a: {
            position: [0, width],
            codec: number ? integerFrom() : TrimmedString,
          },
          z: { position: [width, width + 1], codec: TrimmedString },
        },
        "Cut",
      );

      const written = String(value).slice(0, width);
      cut(tc, String(value).length > width ? "cut" : "fits");
      if (width === 0) cut(tc, "cut to nothing");
      const encoded = codec.encode({ a: value, z: "z" });
      expect(encoded).toHaveLength(width + 1);
      const result = codec.decode(encoded);

      if (!number) {
        expect(right(result)).toStrictEqual({ a: written.trim(), z: "z" });
        return;
      }

      // the digits that fit, read as the grammar reads them
      const scanned = scanNumber(written, { fraction: false, exponent: false });
      if (scanned === undefined) {
        cut(tc, "cut number fails");
        expect(isRight(result)).toBe(false);
        return;
      }
      expect(right(result)).toStrictEqual({ a: Number(scanned.plain), z: "z" });
    }),
  );

  test("cuts reached values that fit, values that don't, and empty slots", () => {
    cut.expect("cut", "fits", "cut to nothing", "cut number fails");
  });
});

/**
 * Whether `value` ends where another copy of `separator` would start, so
 * that the separator written after it is found one copy early: `":"` before
 * `"::"`, `"ab"` before `"aba"`.
 */
function endsInOverlap(value: string, separator: string): boolean {
  for (let start = 1; start < separator.length; start += 1) {
    const rest = separator.slice(start);
    if (
      separator.startsWith(rest) &&
      value.endsWith(separator.slice(0, start))
    ) {
      return true;
    }
  }
  return false;
}

describe("codecTypeFromSeparatedValues", () => {
  // "" first: Hegel tries the simplest choice early in every run
  const separators = gs.oneOf(
    gs.sampledFrom(["", ",", "|", ";", "\t", ", ", "::", "aba"]),
    gs.text({ minSize: 1, maxSize: 4 }),
    // separators that overlap themselves, like ",," and "aa"
    gs.text({ alphabet: "a,", minSize: 1, maxSize: 3 }),
  );

  const seen = reach<
    | "round trip"
    | "value split"
    | "value ends in an overlap"
    | "shared column"
    | "empty column"
    | "empty separator"
    | "no fields"
  >();

  test(
    "writes each column's value between separators, and reads each column as split reads it",
    property((tc) => {
      const separator = tc.draw(separators, "separator");
      const names = tc.draw(
        gs.arrays(fieldNames, {
          unique: true,
          minSize: tc.draw(counts, "fields"),
          maxSize: 30,
        }),
        "names",
      );
      const fields = names.map((name) => {
        const column = tc.draw(
          gs.oneOf(
            gs.integers({ minValue: 0, maxValue: 6 }),
            gs.integers({ minValue: 0, maxValue: 40 }),
          ),
          `${name}: column`,
        );
        const kind = tc.draw(
          gs.sampledFrom(["text", "integer", "float"] as const),
          `${name}: kind`,
        );
        const value =
          kind === "integer"
            ? tc.draw(gs.integers(), name)
            : kind === "float"
              ? tc.draw(
                  gs.floats({ allowNan: false, allowInfinity: false }),
                  name,
                )
              : tc.draw(
                  gs.oneOf(
                    gs.text(),
                    gs.text({ alphabet: `${separator}ab`, maxSize: 8 }),
                  ),
                  name,
                );
        const codec: t.Mixed =
          kind === "integer"
            ? integerFrom()
            : kind === "float"
              ? floatFrom()
              : t.string;
        return { name, column, codec, value };
      });
      const codec = codecTypeFromSeparatedValues(
        separator,
        Object.fromEntries(
          fields.map(({ name, column, codec }) => [
            name,
            { position: column, codec },
          ]),
        ),
        "Row",
      );
      const record = Object.fromEntries(
        fields.map(({ name, value }) => [name, value]),
      );

      // the model: each column holds the value of the last field in name
      // order that uses it, and a column no field uses is empty
      const writer: (string | undefined)[] = [];
      for (const { name, column } of [...fields].sort((a, b) =>
        a.name < b.name ? -1 : 1,
      )) {
        writer[column] = name;
      }
      const written = Array.from(writer, (name) =>
        name === undefined ? "" : String(record[name]),
      ).join(separator);
      const encoded = codec.encode(record);
      expect(encoded).toBe(written);

      // each field reads its column as the whole line split would have it
      const split = encoded.split(separator);
      const cells = split.length === 0 ? [encoded] : split;
      const reads = fields.map(({ codec, column }) =>
        codec.decode(cells[column]),
      );
      const result = codec.decode(encoded);
      if (reads.every((read) => isRight(read))) {
        expect(right(result)).toStrictEqual(
          Object.fromEntries(
            fields.map(({ name }, i) => [
              name,
              (reads[i] as { right: unknown }).right,
            ]),
          ),
        );
      } else {
        expect(isRight(result)).toBe(false);
      }

      // the README: values that don't contain the separator, nor end where
      // another copy of it would start, come back
      const shared = new Set(fields.map((f) => f.column)).size < fields.length;
      const contained = fields.some(({ value }) =>
        String(value).includes(separator),
      );
      const overlapped = fields.some(({ value }) =>
        endsInOverlap(String(value), separator),
      );
      if (separator !== "" && !shared && !contained && !overlapped) {
        const decoded = right(result) as Record<string, unknown>;
        for (const { name, value } of fields) {
          // String(-0) is "0"
          expect(
            Object.is(
              decoded[name],
              typeof value === "number" ? Number(String(value)) : value,
            ),
          ).toBe(true);
        }
        seen(tc, "round trip");
      }

      if (contained) seen(tc, "value split");
      if (overlapped && !contained) seen(tc, "value ends in an overlap");
      if (shared) seen(tc, "shared column");
      // a hole in the array: a column before the last that no field uses
      if (writer.includes(undefined)) seen(tc, "empty column");
      if (separator === "") seen(tc, "empty separator");
      if (fields.length === 0) seen(tc, "no fields");
    }),
  );

  /** Where another copy of `separator` would start inside it. */
  const overlaps = (separator: string) =>
    Array.from(separator, (_, start) => start).filter(
      (start) => start > 0 && separator.startsWith(separator.slice(start)),
    );

  test(
    "a value that ends where another copy of a separator that overlaps itself would start reads back cut short, as the README says",
    property((tc) => {
      const separator = tc.draw(
        gs.oneOf(
          gs.sampledFrom(["::", "aba", "aaa", ":a:"]),
          gs
            .text({ alphabet: "a:", minSize: 2, maxSize: 5 })
            .filter((s) => overlaps(s).length > 0),
        ),
        "separator",
      );
      // the value's end: the separator up to where another copy starts
      const start = tc.draw(gs.sampledFrom(overlaps(separator)), "copy at");
      const a = `${tc.draw(gs.text({ alphabet: "a:b", maxSize: 8 }), "a, before its end")}${separator.slice(0, start)}`;
      const b = tc.draw(gs.text({ maxSize: 8 }), "b");
      const codec = codecTypeFromSeparatedValues(
        separator,
        {
          a: { position: 0, codec: t.string },
          b: { position: 1, codec: t.string },
        },
        "Row",
      );

      const decoded = right(codec.decode(codec.encode({ a, b })));
      // the first separator found starts inside a
      expect(a.startsWith(decoded.a)).toBe(true);
      expect(decoded.a.length).toBeLessThan(a.length);
    }),
  );

  test("separated values reached every kind of line", () => {
    seen.expect(
      "round trip",
      "value split",
      "shared column",
      "empty column",
      "empty separator",
      "no fields",
    );
  });
});

describe("schemas", () => {
  const numbers = gs.oneOf<unknown>(
    gs.sampledFrom<unknown>([
      0,
      -0,
      1,
      2,
      5,
      40,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      2 ** 32,
      Number.MAX_SAFE_INTEGER,
      2 ** 53,
      Number.MAX_VALUE,
      Number.MIN_VALUE,
    ]),
    gs.integers({ minValue: 0, maxValue: 100 }),
    gs.integers(),
    gs.floats(),
  );
  const notNumbers = gs.sampledFrom<unknown>([
    "1",
    "",
    null,
    undefined,
    1n,
    true,
    {},
    [],
    [0, 1],
  ]);

  const isColumn = (u: unknown): u is number =>
    Number.isSafeInteger(u) && (u as number) >= 0;
  const isSlot = (u: unknown): u is [number, number] =>
    Array.isArray(u) &&
    u.length === 2 &&
    isColumn(u[0]) &&
    Number.isSafeInteger(u[1]) &&
    u[0] <= (u[1] as number);

  /**
   * Up to 3 fields with drawn names and positions; the field whose name
   * sorts first among those that can't work, or undefined.
   */
  function drawSchema<P>(
    tc: TestCase,
    positions: gs.PrintableGenerator<P>,
    valid: (position: unknown) => boolean,
  ) {
    // __proto__ in one schema in six, so that most schemas can build
    const proto =
      tc.draw(gs.integers({ minValue: 0, maxValue: 5 }), "__proto__") === 0;
    const fields = tc
      .draw(gs.arrays(fieldNames, { unique: true, maxSize: 3 }), "names")
      .concat(proto ? ["__proto__"] : [])
      .map((name) => ({
        name,
        position: tc.draw(positions, `${name}: position`),
      }));
    const wrong = fields
      .filter(({ name, position }) => name === "__proto__" || !valid(position))
      .map(({ name }) => name)
      .sort()
      .at(0);
    return { fields, wrong };
  }

  const fixedSeen = reach<"valid" | "invalid" | "__proto__">();

  test(
    "a fixed-width schema builds when every position is [start, end] with 0 <= start <= end, and throws a TypeError naming a field otherwise",
    property((tc) => {
      const { fields, wrong } = drawSchema(
        tc,
        gs.oneOf<unknown>(
          gs.tuples(numbers, numbers),
          gs
            .tuples(
              gs.integers({ minValue: 0, maxValue: 60 }),
              gs.integers({ minValue: 0, maxValue: 60 }),
            )
            .map(([a, b]) => [Math.min(a, b), Math.max(a, b)]),
          gs.arrays(gs.oneOf(numbers, notNumbers), { maxSize: 4 }),
          numbers,
          notNumbers,
        ),
        isSlot,
      );
      fixedSeen(tc, wrong === undefined ? "valid" : "invalid");
      if (fields.some((f) => f.name === "__proto__"))
        fixedSeen(tc, "__proto__");
      const schema = Object.fromEntries(
        fields.map(({ name, position }) => [
          name,
          { position, codec: t.string },
        ]),
      );

      for (const build of [typeFromString, codecTypeFromString]) {
        const make = () => build(schema as never, "X");
        if (wrong !== undefined) {
          expect(make).toThrow(TypeError);
          expect(make).toThrow(`field "${wrong}"`);
          continue;
        }

        const codec = make();
        expect(Object.isFrozen(codec.schema)).toBe(true);
        const line = "x".repeat(60);
        const decoded = right(codec.decode(line)) as Record<string, unknown>;
        for (const { name, position } of fields) {
          const [start, end] = position as [number, number];
          expect(codec.schema[name]).toEqual([start, end]);
          expect(decoded[name]).toBe(line.substring(start, end));
        }
      }
    }),
  );

  const columnSeen = reach<"valid" | "invalid" | "__proto__">();

  test(
    "a separated-values schema builds when every column is an integer from 0, and throws a TypeError naming a field otherwise",
    property((tc) => {
      const { fields, wrong } = drawSchema(
        tc,
        gs.oneOf<unknown>(numbers, notNumbers),
        isColumn,
      );
      columnSeen(tc, wrong === undefined ? "valid" : "invalid");
      if (fields.some((f) => f.name === "__proto__"))
        columnSeen(tc, "__proto__");
      const schema = Object.fromEntries(
        fields.map(({ name, position }) => [
          name,
          { position, codec: t.unknown },
        ]),
      );

      for (const build of [
        typeFromSeparatedValues,
        codecTypeFromSeparatedValues,
      ]) {
        const make = () => build(",", schema as never, "X");
        if (wrong !== undefined) {
          expect(make).toThrow(TypeError);
          expect(make).toThrow(`field "${wrong}"`);
          continue;
        }

        const codec = make();
        expect(Object.isFrozen(codec.schema)).toBe(true);
        for (const { name, position } of fields) {
          expect(codec.schema[name]).toBe(position);
        }
      }
    }),
  );

  test("schemas reached valid and invalid positions, and __proto__", () => {
    fixedSeen.expect("valid", "invalid", "__proto__");
    columnSeen.expect("valid", "invalid", "__proto__");
  });
});
