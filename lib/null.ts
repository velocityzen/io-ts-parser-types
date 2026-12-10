/**
 * `nullFrom`: a codec that reads `null` from the values a source uses for
 * "nothing", such as `""`, `"N/A"` or `0`.
 *
 * @since 2.2.0
 */
import * as t from "io-ts";
import { normalizer } from "./helpers.js";

/**
 * Options for `nullFrom`.
 *
 * @category options
 * @since 2.2.0
 */
export interface NullFromOptions {
  /** The values that decode to `null`, besides `null` and `undefined`. */
  match: unknown[];
  /**
   * Set it to `false` to compare strings in lower case. Default `true`.
   */
  caseSensitive?: boolean;
}

/**
 * A codec that decodes `null`, `undefined` and every value in `match` to
 * `null`, and fails on anything else. Values are compared with `===` after
 * strings, in the input and in `match`, are trimmed, and lower-cased too when
 * `caseSensitive` is `false`. Encode returns `null`.
 *
 * @example
 * import { decodeOrUndefined, nullFrom } from "io-ts-parser-types";
 *
 * const Missing = nullFrom({ match: ["", "N/A", 0], caseSensitive: false });
 * assert.strictEqual(decodeOrUndefined(Missing, " n/a "), null);
 * assert.strictEqual(decodeOrUndefined(Missing, 0), null);
 * assert.strictEqual(decodeOrUndefined(Missing, undefined), null);
 * assert.strictEqual(Missing.decode("12")._tag, "Left");
 *
 * @category constructors
 * @since 2.2.0
 */
export function nullFrom(options: NullFromOptions, name = "NullFrom") {
  const normalize = normalizer(options.caseSensitive);
  const matchTo = new Set(options.match.map(normalize));

  return new t.Type<null, null, unknown>(
    name,
    t.null.is,
    (u, c) =>
      u === undefined || u === null || matchTo.has(normalize(u))
        ? t.success(null)
        : t.failure(u, c, "cannot parse to a null"),
    t.identity,
  );
}
