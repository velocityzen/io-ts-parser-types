import * as t from "io-ts";
import { BooleanFromString, NumberFromString } from "io-ts-types";
import { describe, expect, test } from "vitest";
import {
  codecTypeFromString,
  decodeOrUndefined as decode,
  integerFrom,
  typeFromString,
} from "../lib";

describe("typeFromString", () => {
  test("decode", () => {
    const codec = typeFromString(
      {
        prop1: {
          position: [1, 2],
          codec: NumberFromString,
        },
        prop2: {
          position: [5, 9],
          codec: BooleanFromString,
        },
      },
      "TestCodec",
    );

    expect(decode(codec, "12345true78")).toEqual({
      prop1: 2,
      prop2: true,
    });
  });

  test("encode", () => {
    const codec = typeFromString(
      {
        prop1: {
          position: [1, 2],
          codec: NumberFromString,
        },
        prop2: {
          position: [5, 9],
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

describe("codecTypeFromString", () => {
  test("decode", () => {
    const codec = codecTypeFromString(
      {
        prop1: {
          position: [1, 2],
          codec: NumberFromString,
        },
        prop2: {
          position: [5, 9],
          codec: BooleanFromString,
        },
      },
      "TestCodec",
    );

    expect(decode(codec, "12345true78")).toEqual({
      prop1: 2,
      prop2: true,
    });
  });

  test("encode", () => {
    const codec = codecTypeFromString(
      {
        prop1: {
          position: [1, 2],
          codec: NumberFromString,
        },
        prop2: {
          position: [5, 9],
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
    ).toEqual(" 2   true");
  });
});

describe("fixed-width schema", () => {
  const schema = {
    prop1: { position: [1, 2], codec: NumberFromString },
    prop2: { position: [5, 9], codec: BooleanFromString },
  };

  test("props are the field codecs", () => {
    for (const codec of [
      typeFromString(schema, "T"),
      codecTypeFromString(schema, "C"),
    ]) {
      expect(codec.props.prop1).toBe(NumberFromString);
      expect(codec.props.prop2).toBe(BooleanFromString);
    }
  });

  test("schema holds the positions, frozen and read-only", () => {
    const codec = typeFromString(schema, "T");
    expect(codec.schema).toEqual({ prop1: [1, 2], prop2: [5, 9] });
    expect(Object.isFrozen(codec.schema)).toBe(true);
    expect(Object.isFrozen(codec.schema.prop1)).toBe(true);
    // the codec keeps its own copy of each position
    const position = [0, 1];
    const copy = typeFromString({ a: { position, codec: t.string } }, "X");
    position[1] = 3;
    expect(copy.schema.a).toEqual([0, 1]);
    expect(decode(copy, "abc")).toEqual({ a: "a" });
  });

  test("a position that isn't [start, end] is refused when the codec is built", () => {
    for (const position of [
      [2],
      [1, 2, 3],
      [-1, 2],
      [3, 1],
      [1.5, 2],
      [0, Number.POSITIVE_INFINITY],
      [Number.NaN, 1],
    ]) {
      for (const build of [typeFromString, codecTypeFromString]) {
        expect(
          () => build({ a: { position, codec: t.string } }, "X"),
          JSON.stringify(position),
        ).toThrow(TypeError);
      }
    }

    expect(() =>
      typeFromString({ a: { position: [2], codec: t.string } }, "X"),
    ).toThrow(
      'typeFromString: field "a" has position [2], expected [start, end] with 0 <= start <= end',
    );
    // an empty field is allowed
    expect(
      decode(
        typeFromString({ a: { position: [2, 2], codec: t.string } }, "X"),
        "abc",
      ),
    ).toEqual({ a: "" });
  });

  test("a position of another type is refused with the field's name", () => {
    // what JavaScript callers can pass, past the types
    const cases: [unknown, string][] = [
      [5, "5"],
      [null, "null"],
      [undefined, "undefined"],
      [{}, "an object"],
      ["01", '"01"'],
      [[1n, 2], "[1n,2]"],
      [[Number.NaN, 1], "[NaN,1]"],
    ];
    for (const [position, shown] of cases) {
      for (const build of [typeFromString, codecTypeFromString]) {
        expect(() =>
          build({ a: { position, codec: t.string } } as never, "X"),
        ).toThrow(
          new TypeError(
            `${build.name}: field "a" has position ${shown}, expected [start, end] with 0 <= start <= end`,
          ),
        );
      }
    }
  });

  test("a field named __proto__ is refused, since assigning it sets the prototype", () => {
    // an object literal's computed key makes an own property, as JSON.parse does
    const schema = {
      ["__proto__"]: { position: [0, 1], codec: t.string },
      length: { position: [1, 2], codec: t.string },
    };
    for (const build of [typeFromString, codecTypeFromString]) {
      expect(() => build(schema, "X")).toThrow(
        new TypeError(
          `${build.name}: field "__proto__" can't be read or written, since assigning it sets an object's prototype`,
        ),
      );
    }
  });

  test("decode fails on anything but a string", () => {
    expect(decode(typeFromString(schema, "T"), 12345)).toBeUndefined();
    expect(decode(codecTypeFromString(schema, "C"), null)).toBeUndefined();
  });

  test("a short string gives the fields past its end as empty strings", () => {
    const codec = typeFromString(
      {
        a: { position: [0, 2], codec: t.string },
        b: { position: [4, 6], codec: t.string },
      },
      "T",
    );
    expect(decode(codec, "abc")).toEqual({ a: "ab", b: "" });
  });

  test("encode right-aligns numbers and left-aligns everything else", () => {
    const codec = codecTypeFromString(
      {
        id: { position: [0, 4], codec: integerFrom() },
        name: { position: [4, 10], codec: t.string },
        flag: { position: [12, 13], codec: t.boolean },
      },
      "Row",
    );
    expect(codec.encode({ id: 42, name: "abc", flag: true })).toBe(
      "  42abc   " + "  " + "t",
    );
    expect(decode(codec, "  42abc     t")).toBeUndefined();
  });

  test("encode writes an undefined or null field as spaces", () => {
    const codec = codecTypeFromString(
      {
        a: { position: [0, 2], codec: t.union([t.string, t.undefined]) },
        b: { position: [2, 4], codec: t.union([t.string, t.null]) },
        c: { position: [4, 5], codec: t.string },
      },
      "Optional",
    );
    expect(codec.encode({ a: undefined, b: null, c: "x" })).toBe("    x");
  });

  test("encode cuts a value longer than its slot", () => {
    const codec = codecTypeFromString(
      {
        a: { position: [0, 1], codec: NumberFromString },
        b: { position: [1, 4], codec: t.string },
      },
      "Narrow",
    );
    const encoded = codec.encode({ a: 12, b: "abcdef" });
    expect(encoded).toBe("1abc");
    // the cut is silent: the string decodes to other values
    expect(decode(codec, encoded)).toEqual({ a: 1, b: "abc" });
  });
});
