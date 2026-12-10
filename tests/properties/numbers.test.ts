import * as gs from "@hegeldev/hegel/generators";
import Decimal from "decimal.js";
import { isRight } from "fp-ts/lib/Either.js";
import type { Decoder } from "io-ts";
import { describe, expect, test } from "vitest";
import {
  DecimalFromPercentString,
  decimalFrom,
  floatFrom,
  integerFrom,
} from "../../lib";
import {
  numberTexts,
  parityTexts,
  property,
  reach,
  right,
  scanNumber,
  withThousands,
} from "./support";

// MM-1225 and MM-1228: the number codecs accept exactly the README's grammar,
// checked against a scanner written apart from the library's regexps, and
// decode to the number the text writes.

/** decimal.js with room for every digit the generators write. */
const Exact = Decimal.clone({ precision: 1000 });

/** Integers past Number.MAX_SAFE_INTEGER, plain or grouped, either sign. */
const unsafeIntegerTexts = gs
  .tuples(
    gs.sampledFrom(["", "-"]),
    gs.bigIntegers({ minValue: 2n ** 53n, maxValue: 10n ** 30n }),
    gs.booleans(),
  )
  .map(([sign, n, grouped]) =>
    grouped ? withThousands(`${sign}${String(n)}`) : `${sign}${String(n)}`,
  );

describe("number grammar parity", () => {
  const integerSeen = reach<
    "integer" | "grouped" | "not a number" | "unsafe integer"
  >();

  test(
    "integerFrom decodes what the grammar reads as a safe integer, and nothing else",
    property((tc) => {
      const text = tc.draw(
        gs.oneOf(
          parityTexts,
          unsafeIntegerTexts,
          gs.integers().map((n) => withThousands(String(n))),
        ),
        "text",
      );
      const scanned = scanNumber(text.trim(), {
        fraction: false,
        exponent: false,
      });
      const result = integerFrom().decode(text);

      if (scanned === undefined) {
        integerSeen(tc, "not a number");
        expect(isRight(result)).toBe(false);
        return;
      }

      const n = Number(scanned.plain);
      if (!Number.isSafeInteger(n)) {
        integerSeen(tc, "unsafe integer");
        expect(isRight(result)).toBe(false);
        return;
      }

      integerSeen(tc, scanned.grouped ? "grouped" : "integer");
      expect(Object.is(right(result), n)).toBe(true);
    }),
  );

  test("integerFrom reached every outcome", () => {
    integerSeen.expect("integer", "grouped", "not a number", "unsafe integer");
  });

  const floatSeen = reach<
    "number" | "fraction" | "exponent" | "not a number" | "overflow"
  >();

  test(
    "floatFrom decodes what the grammar reads as a finite number, and nothing else",
    property((tc) => {
      const text = tc.draw(parityTexts, "text");
      const scanned = scanNumber(text.trim(), {
        fraction: true,
        exponent: true,
      });
      const result = floatFrom().decode(text);

      if (scanned === undefined) {
        floatSeen(tc, "not a number");
        expect(isRight(result)).toBe(false);
        return;
      }

      const n = Number(scanned.plain);
      if (!Number.isFinite(n)) {
        floatSeen(tc, "overflow");
        expect(isRight(result)).toBe(false);
        return;
      }

      floatSeen(
        tc,
        /[eE]/.test(scanned.plain)
          ? "exponent"
          : scanned.plain.includes(".")
            ? "fraction"
            : "number",
      );
      expect(Object.is(right(result), n)).toBe(true);
    }),
  );

  test("floatFrom reached every outcome", () => {
    floatSeen.expect("number", "fraction", "exponent", "not a number");
  });

  const decimalSeen = reach<
    "decimal" | "too many places" | "not a number" | "grouped"
  >();

  test(
    "decimalFrom decodes the grammar's decimals with at most `decimals` places, exactly",
    property((tc) => {
      const text = tc.draw(parityTexts, "text");
      const decimals = tc.draw(
        gs.integers({ minValue: 0, maxValue: 6 }),
        "decimals",
      );
      const scanned = scanNumber(text.trim(), {
        fraction: true,
        exponent: false,
      });
      const codec = decimalFrom({ decimals });
      const result = codec.decode(text);

      if (scanned === undefined) {
        decimalSeen(tc, "not a number");
        expect(isRight(result)).toBe(false);
        return;
      }

      if (scanned.places > decimals) {
        decimalSeen(tc, "too many places");
        expect(isRight(result)).toBe(false);
        return;
      }

      decimalSeen(tc, scanned.grouped ? "grouped" : "decimal");
      const decoded = right(result);
      expect(decoded.eq(new Exact(scanned.plain))).toBe(true);
      expect(codec.is(decoded)).toBe(true);
    }),
  );

  test("decimalFrom reached every outcome", () => {
    decimalSeen.expect("decimal", "grouped", "too many places", "not a number");
  });

  const percentSeen = reach<"percentage" | "no single %" | "not a number">();

  test(
    "DecimalFromPercentString decodes a number and one trailing %, divided by 100",
    property((tc) => {
      const text = tc.draw(
        gs.oneOf(
          numberTexts,
          parityTexts.map((n) => `${n}%`),
        ),
        "text",
      );
      const result = DecimalFromPercentString.decode(text);

      const trimmed = text.trim();
      const number = trimmed.slice(0, -1).trimEnd();
      if (!trimmed.endsWith("%") || number.includes("%")) {
        percentSeen(tc, "no single %");
        expect(isRight(result)).toBe(false);
        return;
      }

      const scanned = scanNumber(number, { fraction: true, exponent: false });
      if (scanned === undefined) {
        percentSeen(tc, "not a number");
        expect(isRight(result)).toBe(false);
        return;
      }

      // the exact quotient, rounded once to the nearest double
      const expected = new Exact(scanned.plain).div(100).toNumber();
      if (!Number.isFinite(expected)) {
        expect(isRight(result)).toBe(false);
        return;
      }

      percentSeen(tc, "percentage");
      expect(right(result)).toBe(expected);
    }),
  );

  test("DecimalFromPercentString reached every outcome", () => {
    percentSeen.expect("percentage", "no single %", "not a number");
  });
});

