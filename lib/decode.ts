/**
 * Shortcuts that decode with a codec and return the value, or `undefined`
 * when decoding fails.
 *
 * @since 2.2.0
 */
/* eslint-disable @typescript-eslint/unbound-method  */
import * as E from "fp-ts/lib/Either.js";
import { constUndefined, pipe } from "fp-ts/lib/function.js";
import * as t from "io-ts";

/**
 * Decodes `value` with `codec`: the decoded value, or `undefined` when
 * decoding fails. The errors are dropped; call `codec.decode` to keep them.
 *
 * @example
 * import { decodeOrUndefined, integerFrom } from "io-ts-parser-types";
 *
 * const Integer = integerFrom();
 * assert.strictEqual(decodeOrUndefined(Integer, "1,024"), 1024);
 * assert.strictEqual(decodeOrUndefined(Integer, "1.5"), undefined);
 *
 * @category utils
 * @since 2.2.0
 */
export function decodeOrUndefined<A, O>(
  { decode }: t.Type<A, O>,
  value: unknown,
): undefined | A {
  return pipe(value, decode, E.getOrElseW(constUndefined));
}

/**
 * Decodes `value` with `codec` and encodes the result: the input in the
 * codec's own output form, or `undefined` when decoding fails.
 *
 * @example
 * import { decodeEncodeOrUndefined, decimalFrom } from "io-ts-parser-types";
 *
 * const Amount = decimalFrom({ decimals: 2 });
 * assert.strictEqual(decodeEncodeOrUndefined(Amount, " 1,234.50 "), "1234.5");
 * assert.strictEqual(decodeEncodeOrUndefined(Amount, "1.234"), undefined);
 *
 * @category utils
 * @since 2.3.0
 */
export function decodeEncodeOrUndefined<A, O>(
  { decode, encode }: t.Type<A, O>,
  value: unknown,
): undefined | O {
  return pipe(value, decode, E.map(encode), E.getOrElseW(constUndefined));
}
