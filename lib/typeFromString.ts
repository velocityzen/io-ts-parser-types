import * as t from "io-ts";
import { FieldValue, fieldsOf, withSchema } from "./helpers.js";

/**
 * Where a field is in the string: `[start, end]`, the arguments of
 * `String.prototype.substring`, with `0 <= start <= end`.
 */
type Position = readonly number[];

export type FromStringSchema<P> = Readonly<Record<keyof P, Position>>;

export type PropsFromString = Record<
  string,
  {
    position: Position;
    codec: t.Mixed;
  }
>;

export type TypeCFromString<P extends PropsFromString> = t.InterfaceType<
  { [K in keyof P]: P[K]["codec"] },
  { [K in keyof P]: t.TypeOf<P[K]["codec"]> },
  { [K in keyof P]: t.OutputOf<P[K]["codec"]> }
> & { readonly schema: FromStringSchema<P> };

export type CodecTypeCFromString<P extends PropsFromString> = t.InterfaceType<
  { [K in keyof P]: P[K]["codec"] },
  { [K in keyof P]: t.TypeOf<P[K]["codec"]> },
  string
> & { readonly schema: FromStringSchema<P> };

interface Slot {
  name: string;
  start: number;
  end: number;
}

function slotsOf(propsSchema: PropsFromString, fn: string) {
  const { schema, props, names } = fieldsOf(propsSchema, (name, position) => {
    const [start, end] = position;
    if (
      position.length !== 2 ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      start > end
    ) {
      throw new TypeError(
        `${fn}: field "${name}" has position ${JSON.stringify(position)}, expected [start, end] with 0 <= start <= end`,
      );
    }
    return Object.freeze([start, end]);
  });

  const slots: Slot[] = names.map((name) => ({
    name,
    start: schema[name][0],
    end: schema[name][1],
  }));

  return { schema, props, slots };
}

function decodeWith(typeCodec: t.Mixed, slots: readonly Slot[]) {
  return (u: unknown, c: t.Context) => {
    if (typeof u !== "string") {
      return t.failure(u, c);
    }

    const record: Record<string, string> = {};
    for (const { name, start, end } of slots) {
      record[name] = u.substring(start, end);
    }

    return typeCodec.validate(record, c);
  };
}

/**
 * A codec that reads each field from its `[start, end]` slice of a string.
 * Encode returns the object of encoded fields.
 */
export function typeFromString<P extends PropsFromString>(
  propsSchema: P,
  name: string,
): TypeCFromString<P> {
  const { schema, props, slots } = slotsOf(propsSchema, "typeFromString");
  const typeCodec = t.type(props);
  const codec = new t.InterfaceType(
    name,
    typeCodec.is,
    decodeWith(typeCodec, slots),
    typeCodec.encode,
    props,
  );

  return withSchema(codec, schema) as unknown as TypeCFromString<P>;
}

/**
 * A codec that reads each field from its `[start, end]` slice of a string,
 * and encodes back to a string with each field in its slice: numbers
 * right-aligned, other values left-aligned, padded with spaces. A value
 * longer than its slice is cut to fit.
 */
export function codecTypeFromString<P extends PropsFromString>(
  propsSchema: P,
  name: string,
): CodecTypeCFromString<P> {
  const { schema, props, slots } = slotsOf(propsSchema, "codecTypeFromString");
  const typeCodec = t.type(props);
  const encodeFields = toStringWith(slots);
  const codec = new t.InterfaceType(
    name,
    typeCodec.is,
    decodeWith(typeCodec, slots),
    (a: t.TypeOf<typeof typeCodec>) => encodeFields(typeCodec.encode(a)),
    props,
  );

  return withSchema(codec, schema) as unknown as CodecTypeCFromString<P>;
}

function toStringWith(slots: readonly Slot[]) {
  return (fields: Record<string, FieldValue>): string => {
    let str = "";
    for (const { name, start, end } of slots) {
      const value = fields[name] ?? "";
      const width = end - start;
      const text = String(value).slice(0, width);
      const padded =
        typeof value === "number"
          ? text.padStart(width, " ")
          : text.padEnd(width, " ");

      str = str.padEnd(start, " ");
      str = str.substring(0, start) + padded + str.substring(end);
    }

    return str;
  };
}
