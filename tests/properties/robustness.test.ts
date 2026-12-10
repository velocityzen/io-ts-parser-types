import * as gs from "@hegeldev/hegel/generators";
import { isRight } from "fp-ts/lib/Either.js";
import * as t from "io-ts";
import { describe, expect, test } from "vitest";
import {
  booleanFrom,
  codecTypeFromSeparatedValues,
  codecTypeFromString,
  Decimal,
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
import { numberTexts, property, reach, validNumberTexts } from "./support";

// Every codec, on any input: decode returns an Either and never throws, what
// it decodes passes its own `is` (the bug class of MM-1223 and MM-1242), and
// a failure's root context holds the input. The scalar codecs' failures carry
// the input itself as their value (MM-1225).

const fixed = {
  id: { position: [0, 4], codec: integerFrom() },
  name: { position: [4, 10], codec: TrimmedString },
  price: { position: [10, 18], codec: decimalFrom({ decimals: 2 }) },
};
const separated = {
  name: { position: 0, codec: TrimmedString },
  ratio: { position: 2, codec: floatFrom() },
};
const kind = codecTypeFromString(
  { kind: { position: [0, 1], codec: t.string } },
  "Kind",
);

/** A codec, and inputs near what it decodes, so that some of them do. */
type Case = [
  name: string,
  codec: t.Mixed,
  near: gs.PrintableGenerator<unknown>,
];

const word = gs.text({ alphabet: "abcXYZ019_", maxSize: 6 });
const floatText = gs
  .floats({ allowNan: false, allowInfinity: false })
  .map((x) => String(x));

const scalars: Case[] = [
  ["integerFrom", integerFrom(), validNumberTexts],
  [
    "integerFrom with a regexp",
    integerFrom({ regexp: /n=(\S*)/g }),
    validNumberTexts.map((n) => `n=${n}`),
  ],
  ["floatFrom", floatFrom(), validNumberTexts],
  ["decimalFrom", decimalFrom({ decimals: 2 }), validNumberTexts],
  [
    "DecimalFromPercentString",
    DecimalFromPercentString,
    validNumberTexts.map((n) => `${n}%`),
  ],
  ["ZeroFromNull", ZeroFromNull, gs.none()],
  [
    "booleanFrom",
    booleanFrom({ true: "Y", false: "N", caseSensitive: false }),
    gs.sampledFrom(["Y", "n", " y ", "N", "x"]),
  ],
  [
    "booleanFrom with one value",
    booleanFrom({ true: 1, strict: true }),
    gs.sampledFrom<unknown>([1, 2, "1"]),
  ],
  [
    "nullFrom",
    nullFrom({ match: ["", "N/A", 0] }),
    gs.sampledFrom<unknown>(["", " N/A ", 0, "n/a"]),
  ],
  ["TrimmedString", TrimmedString, gs.text()],
];

/** A line of the `fixed` layout: id, name, price. */
const fixedLines = gs
  .tuples(
    gs.integers({ minValue: -999, maxValue: 9999 }),
    word,
    gs.integers({ minValue: 0, maxValue: 99999 }),
    gs.integers({ minValue: 0, maxValue: 99 }),
  )
  .map(
    ([id, name, units, cents]) =>
      `${String(id).padStart(4)}${name.padEnd(6)}${`${String(units)}.${String(cents)}`.padStart(8)}`,
  );

const records: Case[] = [
  [
    "typeFromRegexp",
    typeFromRegexp(
      /(?<a>-?\d+)-(?<b>\w*)/y,
      t.type({ a: integerFrom(), b: t.string }),
    ),
    gs.tuples(gs.integers(), word).map(([n, w]) => `${String(n)}-${w}`),
  ],
  ["typeFromString", typeFromString(fixed, "Fixed"), fixedLines],
  ["codecTypeFromString", codecTypeFromString(fixed, "Fixed"), fixedLines],
  [
    "typeFromSeparatedValues",
    typeFromSeparatedValues(/\s*,\s*/, separated, "Csv"),
    gs.tuples(word, floatText).map(([name, ratio]) => `${name} ,x, ${ratio}`),
  ],
  [
    "codecTypeFromSeparatedValues",
    codecTypeFromSeparatedValues("|", separated, "Psv"),
    gs.tuples(word, floatText).map(([name, ratio]) => `${name}|x|${ratio}`),
  ],
  [
    "matchPartial",
    matchPartial(kind, [
      [
        t.type({ kind: t.literal("A") }),
        codecTypeFromString(
          { amount: { position: [1, 6], codec: integerFrom() } },
          "Amount",
        ),
      ],
      [
        t.type({ kind: t.literal("N") }),
        codecTypeFromString(
          { note: { position: [1, 9], codec: TrimmedString } },
          "Note",
        ),
      ],
    ]),
    gs.oneOf(
      gs
        .integers({ minValue: -9999, maxValue: 99999 })
        .map((n) => `A${String(n).padStart(5)}`),
      word.map((w) => `N${w}`),
    ),
  ],
];

/** Fixed-width lines and separated values that the record codecs might read. */
const lines = gs.oneOf(
  gs
    .tuples(
      gs.sampledFrom(["", "A", "N", "X", " "]),
      gs.text({ alphabet: "0123456789 -,.abcY|", maxSize: 20 }),
    )
    .map(([first, rest]) => first + rest),
  gs
    .arrays(numberTexts, { minSize: 0, maxSize: 4 })
    .map((cells) => cells.join("|")),
  gs
    .arrays(numberTexts, { minSize: 0, maxSize: 4 })
    .map((cells) => cells.join(" , ")),
);

/** Anything a decoder might be handed. */
const inputs: gs.PrintableGenerator<unknown> = gs.oneOf<unknown>(
  numberTexts,
  lines,
  gs.text(),
  gs.integers(),
  gs.floats(),
  gs.booleans(),
  gs.none(),
  gs.just(undefined),
  gs.sampledFrom<unknown>([
    "Y",
    "n",
    "N/A",
    "58%",
    "n=12",
    "12-ab",
    new Decimal("1.5"),
    new Date(0),
    [],
    ["1"],
    {},
    { a: "1", b: "x" },
    Symbol("s"),
    () => 1,
  ]),
);

describe("robustness", () => {
  for (const [name, codec, near] of [...scalars, ...records]) {
    const seen = reach<"decoded" | "failed">();
    const scalar = scalars.some(([, c]) => c === codec);

    test(
      `${name}: decode never throws, what it decodes passes is, and failures hold the input`,
      property((tc) => {
        const input = tc.draw(gs.oneOf(near, inputs), "input");
        const result = codec.decode(input);

        if (isRight(result)) {
          seen(tc, "decoded");
          expect(codec.is(result.right)).toBe(true);
          return;
        }

        seen(tc, "failed");
        expect(result.left.length).toBeGreaterThan(0);
        for (const error of result.left) {
          expect(error.context[0].actual).toBe(input);
        }
        if (scalar) {
          expect(result.left.map((e) => e.value)).toEqual(
            result.left.map(() => input),
          );
        }
      }),
    );

    test(`${name}: inputs both decoded and failed`, () => {
      seen.expect("decoded", "failed");
    });
  }
});
