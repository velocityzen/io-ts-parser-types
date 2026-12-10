import Decimal from "decimal.js";
import * as E from "fp-ts/lib/Either.js";
import { pipe } from "fp-ts/lib/function.js";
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

export interface NumberFromOptions {
  regexp?: RegExp;
  name?: string;
}

/**
 *  generic codec creation function for integer values
 *  @param {RegExp} [regexp] - optional, RegExp, matches string and returns **first** group as a number, ignores commas as a thousand separator
 *  @param {string} [name] - optional, name of the codec; also accepted as `options.name`
 **/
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
 *  generic codec creation function for float values
 *  @param {RegExp} [regexp] - optional, RegExp, matches string and returns **first** group as a number, ignores commas as a thousand separator
 *  @param {string} [name] - optional, name of the codec; also accepted as `options.name`
 **/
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

export interface DecimalFromOptions extends Decimal.Config, NumberFromOptions {
  decimals: number;
}

/**
 *  generic codec creation function for decimal values
 *  @param {intger} decimals - max number of decimal digits to allow
 *  @param {RegExp} [regexp] - RegExp, matches string and returns **first** group as a number, ignores commas as a thousand separator
 *  @param {string} [name] - name of the codec; also accepted as `options.name`
 *  @param [precision] - The maximum number of significant digits of the result of an operation.
 *  @param [rounding] - The default rounding mode used when rounding the result of an operation to precision significant digits
 *  @param [minE] - The negative exponent limit, i.e. the exponent value below which underflow to zero occurs.
 *  @param [maxE] - The positive exponent limit, i.e. the exponent value above which overflow to Infinity occurs.
 *  @param [toExpNeg] - The negative exponent value at and below which toString returns exponential notation.
 *  @param [toExpPos] - The positive exponent value at and above which toString returns exponential notation.
 *  @param [modulo] - The modulo mode used when calculating the modulus: a mod n.
 *  @param [crypto] - The value that determines whether cryptographically-secure pseudo-random number generation is used.
 *  for more info http://mikemcl.github.io/decimal.js/#constructor-properties
 **/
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

/*
 * For use with a field that shouldn't be null and you want to cast to a number
 */
export const ZeroFromNull = new t.Type<number, number, unknown>(
  "ZeroFromNull",
  t.number.is,
  (u, c) =>
    pipe(
      t.null.validate(u, c),
      E.flatMap(() => t.success(0)),
    ),
  t.identity,
);

/*
 * For fields that should be converted to a percent value as a decimal (e.g., 58% -> 0.58).
 * It drops the "%" and divides by 100.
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
