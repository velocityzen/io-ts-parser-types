import type { TestCase } from "@hegeldev/hegel";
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
  regexpFlags,
  right,
  scanNumber,
  spaces,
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
    gs.sampledFrom(["", "-", "+"]),
    gs.oneOf(
      gs.bigIntegers({ minValue: 2n ** 53n, maxValue: 2n ** 53n + 8n }),
      gs.bigIntegers({ minValue: 2n ** 53n, maxValue: 10n ** 400n }),
    ),
    gs.booleans(),
  )
  .map(([sign, n, grouped]) =>
    grouped ? withThousands(`${sign}${String(n)}`) : `${sign}${String(n)}`,
  );

/** The largest safe integers and their neighbours, written as text. */
const edgeIntegerTexts = gs
  .tuples(
    gs.integers({ minValue: -3, maxValue: 3 }),
    gs.booleans(),
    gs.booleans(),
  )
  .map(([d, negative, grouped]) => {
    const text = `${negative ? "-" : ""}${String(2n ** 53n - 1n + BigInt(d))}`;
    return grouped ? withThousands(text) : text;
  });

/**
 * `decimals`: small, as most schemas set it, any count up to past the
 * longest fraction drawn, and the largest allowed.
 */
const decimalCounts = gs.oneOf(
  gs.integers({ minValue: 0, maxValue: 6 }),
  gs.integers({ minValue: 0, maxValue: 500 }),
  gs.just(Number.MAX_SAFE_INTEGER),
);

/**
 * decimal.js settings that change how a Decimal rounds and prints, which
 * decimalFrom must not let change what it decodes or encodes. minE and maxE,
 * which bound the exponent itself, have their own property.
 */
/** Decimals as decimalFrom reads them, written plainly: no exponent. */
const plainDecimals = gs
  .tuples(
    gs.sampledFrom(["", "-", "+"]),
    gs.text({ alphabet: "0123456789", minSize: 1, maxSize: 14 }),
    gs.oneOf(
      gs.just(""),
      gs.text({ alphabet: "0123456789", maxSize: 14 }).map((f) => `.${f}`),
    ),
  )
  .map((parts) => parts.join(""));

/** Decimals with their integer part grouped in threes by commas. */
const groupedDecimals = gs
  .tuples(
    gs.integers({ minValue: 1000 }).map((n) => withThousands(String(n))),
    gs.text({ alphabet: "0123456789", maxSize: 8 }),
  )
  .map(([integer, fraction]) =>
    fraction === "" ? integer : `${integer}.${fraction}`,
  );

/** What the decimal codecs read: any text, and many decimals. */
const decimalTexts = gs.oneOf(parityTexts, plainDecimals, groupedDecimals);

function drawDecimalConfig(tc: TestCase): Decimal.Config {
  return tc.draw(
    gs.oneOf<Decimal.Config>(
      gs.just({}),
      gs
        .tuples(
          gs.integers({ minValue: 1, maxValue: 1e9 }),
          gs.integers({ minValue: 0, maxValue: 8 }),
          gs.integers({ minValue: -9e15, maxValue: 0 }),
          gs.integers({ minValue: 0, maxValue: 9e15 }),
        )
        .map(([precision, rounding, toExpNeg, toExpPos]) => ({
          precision,
          rounding: rounding as Decimal.Rounding,
          toExpNeg,
          toExpPos,
        })),
    ),
    "decimal.js config",
  );
}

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
          edgeIntegerTexts,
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

      // an integer is safe when the text and its double agree exactly
      const n = Number(scanned.plain);
      if (!Number.isSafeInteger(n) || !new Exact(scanned.plain).eq(n)) {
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
      const text = tc.draw(
        gs.oneOf(
          parityTexts,
          plainDecimals,
          gs.floats({ allowNan: false }).map(String),
        ),
        "text",
      );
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
    floatSeen.expect(
      "number",
      "fraction",
      "exponent",
      "not a number",
      "overflow",
    );
  });

  const decimalSeen = reach<
    "decimal" | "too many places" | "not a number" | "grouped"
  >();

  test(
    "decimalFrom decodes the grammar's decimals with at most `decimals` places, exactly",
    property((tc) => {
      const text = tc.draw(decimalTexts, "text");
      const decimals = tc.draw(decimalCounts, "decimals");
      const scanned = scanNumber(text.trim(), {
        fraction: true,
        exponent: false,
      });
      const codec = decimalFrom({ decimals, ...drawDecimalConfig(tc) });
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
          gs
            .tuples(
              gs.oneOf(decimalTexts, numberTexts),
              spaces,
              gs.sampledFrom(["%", "%", "%", "%%", "％", "‰", "% %"]),
              spaces,
            )
            .map((parts) => parts.join("")),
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
      expect(Object.is(right(result), expected)).toBe(true);
    }),
  );

  test("DecimalFromPercentString reached every outcome", () => {
    percentSeen.expect("percentage", "no single %", "not a number");
  });
});

