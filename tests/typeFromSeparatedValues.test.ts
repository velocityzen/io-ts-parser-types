import * as t from "io-ts";
import { OutputOf, TypeOf } from "io-ts";
import { BooleanFromString, NumberFromString } from "io-ts-types";
import { describe, expect, expectTypeOf, test } from "vitest";
import { codecTypeFromSeparatedValues, typeFromSeparatedValues } from "../lib";
import { decode } from "../lib/helpers";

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

    expectTypeOf<TypeOf<typeof codec>>().toEqualTypeOf<{
      prop1: number;
      prop2: boolean;
    }>();
    expectTypeOf<OutputOf<typeof codec>>().toEqualTypeOf<{
      prop1: string;
      prop2: string;
    }>();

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

    expectTypeOf<TypeOf<typeof codec>>().toEqualTypeOf<{
      prop1: number;
      prop2: boolean;
    }>();
    expectTypeOf<OutputOf<typeof codec>>().toEqualTypeOf<string>();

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

  test("props are the field codecs, as typed", () => {
    for (const codec of [
      typeFromSeparatedValues("|", schema, "T"),
      codecTypeFromSeparatedValues("|", schema, "C"),
    ]) {
      expectTypeOf(codec.props.prop1).toEqualTypeOf<typeof NumberFromString>();
      expect(codec.props.prop1).toBe(NumberFromString);
      expect(codec.props.prop2).toBe(BooleanFromString);
    }
  });

  test("schema holds the columns, frozen and read-only", () => {
    const codec = typeFromSeparatedValues("|", schema, "T");
    expect(codec.schema).toEqual({ prop1: 1, prop2: 0 });
    expect(Object.isFrozen(codec.schema)).toBe(true);
    expectTypeOf(codec.schema).toEqualTypeOf<{
      readonly prop1: number;
      readonly prop2: number;
    }>();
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
});
