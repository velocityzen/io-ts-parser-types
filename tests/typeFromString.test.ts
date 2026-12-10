import * as t from "io-ts";
import { OutputOf, TypeOf } from "io-ts";
import { BooleanFromString, NumberFromString } from "io-ts-types";
import { describe, expect, expectTypeOf, test } from "vitest";
import { codecTypeFromString, integerFrom, typeFromString } from "../lib";
import { decode } from "../lib/helpers";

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

  test("types", () => {
    const prop1 = {
      position: [1, 2],
      codec: NumberFromString,
    };

    const prop2 = {
      position: [5, 9],
      codec: BooleanFromString,
    };

    const _codec = typeFromString(
      {
        prop1,
        prop2,
      },
      "TestCodec",
    );

    expectTypeOf<TypeOf<typeof _codec>>().toEqualTypeOf<{
      prop1: number;
      prop2: boolean;
    }>();
    expectTypeOf<OutputOf<typeof _codec>>().toEqualTypeOf<{
      prop1: string;
      prop2: string;
    }>();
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

    expectTypeOf<TypeOf<typeof codec>>().toEqualTypeOf<{
      prop1: number;
      prop2: boolean;
    }>();
    expectTypeOf<OutputOf<typeof codec>>().toEqualTypeOf<string>();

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

  test("props are the field codecs, as typed", () => {
    for (const codec of [
      typeFromString(schema, "T"),
      codecTypeFromString(schema, "C"),
    ]) {
      expectTypeOf(codec.props.prop1).toEqualTypeOf<typeof NumberFromString>();
      expect(codec.props.prop1).toBe(NumberFromString);
      expect(codec.props.prop2).toBe(BooleanFromString);
    }
  });

  test("schema holds the positions, frozen and read-only", () => {
    const codec = typeFromString(schema, "T");
    expect(codec.schema).toEqual({ prop1: [1, 2], prop2: [5, 9] });
    expect(Object.isFrozen(codec.schema)).toBe(true);
    expectTypeOf(codec.schema).toEqualTypeOf<{
      readonly prop1: readonly number[];
      readonly prop2: readonly number[];
    }>();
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
});