describe("number round trips", () => {
  const integerSeen = reach<
    "plain" | "locale" | "grouped" | "signed" | "zeros"
  >();

  test(
    "integerFrom decodes every safe integer in every way it is written",
    property((tc) => {
      const n = tc.draw(
        gs.oneOf(
          gs.integers(),
          gs.sampledFrom([
            0,
            -0,
            1,
            -1,
            Number.MAX_SAFE_INTEGER,
            Number.MIN_SAFE_INTEGER,
          ]),
        ),
        "n",
      );
      const form = tc.draw(
        gs.sampledFrom([
          "plain",
          "locale",
          "grouped",
          "signed",
          "zeros",
        ] as const),
        "written",
      );
      const plain = String(n);
      const zeros = tc.draw(
        gs.integers({ minValue: 1, maxValue: 30 }),
        "zeros",
      );
      const text = {
        plain,
        locale: n.toLocaleString("en-US"),
        grouped: withThousands(plain),
        signed: n < 0 ? plain : `+${plain}`,
        zeros:
          n < 0
            ? `-${"0".repeat(zeros)}${plain.slice(1)}`
            : `${"0".repeat(zeros)}${plain}`,
      }[form];
      integerSeen(tc, form);

      const codec = integerFrom();
      const padded = `${tc.draw(spaces, "before")}${text}${tc.draw(spaces, "after")}`;
      // what the text writes: String(-0) is "0", (-0).toLocaleString() "-0"
      expect(
        Object.is(
          right(codec.decode(padded)),
          Number(text.replaceAll(",", "")),
        ),
      ).toBe(true);
      expect(codec.is(n)).toBe(true);
    }),
  );

  test("integer round trips reached every way of writing", () => {
    integerSeen.expect("plain", "locale", "grouped", "signed", "zeros");
  });

  const floatSeen = reach<
    | "shortest"
    | "exponential"
    | "precision"
    | "fixed"
    | "locale"
    | "rounded past the largest double"
  >();

  test(
    "floatFrom decodes every finite double from the text Number writes for it",
    property((tc) => {
      const x = tc.draw(
        gs.oneOf(
          gs.floats({ allowNan: false, allowInfinity: false }),
          // where rounding to fewer digits passes the largest double
          gs.sampledFrom([
            Number.MAX_VALUE,
            -Number.MAX_VALUE,
            1.7976931348623155e308,
            1.79e308,
          ]),
        ),
        "x",
      );
      const form = tc.draw(
        gs.sampledFrom([
          "shortest",
          "exponential",
          "precision",
          "fixed",
          "locale",
        ] as const),
        "written",
      );
      const digits = tc.draw(
        gs.oneOf(
          gs.integers({ minValue: 0, maxValue: 3 }),
          gs.integers({ minValue: 0, maxValue: 100 }),
        ),
        "digits",
      );
      const text = {
        shortest: String(x),
        exponential: x.toExponential(digits),
        precision: x.toPrecision(Math.max(1, digits)),
        fixed: x.toFixed(digits),
        locale: x.toLocaleString("en-US", { maximumFractionDigits: 20 }),
      }[form];
      floatSeen(tc, form);

      const codec = floatFrom();
      const result = codec.decode(text);
      // the double nearest to what the text writes, which rounding to
      // fewer digits can push past the largest double
      const expected = Number(text.replaceAll(",", ""));
      if (!Number.isFinite(expected)) {
        floatSeen(tc, "rounded past the largest double");
        expect(isRight(result)).toBe(false);
        return;
      }
      const decoded = right(result);
      expect(Object.is(decoded, expected)).toBe(true);
      if (form === "shortest") {
        // String(-0) is "0"
        expect(decoded === x).toBe(true);
      }
      expect(codec.is(decoded)).toBe(true);
    }),
  );

  test("float round trips reached every way of writing", () => {
    floatSeen.expect(
      "shortest",
      "exponential",
      "precision",
      "fixed",
      "locale",
      "rounded past the largest double",
    );
  });

  const decimalSeen = reach<
    | "zero"
    | "negative"
    | "long"
    | "short"
    | "no integer part"
    | "trailing point"
  >();

  test(
    "decimalFrom encodes every digit it decodes, in plain notation, and decodes it again",
    property((tc) => {
      const decimals = tc.draw(decimalCounts, "decimals");
      const sign = tc.draw(gs.sampledFrom(["", "-", "+"]), "sign");
      const integer = tc.draw(
        gs.oneOf(
          gs.text({ alphabet: "0123456789", minSize: 1, maxSize: 10 }),
          gs.text({ alphabet: "0123456789", minSize: 20, maxSize: 400 }),
          gs.text({ alphabet: "0", minSize: 1, maxSize: 3 }),
        ),
        "integer digits",
      );
      const fraction = tc.draw(
        gs.oneOf(
          gs.text({
            alphabet: "0123456789",
            maxSize: Math.min(decimals, 400),
          }),
          gs.text({ alphabet: "0", maxSize: Math.min(decimals, 3) }),
        ),
        "fraction digits",
      );
      const form = tc.draw(
        gs.sampledFrom([
          "digits",
          "no integer part",
          "trailing point",
        ] as const),
        "form",
      );
      const text =
        form === "no integer part" && fraction !== ""
          ? `${sign}.${fraction}`
          : form === "trailing point" && fraction === ""
            ? `${sign}${integer}.`
            : fraction === ""
              ? `${sign}${integer}`
              : `${sign}${integer}.${fraction}`;
      const codec = decimalFrom({ decimals, ...drawDecimalConfig(tc) });

      const decoded = right(codec.decode(text));
      const encoded = codec.encode(decoded);

      // the digits written, without leading or trailing zeros
      const exact = new Exact(text.endsWith(".") ? text.slice(0, -1) : text);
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
      if (text.startsWith(`${sign}.`)) decimalSeen(tc, "no integer part");
      if (text.endsWith(".")) decimalSeen(tc, "trailing point");
      expect(encoded).toBe(exact.toFixed());
      expect(encoded).not.toMatch(/e/i);
      expect(right(codec.decode(encoded)).eq(decoded)).toBe(true);
      expect(codec.encode(right(codec.decode(withThousands(text))))).toBe(
        encoded,
      );
    }),
  );

  test("decimalFrom round trips reached every kind of decimal", () => {
    decimalSeen.expect(
      "zero",
      "negative",
      "long",
      "short",
      "no integer part",
      "trailing point",
    );
  });
});

