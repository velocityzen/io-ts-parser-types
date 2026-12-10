/* eslint-disable @typescript-eslint/unbound-method  */
import * as E from "fp-ts/lib/Either.js";
import { constUndefined, pipe } from "fp-ts/lib/function.js";
import * as t from "io-ts";

/**
 * returns value if succeed or undefined otherwise
 **/
export function decodeOrUndefined<A, O>(
  { decode }: t.Type<A, O>,
  value: unknown,
): undefined | A {
  return pipe(value, decode, E.getOrElseW(constUndefined));
}

/**
 * returns value if succeed or undefined otherwise
 **/
export function decodeEncodeOrUndefined<A, O>(
  { decode, encode }: t.Type<A, O>,
  value: unknown,
): undefined | O {
  return pipe(value, decode, E.map(encode), E.getOrElseW(constUndefined));
}
