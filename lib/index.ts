/**
 * io-ts codecs for parsing data: numbers, booleans and nulls from the strings
 * sources write them as, and records from fixed-width lines, separated values
 * and regular expression matches.
 *
 * @since 1.0.0
 */

/**
 * The decimal.js class that `decimalFrom` decodes to, re-exported so that your
 * code and the codecs use the same copy of decimal.js.
 *
 * @example
 * import { Decimal, decimalFrom } from "io-ts-parser-types";
 *
 * const Amount = decimalFrom({ decimals: 2 });
 * assert.ok(Amount.is(new Decimal("19.99")));
 *
 * @category model
 * @since 2.3.0
 */
export { default as Decimal } from "decimal.js";

export * from "./boolean.js";
export * from "./decode.js";
export * from "./matchPartial.js";
export * from "./null.js";
export * from "./number.js";
export * from "./string.js";
export * from "./typeFromRegexp.js";
export * from "./typeFromString.js";
export * from "./typeFromSeparatedValues.js";
export * from "./types.js";