describe("decimal.js exponent limits", () => {
  const seen = reach<"inside" | "below minE" | "past maxE" | "zero">();
  const digits = (minSize: number) =>
    gs.text({ alphabet: "0123456789", minSize, maxSize: 20 });
  // limits near the exponents the digits reach, and anywhere decimal.js allows
  const limits = gs.oneOf(
    gs.integers({ minValue: 0, maxValue: 3 }),
    gs.integers({ minValue: 0, maxValue: 12 }),
    gs.integers({ minValue: 0, maxValue: 9e15 }),
  );

  test(
    "decimalFrom decodes a number inside minE and maxE exactly, and fails on the others (MM-1292)",
    property((tc) => {
      const minE = -tc.draw(limits, "-minE");
      const maxE = tc.draw(limits, "maxE");
      const sign = tc.draw(gs.sampledFrom(["", "-", "+"]), "sign");
      // small numbers too, 0.000…1, for the limits below zero
      const integer = tc.draw(
        gs.oneOf(gs.just("0"), gs.just("0"), digits(1)),
        "integer digits",
      );
      const fraction = tc.draw(
        gs.oneOf(
          digits(0),
          gs.text({ alphabet: "0", maxSize: 5 }),
          gs
            .tuples(gs.text({ alphabet: "0", maxSize: 20 }), digits(1))
            .map(([zeros, rest]) => `${zeros}${rest}`),
        ),
        "fraction digits",
      );
      const text = `${sign}${integer}${fraction === "" ? "" : `.${fraction}`}`;

      const result = decimalFrom({ decimals: 40, minE, maxE }).decode(text);
      // the default limits are ±9e15: every number drawn is inside them
      const exact = new Decimal(text);

      if (exact.isZero()) {
        seen(tc, "zero");
        expect(right(result).isZero()).toBe(true);
      } else if (exact.e < minE) {
        seen(tc, "below minE");
        expect(isRight(result)).toBe(false);
      } else if (exact.e > maxE) {
        seen(tc, "past maxE");
        expect(isRight(result)).toBe(false);
      } else {
        seen(tc, "inside");
        expect(right(result).toFixed()).toBe(exact.toFixed());
      }
    }),
  );

  test("exponent limits reached numbers inside, below, past and zero", () => {
    seen.expect("inside", "below minE", "past maxE", "zero");
  });
});

