/**
 * Codecs for fixed-width strings, where each field sits at the same
 * character positions on every line.
 *
 * @since 1.0.0
 */
import * as t from "io-ts";
import { FieldValue, fieldsOf, showPosition, withSchema } from "./helpers.js";

/**
 * Where a field is in the string: `[start, end]`, the arguments of
 * `String.prototype.substring`, with `0 <= start <= end`.
 */
type Position = readonly number[];

/**
 * The `schema` a fixed-width codec carries: the `[start, end]` position of
 * each field, read-only.
 *
 * @category model
 * @since 1.0.0
 */
export type FromStringSchema<P> = Readonly<Record<keyof P, Position>>;

/**
 * The fields of a fixed-width string: for each one, its `position`, the
 * `[start, end]` arguments of `String.prototype.substring` with
 * `0 <= start <= end`, and the `codec` its text is decoded with.
 *
 * @category model
 * @since 1.0.0
 */
export type PropsFromString = Record<
  string,
  {
    position: Position;
    codec: t.Mixed;
  }
>;

/**
 * The codec `typeFromString` returns: a record of the fields' decoded
 * values, which encodes to a record of their encoded values.
 *
 * @category model
 * @since 1.0.0
 */
export type TypeCFromString<P extends PropsFromString> = t.InterfaceType<
  { [K in keyof P]: P[K]["codec"] },
  { [K in keyof P]: t.TypeOf<P[K]["codec"]> },
  { [K in keyof P]: t.OutputOf<P[K]["codec"]> }
> & { readonly schema: FromStringSchema<P> };

/**
 * The codec `codecTypeFromString` returns: a record of the fields' decoded
 * values, which encodes back to a fixed-width string.
 *
 * @category model
 * @since 1.0.0
 */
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
  const { schema, props, names } = fieldsOf(
    propsSchema,
    fn,
    (name, position) => {
      // positions come from JavaScript too: check the type before reading
      const slot: unknown = position;
      const [start, end] = Array.isArray(slot) ? (slot as unknown[]) : [];
      if (
        !Array.isArray(position) ||
        position.length !== 2 ||
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        (start as number) < 0 ||
        (start as number) > (end as number)
      ) {
        throw new TypeError(
          `${fn}: field "${name}" has position ${showPosition(position)}, expected [start, end] with 0 <= start <= end`,
        );
      }
      return Object.freeze([start as number, end as number]);
    },
  );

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
 * A codec that reads each field from its `[start, end]` slice of a string
 * and decodes it with the field's codec. A slice past the end of the string
 * is `""`. Encode returns the record of encoded fields, not a string: use
 * `codecTypeFromString` to write the string back.
 *
 * The codec's `props` are the fields' codecs, and its `schema` their
 * positions. It throws a `TypeError` naming the field when a position isn't
 * `[start, end]` with `0 <= start <= end`, or a field is named `__proto__`.
 *
 * @example
 * import { BooleanFromString, NumberFromString } from "io-ts-types";
 * import { decodeOrUndefined, typeFromString } from "io-ts-parser-types";
 *
 * const Row = typeFromString(
 *   {
 *     id: { position: [1, 2], codec: NumberFromString },
 *     active: { position: [5, 9], codec: BooleanFromString },
 *   },
 *   "Row",
 * );
 *
 * assert.deepStrictEqual(decodeOrUndefined(Row, "12345true78"), {
 *   id: 2,
 *   active: true,
 * });
 * assert.deepStrictEqual(Row.encode({ id: 2, active: true }), {
 *   id: "2",
 *   active: "true",
 * });
 *
 * @category combinators
 * @since 1.0.0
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
 * A codec that reads each field from its `[start, end]` slice of a string, as
 * `typeFromString` does, and encodes back to a string with each encoded
 * value in its slice: numbers right-aligned, other values left-aligned,
 * padded with spaces, and `null` or `undefined` as spaces.
 *
 * A value longer than its slice is cut to fit, and since io-ts encode can't
 * fail, nothing reports it: make each slice as wide as the longest value it
 * holds.
 *
 * @example
 * import {
 *   codecTypeFromString,
 *   decodeOrUndefined,
 *   integerFrom,
 *   TrimmedString,
 * } from "io-ts-parser-types";
 *
 * const Row = codecTypeFromString(
 *   {
 *     id: { position: [0, 4], codec: integerFrom() },
 *     name: { position: [4, 10], codec: TrimmedString },
 *   },
 *   "Row",
 * );
 *
 * assert.deepStrictEqual(decodeOrUndefined(Row, "  42Ada   "), {
 *   id: 42,
 *   name: "Ada",
 * });
 * assert.strictEqual(Row.encode({ id: 42, name: "Ada" }), "  42Ada   ");
 * // too long for its slice: cut, silently
 * assert.strictEqual(Row.encode({ id: 42, name: "Adalovelace" }), "  42Adalov");
 *
 * @category combinators
 * @since 1.0.0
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

function padded(value: FieldValue, width: number): string {
  const text = String(value ?? "").slice(0, width);
  return typeof value === "number"
    ? text.padStart(width, " ")
    : text.padEnd(width, " ");
}

function toStringWith(slots: readonly Slot[]) {
  const byStart = [...slots].sort((a, b) => a.start - b.start);
  const disjoint = byStart.every(
    (slot, i) => i === 0 || slot.start >= byStart[i - 1].end,
  );

  if (disjoint) {
    // no field writes over another, so the line is each field after the
    // spaces up to its start: linear in the line
    return (fields: Record<string, FieldValue>): string => {
      let str = "";
      for (const { name, start, end } of byStart) {
        str = str.padEnd(start, " ") + padded(fields[name], end - start);
      }

      return str;
    };
  }

  // overlapping fields: each is written over the line in name order, so
  // the last name wins
  return (fields: Record<string, FieldValue>): string => {
    let str = "";
    for (const { name, start, end } of slots) {
      str = str.padEnd(start, " ");
      str =
        str.substring(0, start) +
        padded(fields[name], end - start) +
        str.substring(end);
    }

    return str;
  };
}
