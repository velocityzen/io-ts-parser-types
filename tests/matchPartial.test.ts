import * as t from "io-ts";
import { type, literal } from "io-ts";
import { PathReporter } from "io-ts/lib/PathReporter.js";
import { describe, test, expect } from "vitest";
import { NumberFromString, BooleanFromString } from "io-ts-types";

import {
  matchPartial,
  codecTypeFromString,
  decodeOrUndefined as decode,
} from "../lib";

const match = codecTypeFromString(
  {
    case: {
      position: [0, 1],
      codec: NumberFromString,
    },
  },
  "Match",
);

const case1 = type({
  case: literal(1),
});

const case1Codec = codecTypeFromString(
  {
    value: {
      position: [4, 5],
      codec: NumberFromString,
    },
  },
  "Case1",
);

const case2 = type({
  case: literal(2),
});

const case2Codec = codecTypeFromString(
  {
    value: {
      position: [5, 9],
      codec: BooleanFromString,
    },
  },
  "Case2",
);

const codec = matchPartial(match, [
  [case1, case1Codec],
  [case2, case2Codec],
]);

describe("matchPartial", () => {
  test("decode", () => {
    expect(decode(codec, "12345true78")).toEqual({
      case: 1,
      value: 5,
    });
    expect(decode(codec, "22345true78")).toEqual({
      case: 2,
      value: true,
    });
  });

  test("decode fails when no case matches", () => {
    expect(PathReporter.report(codec.decode("32345true78"))).toEqual([
      "does not match any case",
    ]);
  });

  test("decode reports a failing case under its index", () => {
    const result = codec.decode("1234x");
    expect(result._tag).toBe("Left");
    if (result._tag === "Left") {
      expect(result.left[0].context.map(({ key }) => key)).toEqual([
        "",
        "0",
        "value",
      ]);
    }
  });

  test("is checks the selected case's codec", () => {
    expect(codec.is({ case: 1, value: 5 })).toBe(true);
    expect(codec.is({ case: 2, value: true })).toBe(true);
    // decode never returns these
    expect(codec.is({ case: 1 })).toBe(false);
    expect(codec.is({ case: 1, value: true })).toBe(false);
    expect(codec.is({ case: 3, value: 5 })).toBe(false);
    expect(codec.is("12345")).toBe(false);

    const decoded = decode(codec, "12345true78");
    expect(codec.is(decoded)).toBe(true);
  });

  test("encode", () => {
    expect(
      codec.encode({
        case: 2,
        value: true,
      }),
    ).toEqual("2    true");
  });

  test("encode keeps each field in place after a character outside the BMP", () => {
    // "𐀀" is one code point but two UTF-16 units, as positions count
    const astral = matchPartial(
      codecTypeFromString(
        { kind: { position: [0, 2], codec: t.string } },
        "Kind",
      ),
      [
        [
          t.type({ kind: t.literal("𐀀") }),
          codecTypeFromString(
            { rest: { position: [2, 4], codec: t.string } },
            "Rest",
          ),
        ],
      ],
    );
    expect(decode(astral, "𐀀ab")).toEqual({ kind: "𐀀", rest: "ab" });
    expect(astral.encode({ kind: "𐀀", rest: "ab" })).toBe("𐀀ab");
  });

  test("encode writes only the match when no case matches", () => {
    expect(codec.encode({ case: 3 } as never)).toEqual("3");
  });

  test("decodes with more than 15 cases", () => {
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

    expect(decode(many, { n: 16, value: 16 })).toEqual({
      n: 16,
      value: 16,
    });
    expect(decode(many, { n: 16, value: 15 })).toBeUndefined();
  });
});
