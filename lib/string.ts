/**
 * `TrimmedString`, and string helpers that are deprecated.
 *
 * @since 2.2.0
 */
import { map } from "fp-ts/lib/Array.js";
import { isString, toLowerCase, trim } from "fp-ts/lib/string.js";
import * as t from "io-ts";

/**
 * Lower-cases a string and returns anything else as it is.
 *
 * @deprecated An internal helper that was exported by mistake; it will be
 * removed in 4.0.
 * @category utils
 * @since 2.2.0
 */
export const toLowerCaseIfString = (a: unknown) =>
  isString(a) ? toLowerCase(a) : a;

/**
 * Lower-cases the strings of an array and keeps the other values.
 *
 * @deprecated An internal helper that was exported by mistake; it will be
 * removed in 4.0.
 * @category utils
 * @since 2.2.0
 */
export const mapToLowerCaseIfString = map((a: unknown) =>
  isString(a) ? toLowerCase(a) : a,
);

/**
 * Trims a string and returns anything else as it is.
 *
 * @deprecated An internal helper that was exported by mistake; it will be
 * removed in 4.0.
 * @category utils
 * @since 2.2.0
 */
export const trimIfString = (a: unknown) => (isString(a) ? trim(a) : a);

/**
 * A string without leading or trailing white space. Decode trims a string
 * and fails on anything else; `is` accepts only a string that is already
 * trimmed. Encode returns the string.
 *
 * @example
 * import { decodeOrUndefined, TrimmedString } from "io-ts-parser-types";
 *
 * assert.strictEqual(decodeOrUndefined(TrimmedString, "  a b "), "a b");
 * assert.strictEqual(decodeOrUndefined(TrimmedString, 1), undefined);
 * assert.strictEqual(TrimmedString.is(" a "), false);
 *
 * @category codecs
 * @since 2.2.0
 */
export const TrimmedString = new t.Type<string, string, unknown>(
  "TrimmedString",
  (u): u is string => typeof u === "string" && u.trim() === u,
  (u, c) => (typeof u === "string" ? t.success(u.trim()) : t.failure(u, c)),
  t.identity,
);
