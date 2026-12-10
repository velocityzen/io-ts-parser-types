/**
 * Codecs that read numbers from strings: integers, floats, decimals and
 * percentages, with commas between thousands.
 *
 * @since 2.2.0
 */
import Decimal from "decimal.js";
import * as E from "fp-ts/lib/Either.js";
import * as t from "io-ts";
import { captureGroupCount, statelessRegExp } from "./helpers.js";

// Digits, plain or grouped in threes by commas: 1234 or 1,234.
const DIGITS = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)`;
const INTEGER = new RegExp(String.raw`^[+-]?${DIGITS}$`);
// A fraction may follow the digits or stand alone: 1.5, 1. and .5
const DECIMAL = new RegExp(String.raw`^[+-]?(?:${DIGITS}(?:\.\d*)?|\.\d+)$`);
const FLOAT = new RegExp(
  String.raw`^[+-]?(?:${DIGITS}(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$`,
);

function withoutCommas(text: string): string {
  return text.includes(",") ? text.replaceAll(",", "") : text;
}

/**
 * The text of a number in `u`: the trimmed string, or the trimmed first
 * capturing group of `regexp`. Failures carry `u`.
 */
function readNumberText(
  u: unknown,
  c: t.Context,
  regexp: RegExp | undefined,
): t.Validation<string> {
  if (typeof u !== "string") {
    return t.failure(u, c);
  }

  const trimmed = u.trim();
  if (regexp === undefined) {
    return t.success(trimmed);
  }

  const match = regexp.exec(trimmed);
  if (match === null) {
    return t.failure(u, c, "regular expression did not find a match");
  }

  // undefined when the group did not take part in the match
  const group = match[1] as string | undefined;
  if (group === undefined) {
    return t.failure(
      u,
      c,
      captureGroupCount(regexp) === 0
        ? "no capturing group present in the regular expression"
        : "the first capturing group of the regular expression did not match",
    );
  }

  return t.success(group.trim());
}

function isFiniteNumber(u: unknown): u is number {
  return typeof u === "number" && Number.isFinite(u);
}

/**
 * Options for `integerFrom` and `floatFrom`.
 *
 * @category options
 * @since 2.2.0
 */
export interface NumberFromOptions {
  /**
   * Read the number from the first capturing group of this regular
   * expression, instead of from the whole string. Its `g` and `y` flags are
   * ignored.
   */
  regexp?: RegExp;
  /** The codec's name. The second argument, when given, wins. */
  name?: string;
}

/**
 * A codec that decodes a string to an integer.
 * The string, trimmed, must be the whole number: an optional sign, then
 * digits written plainly (`1234`) or grouped in threes by commas (`1,234`).
 * Anything else fails, and so does an integer beyond
 * `Number.MAX_SAFE_INTEGER`, which a number can't hold exactly. `is` accepts
 * safe integers, and encode returns the number.
 *
 * @example
 * import { decodeOrUndefined, integerFrom } from "io-ts-parser-types";
 *
 * const Integer = integerFrom();
 * assert.strictEqual(decodeOrUndefined(Integer, " -1,234 "), -1234);
 * assert.strictEqual(decodeOrUndefined(Integer, "12px"), undefined);
 * assert.strictEqual(decodeOrUndefined(Integer, "1,23"), undefined);
 *
 * const Quantity = integerFrom({ regexp: /qty: (\S+)/ }, "Quantity");
 * assert.strictEqual(decodeOrUndefined(Quantity, "qty: 12 pcs"), 12);
 *
 * @category constructors
 * @since 2.2.0
 */
export function integerFrom(
  options?: NumberFromOptions,
  name = options?.name ?? "IntegerFromString",
) {
  const regexp = options?.regexp && statelessRegExp(options.regexp);

  return new t.Type<number, number, unknown>(
    name,
    Number.isSafeInteger as (u: unknown) => u is number,
    (u, c) => {
      const text = readNumberText(u, c, regexp);
      if (E.isLeft(text)) {
        return text;
      }

      if (!INTEGER.test(text.right)) {
        return t.failure(u, c, "cannot parse to an integer");
      }

      const n = Number(withoutCommas(text.right));
      return Number.isSafeInteger(n)
        ? t.success(n)
        : t.failure(u, c, "cannot parse to a safe integer");
    },
    t.identity,
  );
}

/**
 * A codec that decodes a string to a finite number.
 * The string, trimmed, must be the whole number: an optional sign, then
 * digits written plainly (`1234`) or grouped in threes by commas (`1,234`),
 * then an optional fraction (`1.5`, `1.`, `.5`) and exponent (`1e3`).
 * Anything else fails, and so do `NaN`, `Infinity` and numbers too large for
 * a float. `is` accepts finite numbers, and encode returns the number.
 *
 * @example
 * import { decodeOrUndefined, floatFrom } from "io-ts-parser-types";
 *
 * const Float = floatFrom();
 * assert.strictEqual(decodeOrUndefined(Float, "1,234.5"), 1234.5);
 * assert.strictEqual(decodeOrUndefined(Float, "-.5e2"), -50);
 * assert.strictEqual(decodeOrUndefined(Float, "Infinity"), undefined);
 *
 * @category constructors
 * @since 2.2.0
 */
export function floatFrom(
  options?: NumberFromOptions,
  name = options?.name ?? "FloatFromString",
) {
  const regexp = options?.regexp && statelessRegExp(options.regexp);

  return new t.Type<number, number, unknown>(
    name,
    isFiniteNumber,
    (u, c) => {
      const text = readNumberText(u, c, regexp);
      if (E.isLeft(text)) {
        return text;
      }

      if (!FLOAT.test(text.right)) {
        return t.failure(u, c, "cannot parse to a number");
      }

      const n = Number(withoutCommas(text.right));
      return Number.isFinite(n)
        ? t.success(n)
        : t.failure(u, c, "cannot parse to a finite number");
    },
    t.identity,
  );
}

/**
 * Options for `decimalFrom`: `decimals`, the options of `integerFrom`, and
 * decimal.js's configuration (`precision`, `rounding` and so on; see
 * [decimal.js](https://mikemcl.github.io/decimal.js/#constructor-properties)),
 * which apply to the decimals the codec decodes.
 *
 * @category options
 * @since 2.3.0
 */
export interface DecimalFromOptions extends Decimal.Config, NumberFromOptions {
  /**
   * The most digits allowed after the decimal point. Required: a
   * non-negative integer.
   */
  decimals: number;
}

/**
 * A codec that decodes a string to a decimal.js `Decimal`, exactly.
 * The string, trimmed, must be the whole number: an optional sign, then
 * digits written plainly (`1234`) or grouped in threes by commas (`1,234`),
 * then an optional fraction, with no exponent. A number with more than
 * `decimals` digits after the point fails, and so does one decimal.js can't
 * hold with the `minE` and `maxE` given, which it would read as 0 or
 * Infinity. `is` accepts finite decimals with
 * at most `decimals` places, from any copy of decimal.js. Encode writes every
 * digit, in plain notation.
 *
 * It throws a `TypeError` when `decimals` isn't a non-negative integer.
 *
 * @example
 * import { decodeOrUndefined, decimalFrom } from "io-ts-parser-types";
 *
 * const Price = decimalFrom({ decimals: 2 });
 * const price = decodeOrUndefined(Price, "1,234.50");
 * assert.strictEqual(price?.toFixed(2), "1234.50");
 * assert.strictEqual(decodeOrUndefined(Price, "0.125"), undefined);
 *
 * // 0.1 + 0.2 is exact with decimals
 * const sum = decodeOrUndefined(Price, "0.1")?.plus("0.2");
 * assert.strictEqual(sum && Price.encode(sum), "0.3");
 *
 * @category constructors
 * @since 2.3.0
 */
export function decimalFrom(
  options: DecimalFromOptions,
  name = options.name ?? "DecimalFromString",
) {
  const { decimals } = options;
  if (!Number.isSafeInteger(decimals) || decimals < 0) {
    throw new TypeError(
      `decimalFrom: decimals must be a non-negative integer, got ${String(decimals)}`,
    );
  }

  const D = Decimal.clone(options);
  const regexp = options.regexp && statelessRegExp(options.regexp);

  // any copy or clone of decimal.js, finite, within the decimal places
  function is(u: unknown): u is Decimal {
    return (
      Decimal.isDecimal(u) && u.isFinite() && u.decimalPlaces() <= decimals
    );
  }

  return new t.Type<Decimal, string, unknown>(
    name,
    is,
    (u, c) => {
      const text = readNumberText(u, c, regexp);
      if (E.isLeft(text)) {
        return text;
      }

      // plain notation only: decimal.js would also read NaN, Infinity,
      // exponents and hexadecimal, binary or octal literals
      if (!DECIMAL.test(text.right)) {
        return t.failure(u, c, "cannot parse to a decimal");
      }

      const decimal = new D(withoutCommas(text.right));
      // decimal.js turns a number whose exponent is past maxE into
      // Infinity, and one below minE into 0, without an error
      if (
        !decimal.isFinite() ||
        (decimal.isZero() && /[1-9]/.test(text.right))
      ) {
        return t.failure(
          u,
          c,
          `out of range: decimal.js's minE is ${String(D.minE)} and maxE ${String(D.maxE)}`,
        );
      }

      const places = decimal.decimalPlaces();
      return places <= decimals
        ? t.success(decimal)
        : t.failure(
            u,
            c,
            `expected at most ${decimals} decimal places, got ${places}`,
          );
    },
    // every digit, in plain notation: toSignificantDigits() rounded to the
    // precision (20 by default) and valueOf() wrote exponents
    (decimal) => decimal.toFixed(),
  );
}

