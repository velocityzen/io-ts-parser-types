/**
 * Codecs for strings of values with a separator between them, such as a line
 * of CSV without quoting.
 *
 * @since 2.4.0
 */
import * as t from "io-ts";
import { FieldValue, fieldsOf, showPosition, withSchema } from "./helpers.js";

/**
 * The `schema` a separated-values codec carries: the column of each field,
 * counted from 0, read-only.
 *
 * @category model
 * @since 2.4.0
 */
export type FromSeparatedValuesSchema<P> = Readonly<Record<keyof P, number>>;

/**
 * The fields of a separated-values string: for each one, its `position`, the
 * column counted from 0, and the `codec` the column is decoded with.
 *
 * @category model
 * @since 2.4.0
 */
export type PropsFromSeparatedValues = Record<
  string,
  {
    position: number;
    codec: t.Mixed;
  }
>;

/**
 * The codec `typeFromSeparatedValues` returns: a record of the fields'
 * decoded values, which encodes to a record of their encoded values.
 *
 * @category model
 * @since 2.4.0
 */
export type TypeCFromSeparatedValues<P extends PropsFromSeparatedValues> =
  t.InterfaceType<
    { [K in keyof P]: P[K]["codec"] },
    { [K in keyof P]: t.TypeOf<P[K]["codec"]> },
    { [K in keyof P]: t.OutputOf<P[K]["codec"]> }
  > & { readonly schema: FromSeparatedValuesSchema<P> };

/**
 * The codec `codecTypeFromSeparatedValues` returns: a record of the fields'
 * decoded values, which encodes back to a separated-values string.
 *
 * @category model
 * @since 2.4.0
 */
export type CodecTypeCFromSeparatedValues<P extends PropsFromSeparatedValues> =
  t.InterfaceType<
    { [K in keyof P]: P[K]["codec"] },
    { [K in keyof P]: t.TypeOf<P[K]["codec"]> },
    string
  > & {
    readonly schema: FromSeparatedValuesSchema<P>;
  };

interface Column {
  name: string;
  position: number;
}

function columnsOf(propsSchema: PropsFromSeparatedValues, fn: string) {
  const { schema, props, names } = fieldsOf(
    propsSchema,
    fn,
    (name, position) => {
      if (!Number.isSafeInteger(position) || position < 0) {
        throw new TypeError(
          `${fn}: field "${name}" has position ${showPosition(position)}, expected a column index, an integer from 0`,
        );
      }
      return position;
    },
  );

  const columns: Column[] = names.map((name) => ({
    name,
    position: schema[name],
  }));

  return { schema, props, columns };
}

function decodeWith(
  typeCodec: t.Mixed,
  separator: string | RegExp,
  columns: readonly Column[],
) {
  // split no further than the last column read: the values before it are
  // the same. split reads its limit as a 32-bit unsigned integer, so cap
  // it there rather than let a huge column wrap it to 0
  const limit = Math.min(
    columns.reduce((last, { position }) => Math.max(last, position + 1), 0),
    2 ** 32 - 1,
  );

  return (u: unknown, c: t.Context) => {
    if (typeof u !== "string") {
      return t.failure(u, c);
    }

    const values = u.split(separator, limit);
    const record: Record<string, string | undefined> = {};
    for (const { name, position } of columns) {
      // "".split("") is [], where every other split has a first value
      record[name] = values.length === 0 ? [u][position] : values[position];
    }

    return typeCodec.validate(record, c);
  };
}

/**
 * A codec that splits a string by `separator`, a string or a regular
 * expression, and decodes each field's column with the field's codec. A
 * column past the last is `undefined`. Encode returns the record of encoded
 * fields, not a string: use `codecTypeFromSeparatedValues` to write the
 * string back.
 *
 * The codec's `props` are the fields' codecs, and its `schema` their
 * columns. It throws a `TypeError` naming the field when a position isn't an
 * integer from 0, or a field is named `__proto__`.
 *
 * @example
 * import { NumberFromString } from "io-ts-types";
 * import {
 *   decodeOrUndefined,
 *   TrimmedString,
 *   typeFromSeparatedValues,
 * } from "io-ts-parser-types";
 *
 * const Row = typeFromSeparatedValues(
 *   /\s*;\s+/,
 *   {
 *     name: { position: 0, codec: TrimmedString },
 *     age: { position: 2, codec: NumberFromString },
 *   },
 *   "Row",
 * );
 *
 * assert.deepStrictEqual(decodeOrUndefined(Row, "Ada ; London ; 36"), {
 *   name: "Ada",
 *   age: 36,
 * });
 *
 * @category combinators
 * @since 2.4.0
 */
