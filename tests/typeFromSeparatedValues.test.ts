import * as t from "io-ts";
import { BooleanFromString, NumberFromString } from "io-ts-types";
import { describe, expect, test } from "vitest";
import {
  codecTypeFromSeparatedValues,
  decodeOrUndefined as decode,
  typeFromSeparatedValues,
} from "../lib";

describe("typeFromSeparatedValues", () => {
  test("decode", () => {
    const codec = typeFromSeparatedValues(
      "|",
      {
        prop1: {
          position: 1,
          codec: NumberFromString,
        },
        prop2: {
          position: 0,
          codec: BooleanFromString,
        },
      },
      "TestCodec",
    );

    expect(decode(codec, "true|78")).toEqual({
      prop1: 78,
      prop2: true,
    });
  });

  test("encode", () => {
    const codec = typeFromSeparatedValues(
      "|",
      {
        prop1: {
          position: 1,
          codec: NumberFromString,
        },
        prop2: {
          position: 0,
          codec: BooleanFromString,
        },
      },
      "TestCodec",
    );

    expect(
      codec.encode({
        prop1: 2,
        prop2: true,
      }),
    ).toEqual({
      prop1: "2",
      prop2: "true",
    });
  });
});

describe("codecTypeFromSeparatedValues", () => {
  test("decode", () => {
    const codec = codecTypeFromSeparatedValues(
      "|",
      {
        prop1: {
          position: 1,
          codec: NumberFromString,
        },
        prop2: {
          position: 0,
          codec: BooleanFromString,
        },
      },
      "TestCodec",
    );

    expect(decode(codec, "true|78")).toEqual({
      prop1: 78,
      prop2: true,
    });
  });

  test("encode", () => {
    const codec = codecTypeFromSeparatedValues(
      "|",
      {
        prop1: {
          position: 1,
          codec: NumberFromString,
        },
        prop2: {
          position: 0,
          codec: BooleanFromString,
        },
      },
      "TestCodec",
    );

    expect(
      codec.encode({
        prop1: 2,
        prop2: true,
      }),
    ).toEqual("true|2");
  });
});

