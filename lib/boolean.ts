/**
 * `booleanFrom`: a codec that reads a boolean from the values a source uses
 * for true and false, such as `"Y"` and `"N"`.
 *
 * @since 2.2.0
 */
import * as t from "io-ts";
import { normalizer } from "./helpers.js";

/**
 * Options for `booleanFrom`: the value that means `true`, the value that
 * means `false`, or both. Values are compared with `===` after strings are
 * trimmed.
 *
 * - `strict`: with only one of the values, fail on anything else instead of
 *   reading it as the other boolean. Default `false`.
 * - `caseSensitive`: set it to `false` to compare strings in lower case.
 *   Default `true`.
 *
 * @category options
 * @since 2.2.0
 */
export type BooleanFromOptions = {
  strict?: boolean;
  caseSensitive?: boolean;
} & (
  | {
      true: unknown;
      false: unknown;
    }
  | {
      true: unknown;
    }
  | {
      false: unknown;
    }
);

/**
 * A codec that decodes the values in `values` to booleans. Strings are
 * trimmed first, and lower-cased too when `caseSensitive` is `false`.
 *
 * With both a `true` and a `false` value, decode accepts those two only. With
 * one of them, anything else decodes to the other boolean, unless `strict` is
 * set. Encode returns the boolean as it is. The name defaults to a
 * description of the values, such as `BooleanFrom (True: "Y" / False: "N")`.
 *
 * It throws a `TypeError` when `values` has neither a `true` nor a `false`
 * value.
 *
 * @example
 * import { isLeft } from "fp-ts/lib/Either.js";
 * import { booleanFrom, decodeOrUndefined } from "io-ts-parser-types";
 *
 * const YesNo = booleanFrom({ true: "Y", false: "N", caseSensitive: false });
 * assert.strictEqual(decodeOrUndefined(YesNo, " y "), true);
 * assert.strictEqual(decodeOrUndefined(YesNo, "N"), false);
 * assert.ok(isLeft(YesNo.decode("maybe")));
 *
 * // only "1" is true, and anything else is false
 * const One = booleanFrom({ true: "1" });
 * assert.strictEqual(decodeOrUndefined(One, "0"), false);
 *
 * // unless strict
 * const OnlyOne = booleanFrom({ true: "1", strict: true });
 * assert.strictEqual(decodeOrUndefined(OnlyOne, "0"), undefined);
 *
 * @category constructors
 * @since 2.2.0
 */
export function booleanFrom(
  values: BooleanFromOptions,
  name?: string,
): t.Type<boolean, boolean> {
  const hasTrue = Object.hasOwn(values, "true");
  const hasFalse = Object.hasOwn(values, "false");
  if (!hasTrue && !hasFalse) {
    throw new TypeError(
      "booleanFrom: options need a true value, a false value or both",
    );
  }

  const normalize = normalizer(values.caseSensitive);
  const { true: trueValue, false: falseValue } = values as {
    true?: unknown;
    false?: unknown;
  };
  const whenTrue = normalize(trueValue);
  const whenFalse = normalize(falseValue);
  // with one value, anything else is the other boolean, unless strict
  const otherwise = hasTrue && hasFalse ? undefined : !hasTrue;
  const strict = values.strict === true;

  const described = [
    hasTrue ? `True: "${String(whenTrue)}"` : "",
    hasFalse ? `False: "${String(whenFalse)}"` : "",
  ]
    .filter(Boolean)
    .join(" / ");
  const description = `${strict ? "Strict " : ""}${described}`;

  return new t.Type<boolean, boolean, unknown>(
    name ?? `BooleanFrom (${description})`,
    t.boolean.is,
    (u, c) => {
      const value = normalize(u);
      if (hasTrue && value === whenTrue) {
        return t.success(true);
      }

      if (hasFalse && value === whenFalse) {
        return t.success(false);
      }

      return otherwise === undefined || strict
        ? t.failure(u, c, `cannot parse to a boolean, expected ${description}`)
        : t.success(otherwise);
    },
    t.identity,
  );
}