export function typeFromSeparatedValues<P extends PropsFromSeparatedValues>(
  separator: string | RegExp,
  propsSchema: P,
  name: string,
): TypeCFromSeparatedValues<P> {
  const { schema, props, columns } = columnsOf(
    propsSchema,
    "typeFromSeparatedValues",
  );
  const typeCodec = t.type(props);
  const codec = new t.InterfaceType(
    name,
    typeCodec.is,
    decodeWith(typeCodec, separator, columns),
    typeCodec.encode,
    props,
  );

  return withSchema(codec, schema) as unknown as TypeCFromSeparatedValues<P>;
}

/**
 * A codec that splits a string by `separator` and decodes each field's
 * column, as `typeFromSeparatedValues` does, and encodes back to a string
 * with each encoded value in its column, joined by `separator`. A column no
 * field uses is empty, and so is a `null` or `undefined` value. Encode
 * throws a `RangeError` when a column is so far out that the line is longer
 * than a JavaScript string can hold.
 *
 * Values are written as they are, with no quoting or escaping, and since
 * io-ts encode can't fail, nothing reports a value that contains the
 * separator: it splits into more columns when decoded. So does a value that
 * ends where another copy of a separator that overlaps itself would start,
 * such as `":"` before `"::"`.
 *
 * @example
 * import { NumberFromString } from "io-ts-types";
 * import {
 *   codecTypeFromSeparatedValues,
 *   decodeOrUndefined,
 * } from "io-ts-parser-types";
 * import * as t from "io-ts";
 *
 * const Row = codecTypeFromSeparatedValues(
 *   "|",
 *   {
 *     name: { position: 0, codec: t.string },
 *     age: { position: 2, codec: NumberFromString },
 *   },
 *   "Row",
 * );
 *
 * assert.deepStrictEqual(decodeOrUndefined(Row, "Ada|London|36"), {
 *   name: "Ada",
 *   age: 36,
 * });
 * assert.strictEqual(Row.encode({ name: "Ada", age: 36 }), "Ada||36");
 *
 * @category combinators
 * @since 2.4.0
 */
export function codecTypeFromSeparatedValues<
  P extends PropsFromSeparatedValues,
>(
  separator: string,
  propsSchema: P,
  name: string,
): CodecTypeCFromSeparatedValues<P> {
  const { schema, props, columns } = columnsOf(
    propsSchema,
    "codecTypeFromSeparatedValues",
  );
  const typeCodec = t.type(props);
  const encodeFields = toStringWith(separator, columns);
  const codec = new t.InterfaceType(
    name,
    typeCodec.is,
    decodeWith(typeCodec, separator, columns),
    (a: t.TypeOf<typeof typeCodec>) => encodeFields(typeCodec.encode(a)),
    props,
  );

  return withSchema(
    codec,
    schema,
  ) as unknown as CodecTypeCFromSeparatedValues<P>;
}

function toStringWith(separator: string, columns: readonly Column[]) {
  // the field written in each column, in column order; the last field
  // wins when two share a column. Only the columns written are kept: an
  // array indexed by column would be as long as the last column, and
  // can't hold one from 2^32 - 1
  const byColumn = new Map<number, string>();
  for (const { name, position } of columns) {
    byColumn.set(position, name);
  }
  const written = Array.from(byColumn, ([position, name]) => ({
    position,
    name,
  })).sort((a, b) => a.position - b.position);

  return (fields: Record<string, FieldValue>): string => {
    let line = "";
    let column = 0;
    for (const { position, name } of written) {
      // the columns between are empty: one separator each
      line += separator.repeat(position - column) + String(fields[name] ?? "");
      column = position;
    }
    return line;
  };
}