describe("separated-values schema", () => {
  const schema = {
    prop1: { position: 1, codec: NumberFromString },
    prop2: { position: 0, codec: BooleanFromString },
  };

  test("props are the field codecs", () => {
    for (const codec of [
      typeFromSeparatedValues("|", schema, "T"),
      codecTypeFromSeparatedValues("|", schema, "C"),
    ]) {
      expect(codec.props.prop1).toBe(NumberFromString);
      expect(codec.props.prop2).toBe(BooleanFromString);
    }
  });

  test("schema holds the columns, frozen and read-only", () => {
    const codec = typeFromSeparatedValues("|", schema, "T");
    expect(codec.schema).toEqual({ prop1: 1, prop2: 0 });
    expect(Object.isFrozen(codec.schema)).toBe(true);
  });

  test("a position that isn't a column index is refused when the codec is built", () => {
    for (const position of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(
        () =>
          typeFromSeparatedValues(
            "|",
            { a: { position, codec: t.string } },
            "X",
          ),
        String(position),
      ).toThrow(TypeError);
      expect(
        () =>
          codecTypeFromSeparatedValues(
            "|",
            { a: { position, codec: t.string } },
            "X",
          ),
        String(position),
      ).toThrow(TypeError);
    }

    expect(() =>
      typeFromSeparatedValues(
        "|",
        { a: { position: -1, codec: t.string } },
        "X",
      ),
    ).toThrow(
      'typeFromSeparatedValues: field "a" has position -1, expected a column index, an integer from 0',
    );
  });

  test("a column of another type is refused with the field's name", () => {
    // what JavaScript callers can pass, past the types
    const cases: [unknown, string][] = [
      ["1", '"1"'],
      [1n, "1n"],
      [null, "null"],
      [Object.create(null), "an object"],
      [() => 1, "a function"],
      [Symbol("s"), "Symbol(s)"],
    ];
    for (const [position, shown] of cases) {
      for (const build of [
        typeFromSeparatedValues,
        codecTypeFromSeparatedValues,
      ]) {
        expect(() =>
          build("|", { a: { position, codec: t.string } } as never, "X"),
        ).toThrow(
          new TypeError(
            `${build.name}: field "a" has position ${shown}, expected a column index, an integer from 0`,
          ),
        );
      }
    }
  });

  test("a field named __proto__ is refused, since assigning it sets the prototype", () => {
    // an object literal's computed key makes an own property, as JSON.parse does
    const schema = { ["__proto__"]: { position: 0, codec: t.string } };
    for (const build of [
      typeFromSeparatedValues,
      codecTypeFromSeparatedValues,
    ]) {
      expect(() => build("|", schema, "X")).toThrow(
        new TypeError(
          `${build.name}: field "__proto__" can't be read or written, since assigning it sets an object's prototype`,
        ),
      );
    }
  });

  test("decode reads missing columns as undefined, and splits by a regexp", () => {
    const codec = typeFromSeparatedValues(
      /\s*;\s*/,
      {
        a: { position: 0, codec: t.string },
        c: { position: 2, codec: t.union([t.string, t.undefined]) },
      },
      "T",
    );
    expect(decode(codec, "x ; y ;z")).toEqual({ a: "x", c: "z" });
    expect(decode(codec, "x")).toEqual({ a: "x", c: undefined });
    expect(decode(codec, 1)).toBeUndefined();

    const chars = typeFromSeparatedValues(
      "",
      { first: { position: 0, codec: t.string } },
      "Chars",
    );
    expect(decode(chars, "")).toEqual({ first: "" });
    expect(decode(chars, "ab")).toEqual({ first: "a" });
  });

  test("encode leaves the columns no field uses empty", () => {
    const codec = codecTypeFromSeparatedValues(
      ",",
      {
        a: { position: 0, codec: t.string },
        d: { position: 3, codec: NumberFromString },
      },
      "Sparse",
    );
    expect(codec.encode({ a: "x", d: 4 })).toBe("x,,,4");
    expect(decode(codec, "x,,,4")).toEqual({ a: "x", d: 4 });
  });

  test("a column far out is built at once, and written or refused, never dropped", () => {
    const schema = {
      z: { position: 0, codec: t.string },
      a: { position: 2 ** 32 - 2, codec: t.string },
      b: { position: Number.MAX_SAFE_INTEGER, codec: t.string },
    };
    // with no separator, the columns between take no room
    const joined = codecTypeFromSeparatedValues("", schema, "Far");
    expect(joined.encode({ z: "Z", a: "A", b: "B" })).toBe("ZAB");
    expect(joined.schema.b).toBe(Number.MAX_SAFE_INTEGER);

    // with one, the line would be longer than a string can hold
    const separated = codecTypeFromSeparatedValues(",", schema, "Far");
    expect(() => separated.encode({ z: "Z", a: "A", b: "B" })).toThrow(
      RangeError,
    );

    const million = codecTypeFromSeparatedValues(
      ",",
      {
        a: { position: 0, codec: t.string },
        b: { position: 1_000_000, codec: t.string },
      },
      "Million",
    );
    const line = million.encode({ a: "A", b: "B" });
    expect(line).toBe(`A${",".repeat(1_000_000)}B`);
    expect(decode(million, line)).toEqual({ a: "A", b: "B" });
  });

  test("encode writes an undefined or null field as an empty column", () => {
    const codec = codecTypeFromSeparatedValues(
      ",",
      {
        a: { position: 0, codec: t.union([t.string, t.undefined]) },
        b: { position: 1, codec: t.union([t.string, t.null]) },
        c: { position: 2, codec: t.string },
      },
      "Optional",
    );
    expect(codec.encode({ a: undefined, b: null, c: "x" })).toBe(",,x");
  });

  test("encode writes a value with the separator in it as it is", () => {
    const codec = codecTypeFromSeparatedValues(
      "|",
      {
        a: { position: 0, codec: t.string },
        b: { position: 1, codec: t.string },
      },
      "Unescaped",
    );
    const encoded = codec.encode({ a: "x|y", b: "z" });
    expect(encoded).toBe("x|y|z");
    // nothing is escaped: the string decodes to other values
    expect(decode(codec, encoded)).toEqual({ a: "x", b: "y" });
  });
});