describe("number round trips", () => {
  test(
    "integerFrom decodes every safe integer written plainly or with thousands commas",
    property((tc) => {
      const n = tc.draw(gs.integers(), "n");
      const codec = integerFrom();
      expect(right(codec.decode(String(n)))).toBe(n);
      expect(right(codec.decode(n.toLocaleString("en-US")))).toBe(n);
      expect(codec.is(n)).toBe(true);
    }),
  );

  test(
    "floatFrom decodes every finite double from its shortest text",
    property((tc) => {
      const x = tc.draw(
        gs.floats({ allowNan: false, allowInfinity: false }),
        "x",
      );
      const codec = floatFrom();
      const decoded = right(codec.decode(String(x)));
      // String(-0) is "0"
      expect(decoded === x).toBe(true);
      expect(right(codec.decode(withThousands(String(x))))).toBe(decoded);
      expect(codec.is(decoded)).toBe(true);
    }),
  );

  const decimalSeen = reach<"zero" | "negative" | "long" | "short">();

  test(
    "decimalFrom encodes every digit it decodes, in plain notation, and decodes it again",
    property((tc) => {
      const decimals = tc.draw(
        gs.integers({ minValue: 0, maxValue: 10 }),
        "decimals",
      );
      const sign = tc.draw(gs.sampledFrom(["", "-"]), "sign");
      const integer = tc.draw(
        gs.oneOf(
          gs.text({ alphabet: "0123456789", minSize: 1, maxSize: 10 }),
          gs.text({ alphabet: "0123456789", minSize: 20, maxSize: 40 }),
          gs.text({ alphabet: "0", minSize: 1, maxSize: 3 }),
        ),
        "integer digits",
      );
      const fraction = tc.draw(
        gs.oneOf(
          gs.text({ alphabet: "0123456789", maxSize: decimals }),
          gs.text({ alphabet: "0", maxSize: decimals }),
        ),
        "fraction digits",
      );
      const text =
        fraction === "" ? `${sign}${integer}` : `${sign}${integer}.${fraction}`;
      const codec = decimalFrom({ decimals });

      const decoded = right(codec.decode(text));
      const encoded = codec.encode(decoded);

      // the digits written, without leading or trailing zeros
      const exact = new Exact(text);
      decimalSeen(
        tc,
        exact.isZero()
          ? "zero"
          : exact.isNegative()
            ? "negative"
            : integer.length + fraction.length > 20
              ? "long"
              : "short",
      );
      expect(encoded).toBe(exact.toFixed());
      expect(encoded).not.toMatch(/e/i);
      expect(right(codec.decode(encoded)).eq(decoded)).toBe(true);
      expect(codec.encode(right(codec.decode(withThousands(text))))).toBe(
        encoded,
      );
    }),
  );

  test("decimalFrom round trips reached zero, negative and long decimals", () => {
    decimalSeen.expect("zero", "negative", "long", "short");
  });
});

describe("regexp option", () => {
  const flags = gs
    .tuples(gs.booleans(), gs.booleans(), gs.booleans())
    .map(([g, y, i]) => `${g ? "g" : ""}${y ? "y" : ""}${i ? "i" : ""}`);

  test(
    "a number codec reads the first group the same way every time, with any flags",
    property((tc) => {
      const number = tc.draw(numberTexts, "number");
      // a ; would end the group early
      tc.assume(!number.includes(";"));
      const regexp = new RegExp(
        String.raw`^n=([^;]*);`,
        tc.draw(flags, "flags"),
      );
      const input = `n=${number};`;

      const pairs: [Decoder<unknown, unknown>, Decoder<unknown, unknown>][] = [
        [integerFrom({ regexp }), integerFrom()],
        [floatFrom({ regexp }), floatFrom()],
        [decimalFrom({ decimals: 4, regexp }), decimalFrom({ decimals: 4 })],
      ];
      for (const [codec, plain] of pairs) {
        const first = codec.decode(input);
        const second = codec.decode(input);
        // what the group holds, read as the whole field
        const alone = plain.decode(number);
        expect(isRight(first)).toBe(isRight(alone));
        expect(isRight(second)).toBe(isRight(alone));
        if (isRight(first) && isRight(second) && isRight(alone)) {
          expect(String(first.right)).toBe(String(alone.right));
          expect(String(second.right)).toBe(String(alone.right));
        }
      }
    }),
  );
});
