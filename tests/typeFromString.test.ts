import { OutputOf, TypeOf } from "io-ts";
import { BooleanFromString, NumberFromString } from "io-ts-types";
import { describe, expect, expectTypeOf, test } from "vitest";
import { codecTypeFromString, typeFromString } from "../lib";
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