/**
 * A codec that decodes `null` to `0`, for a number field a source leaves
 * `null`, and fails on anything else, `undefined` included. Encode is one
 * way: it returns the number, so `0` encodes to `0`, not `null`. Combine it
 * with a number codec in `t.union`.
 *
 * @example
 * import * as t from "io-ts";
 * import { decodeOrUndefined, ZeroFromNull } from "io-ts-parser-types";
 *
 * const Count = t.union([t.number, ZeroFromNull]);
 * assert.strictEqual(decodeOrUndefined(Count, null), 0);
 * assert.strictEqual(decodeOrUndefined(Count, 3), 3);
 * assert.strictEqual(ZeroFromNull.encode(0), 0);
 *
 * @category codecs
 * @since 2.2.0
 */
export const ZeroFromNull = new t.Type<number, number, unknown>(
  "ZeroFromNull",
  t.number.is,
  (u, c) => (u === null ? t.success(0) : t.failure(u, c)),
  t.identity,
);

/**
 * A codec that decodes a percentage to a fraction: `"58%"` to `0.58`. The
 * string, trimmed, must be a number as `decimalFrom` reads it, then a single
 * `%`; spaces before the `%` are allowed. The decimal point is moved two
 * places rather than divided by 100, so `"1.1%"` is `0.011` exactly as
 * written. Encode is one way: it returns the fraction, not a string.
 *
 * @example
 * import { DecimalFromPercentString, decodeOrUndefined } from "io-ts-parser-types";
 *
 * assert.strictEqual(decodeOrUndefined(DecimalFromPercentString, "58%"), 0.58);
 * assert.strictEqual(decodeOrUndefined(DecimalFromPercentString, " 1.1 % "), 0.011);
 * assert.strictEqual(decodeOrUndefined(DecimalFromPercentString, "58"), undefined);
 * assert.strictEqual(DecimalFromPercentString.encode(0.58), 0.58);
 *
 * @category codecs
 * @since 2.2.0
 */
export const DecimalFromPercentString = new t.Type<number, number, unknown>(
  "DecimalFromPercentString",
  isFiniteNumber,
  (u, c) => {
    if (typeof u !== "string") {
      return t.failure(u, c);
    }

    const trimmed = u.trim();
    const text = trimmed.slice(0, -1).trimEnd();
    if (!trimmed.endsWith("%") || text.includes("%")) {
      return t.failure(
        u,
        c,
        `${u} should contain a single trailing % character`,
      );
    }

    if (!DECIMAL.test(text)) {
      return t.failure(u, c, `cannot parse ${u} to a number`);
    }

    // shift the decimal point instead of dividing, so "1.1%" is 0.011 and
    // not 1.1 / 100 = 0.011000000000000001
    const n = Number(`${withoutCommas(text)}e-2`);
    return Number.isFinite(n)
      ? t.success(n)
      : t.failure(u, c, `cannot parse ${u} to a finite number`);
  },
  t.identity,
);
