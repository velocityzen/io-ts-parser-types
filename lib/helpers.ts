import * as t from "io-ts";

import { UnknownRecord, string } from "io-ts";

/** A field of a positional schema: where it is, and how to read it. */
export interface FieldSchema<Position> {
  position: Position;
  codec: t.Mixed;
}

/** The fields of a positional schema, split once when a codec is built. */
export interface Fields<Position> {
  /** each field's position, frozen */
  schema: Readonly<Record<string, Position>>;
  /** each field's codec, for t.type */
  props: t.Props;
  /** the field names, sorted: the order fields are read and written in */
  names: readonly string[];
}

/**
 * A position as a schema error shows it, whatever its type: strings
 * quoted, bigints with their `n`, arrays element by element.
 */
export function showPosition(position: unknown): string {
  if (Array.isArray(position)) {
    return `[${position.map(showPosition).join(",")}]`;
  }
  switch (typeof position) {
    case "string":
      return JSON.stringify(position);
    case "bigint":
      return `${String(position)}n`;
    case "object":
      return position === null ? "null" : "an object";
    case "function":
      return "a function";
    default:
      return String(position);
  }
}

export function fieldsOf<Position>(
  propsSchema: Record<string, FieldSchema<Position>>,
  fn: string,
  toPosition: (name: string, position: Position) => Position,
): Fields<Position> {
  const schema: Record<string, Position> = {};
  const props: t.Props = {};
  const names = Object.keys(propsSchema).sort();
  for (const name of names) {
    // assigning __proto__ sets the prototype, and io-ts records write
    // their values by assignment: the field would vanish
    if (name === "__proto__") {
      throw new TypeError(
        `${fn}: field "__proto__" can't be read or written, since assigning it sets an object's prototype`,
      );
    }
    const { position, codec } = propsSchema[name];
    schema[name] = toPosition(name, position);
    props[name] = codec;
  }

  return { schema: Object.freeze(schema), props, names };
}

/**
 * Attaches the schema to a codec, read-only, for logging and debugging.
 */
export function withSchema<C extends object, S>(
  codec: C,
  schema: S,
): C & { readonly schema: S } {
  return Object.defineProperty(codec, "schema", {
    value: schema,
    writable: false,
  }) as C & { readonly schema: S };
}

/**
 * What a field of a positional format encodes to: written with `String()`.
 */
export type FieldValue = string | number | boolean | bigint | null | undefined;

/**
 * Overlays two fixed-width lines: each place takes `first`'s character
 * unless it is a space or past `first`'s end. Places are UTF-16 code units,
 * as the positions count them, so a character outside the BMP takes two.
 */
function mergeStrings(first: string, second: string): string {
  let merged = "";
  const length = Math.max(first.length, second.length);
  for (let index = 0; index < length; index += 1) {
    // past its end, first is blank
    const kept = index < first.length ? first[index] : " ";
    merged += kept === " " && index < second.length ? second[index] : kept;
  }
  return merged;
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
  // an empty alternative always matches "", with a slot for each group
  const match = new RegExp(`${regexp.source}|`, regexp.flags).exec("");
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- the empty alternative always matches
  return match!.length - 1;
}

/**
 * Trims strings, and lower-cases them too unless `caseSensitive`; any other
 * value is returned as it is. booleanFrom and nullFrom compare inputs and
 * options after this.
 */
export function normalizer(caseSensitive = true) {
  return (u: unknown): unknown => {
    if (typeof u !== "string") {
      return u;
    }

    const trimmed = u.trim();
    return caseSensitive ? trimmed : trimmed.toLowerCase();
  };
}