describe("regexp option", () => {
  /** Patterns whose first group holds the number, or doesn't take part, or doesn't exist. */
  const patterns = [
    String.raw`^n=([^;]*);`,
    String.raw`n=(\S*)`,
    String.raw`(?<num>[^;]*);?$`,
    String.raw`^(?:x=(\d+)|n=([^;]*));`,
    String.raw`n=[^;]*`,
    String.raw`(?:n=)?([\s\S]*)`,
    // matches every input, and its group only those that start with x=
    String.raw`(?:x=(\S+))?`,
    // matches every input, with no group
    "[^;]*",
  ];
  const seen = reach<
    "decoded" | "no match" | "group not taking part" | "no group"
  >();

  test(
    "a number codec decodes its first group as the plain codec decodes the whole field, every time",
    property((tc) => {
      const source = tc.draw(gs.sampledFrom(patterns), "pattern");
      const flags = tc.draw(regexpFlags, "flags");
      const input = `${tc.draw(spaces, "before")}${tc.draw(gs.sampledFrom(["n=", "x=", "", "n=n="]), "prefix")}${tc.draw(numberTexts, "number")}${tc.draw(gs.sampledFrom([";", "", ";;"]), "end")}${tc.draw(spaces, "after")}`;
      const regexp = new RegExp(source, flags);

      // the documented reading: the trimmed input, matched once, ignoring g and y
      const match = new RegExp(source, flags.replace(/[gy]/g, "")).exec(
        input.trim(),
      );
      const group = match?.[1];
      seen(
        tc,
        match === null
          ? "no match"
          : match.length === 1
            ? "no group"
            : group === undefined
              ? "group not taking part"
              : "decoded",
      );

      const pairs: [Decoder<unknown, unknown>, Decoder<unknown, unknown>][] = [
        [integerFrom({ regexp }), integerFrom()],
        [floatFrom({ regexp }), floatFrom()],
        [decimalFrom({ decimals: 4, regexp }), decimalFrom({ decimals: 4 })],
      ];
      for (const [codec, plain] of pairs) {
        const expected =
          group === undefined ? undefined : plain.decode(group.trim());
        for (const result of [codec.decode(input), codec.decode(input)]) {
          if (expected === undefined || !isRight(expected)) {
            expect(isRight(result)).toBe(false);
          } else {
            expect(isRight(result)).toBe(true);
            if (isRight(result)) {
              expect(String(result.right)).toBe(String(expected.right));
            }
          }
        }
      }
    }),
  );

  test("the regexp option reached matches, misses, absent groups and no groups", () => {
    seen.expect("decoded", "no match", "group not taking part", "no group");
  });
});
