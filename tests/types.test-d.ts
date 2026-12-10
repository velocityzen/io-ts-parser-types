// Type tests: Vitest type-checks this file (typecheck in vitest.config.ts),
// so a wrong type fails `npm test`. toHaveProperty("_A" | "_O" | "_I") reads
// io-ts's phantom properties: a codec's decoded, encoded and input types.
import * as t from "io-ts";
import { BooleanFromString, NumberFromString } from "io-ts-types";
import { describe, expectTypeOf, test } from "vitest";
import {
  codecTypeFromSeparatedValues,
  codecTypeFromString,
  Decimal,
  DecimalFromPercentString,
  booleanFrom,
  decimalFrom,
  decodeEncodeOrUndefined,
  decodeOrUndefined,
  floatFrom,
  integerFrom,
  matchPartial,
  nullFrom,
  TrimmedString,
  typeFromRegexp,
  typeFromSeparatedValues,
  typeFromString,
  ZeroFromNull,
} from "../lib";

describe("scalar codecs", () => {
  test("number codecs", () => {
    expectTypeOf(integerFrom()).toEqualTypeOf<t.Type<number, number>>();
    expectTypeOf(floatFrom({ regexp: /(\d+)/ })).toEqualTypeOf<
      t.Type<number, number>
    >();
    expectTypeOf(decimalFrom({ decimals: 2 })).toEqualTypeOf<
      t.Type<Decimal, string>
    >();
    expectTypeOf(DecimalFromPercentString).toEqualTypeOf<
      t.Type<number, number>
    >();
    expectTypeOf(ZeroFromNull).toEqualTypeOf<t.Type<number, number>>();
  });

  test("boolean, null and string codecs", () => {
    expectTypeOf(booleanFrom({ true: "y" })).toEqualTypeOf<
      t.Type<boolean, boolean>
    >();
    expectTypeOf(nullFrom({ match: ["-"] })).toEqualTypeOf<
      t.Type<null, null>
    >();
    expectTypeOf(TrimmedString).toHaveProperty("_A").toEqualTypeOf<string>();
    expectTypeOf(TrimmedString).toHaveProperty("_O").toEqualTypeOf<string>();
  });

  test("decodeOrUndefined and decodeEncodeOrUndefined", () => {
    expectTypeOf(decodeOrUndefined(NumberFromString, "1")).toEqualTypeOf<
      number | undefined
    >();
    expectTypeOf(decodeEncodeOrUndefined(NumberFromString, "1")).toEqualTypeOf<
      string | undefined
    >();
  });

  test("typeFromRegexp is the inner codec's types", () => {
    const codec = typeFromRegexp(
      /(?<prop>\d+)/,
      t.type({ prop: NumberFromString }),
    );
    expectTypeOf(codec).toHaveProperty("_A").toEqualTypeOf<{ prop: number }>();
    expectTypeOf(codec).toHaveProperty("_O").toEqualTypeOf<{
      prop: string;
    }>();
    expectTypeOf(codec).toHaveProperty("_I").toEqualTypeOf<unknown>();
  });
});

describe("positional codecs", () => {
  const fixed = {
    prop1: { position: [1, 2], codec: NumberFromString },
    prop2: { position: [5, 9], codec: BooleanFromString },
  };
  const separated = {
    prop1: { position: 1, codec: NumberFromString },
    prop2: { position: 0, codec: BooleanFromString },
  };

  interface Fields {
    prop1: number;
    prop2: boolean;
  }
  interface Encoded {
    prop1: string;
    prop2: string;
  }

  test("decode-only codecs encode to the fields' outputs", () => {
    for (const codec of [
      typeFromString(fixed, "T"),
      typeFromSeparatedValues("|", separated, "T"),
    ]) {
      expectTypeOf(codec).toHaveProperty("_A").toEqualTypeOf<Fields>();
      expectTypeOf(codec).toHaveProperty("_O").toEqualTypeOf<Encoded>();
    }
  });

  test("round-trip codecs encode to a string", () => {
    for (const codec of [
      codecTypeFromString(fixed, "C"),
      codecTypeFromSeparatedValues("|", separated, "C"),
    ]) {
      expectTypeOf(codec).toHaveProperty("_A").toEqualTypeOf<Fields>();
      expectTypeOf(codec).toHaveProperty("_O").toEqualTypeOf<string>();
    }
  });

  test("props are the field codecs", () => {
    for (const codec of [
      typeFromString(fixed, "T"),
      codecTypeFromString(fixed, "C"),
      typeFromSeparatedValues("|", separated, "T"),
      codecTypeFromSeparatedValues("|", separated, "C"),
    ]) {
      expectTypeOf(codec.props).toEqualTypeOf<{
        prop1: typeof NumberFromString;
        prop2: typeof BooleanFromString;
      }>();
    }
  });

  test("schema is the positions, read-only", () => {
    for (const codec of [
      typeFromString(fixed, "T"),
      codecTypeFromString(fixed, "C"),
    ]) {
      expectTypeOf(codec.schema).toEqualTypeOf<{
        readonly prop1: readonly number[];
        readonly prop2: readonly number[];
      }>();
    }
    for (const codec of [
      typeFromSeparatedValues("|", separated, "T"),
      codecTypeFromSeparatedValues("|", separated, "C"),
    ]) {
      expectTypeOf(codec.schema).toEqualTypeOf<{
        readonly prop1: number;
        readonly prop2: number;
      }>();
    }
  });
});

describe("matchPartial", () => {
  const match = codecTypeFromString(
    { case: { position: [0, 1], codec: NumberFromString } },
    "Match",
  );
  const case1 = codecTypeFromString(
    { value: { position: [4, 5], codec: NumberFromString } },
    "Case1",
  );
  const case2 = codecTypeFromString(
    { value: { position: [5, 9], codec: BooleanFromString } },
    "Case2",
  );
  const codec = matchPartial(match, [
    [t.type({ case: t.literal(1) }), case1],
    [t.type({ case: t.literal(2) }), case2],
  ]);

  test("the match's type with one of the cases'", () => {
    expectTypeOf(codec)
      .toHaveProperty("_A")
      .toEqualTypeOf<
        t.TypeOf<typeof match> &
          (t.TypeOf<typeof case1> | t.TypeOf<typeof case2>)
      >();
    expectTypeOf(codec).toHaveProperty("_O").toEqualTypeOf<string>();
    expectTypeOf(codec).toHaveProperty("_I").toEqualTypeOf<unknown>();
  });

  test("more than 15 cases keep their types", () => {
    // a case selected by n, whose codec reads value: the same literal
    const n = <N extends number>(
      value: N,
    ): [t.TypeC<{ n: t.LiteralC<N> }>, t.TypeC<{ value: t.LiteralC<N> }>] => [
      t.type({ n: t.literal(value) }),
      t.type({ value: t.literal(value) }),
    ];
    const many = matchPartial(t.type({ n: t.number }), [
      n(1),
      n(2),
      n(3),
      n(4),
      n(5),
      n(6),
      n(7),
      n(8),
      n(9),
      n(10),
      n(11),
      n(12),
      n(13),
      n(14),
      n(15),
      n(16),
    ]);

    type Many = t.TypeOf<typeof many>;
    expectTypeOf<{ n: number; value: 16 }>().toExtend<Many>();
    expectTypeOf<{ n: number; value: 17 }>().not.toExtend<Many>();
    expectTypeOf(many).toHaveProperty("_A").toEqualTypeOf<Many>();
  });
});
