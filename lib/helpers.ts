import * as E from "fp-ts/lib/Either.js";
import { pipe } from "fp-ts/lib/function.js";
import * as R from "fp-ts/lib/Record.js";
import * as A from "fp-ts/lib/Array.js";
import * as t from "io-ts";

import { Type, UnknownRecord, string } from "io-ts";

interface TypeDefinition<P> {
  schema: Record<string, P>;
  props: t.Props;
}

export function getTypeDefinition<
  /* eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters */
  S extends Record<
    string,
    {
      position: P;
      codec: t.Mixed;
    }
  >,
  P,
>(propsSchema: S): TypeDefinition<P> {
  const definition: TypeDefinition<P> = { schema: {}, props: {} };
  return pipe(
    propsSchema,
    R.toEntries,
    A.reduce(definition, (defs, [key, { position, codec }]) => {
      defs.schema[key] = position;
      defs.props[key] = codec;
      return defs;
    }),
  );
}

/**
 * What a field of a positional format encodes to: written with `String()`.
 */
export type FieldValue = string | number | boolean | bigint | null | undefined;

export function emptyRecord(): Record<string, string> {
  return {};
}

/**
 * returns value if succeed and undefined otherwise
 **/
export function decode<I, O>(codec: Type<I, O>, value: unknown): undefined | I {
  const v = codec.decode(value);
  if (E.isLeft(v)) {
    return undefined;
  }

  return v.right;
}

function mergeStrings(first: string, second: string): string {
  return Array.from(second)
    .reduce((res, letter, index) => {
      if (!res[index] || res[index] === " ") {
        res[index] = letter;
      }

      return res;
    }, Array.from(first))
    .join("");
}

export function mergeAll<A, B>(first: A, second: B): B | (A & B) {
  if ((first as unknown) === (second as unknown)) {
    return second;
  }

  const isSecondPrimitive = !UnknownRecord.is(second);
  if (isSecondPrimitive) {
    if (string.is(first) && string.is(second)) {
      return mergeStrings(first, second) as unknown as B; // B is a string obviously
    }

    return second;
  }

  const isFirstPrimitive = !UnknownRecord.is(first);
  if (isFirstPrimitive) {
    return second;
  }

  return {
    ...first,
    ...second,
  };
}

/**
 * `regexp` without the `g` and `y` flags, which make `exec` and `match`
 * read and write `lastIndex`, so the same input would match differently
 * from one call to the next.
 */
export function statelessRegExp(regexp: RegExp): RegExp {
  return regexp.global || regexp.sticky
    ? new RegExp(regexp.source, regexp.flags.replace(/[gy]/g, ""))
    : regexp;
}

/** How many capturing groups `regexp` has. */
export function captureGroupCount(regexp: RegExp): number {
  // an empty alternative matches "", and the match has a slot for each group
  return (new RegExp(`${regexp.source}|`).exec("")?.length ?? 1) - 1;
}
