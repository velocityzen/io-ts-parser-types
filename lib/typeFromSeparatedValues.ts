import * as t from "io-ts";
import { FieldValue, fieldsOf, withSchema } from "./helpers.js";

/** The column of each field, counted from 0. */
export type FromSeparatedValuesSchema<P> = Readonly<Record<keyof P, number>>;

export type PropsFromSeparatedValues = Record<
  string,
  {
    position: number;
    codec: t.Mixed;
  }
>;

export type TypeCFromSeparatedValues<P extends PropsFromSeparatedValues> =
  t.InterfaceType<
    { [K in keyof P]: P[K]["codec"] },
    { [K in keyof P]: t.TypeOf<P[K]["codec"]> },
    { [K in keyof P]: t.OutputOf<P[K]["codec"]> }
  > & { readonly schema: FromSeparatedValuesSchema<P> };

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
  const { schema, props, names } = fieldsOf(propsSchema, (name, position) => {
    if (!Number.isSafeInteger(position) || position < 0) {
      throw new TypeError(
        `${fn}: field "${name}" has position ${String(position)}, expected a column index, an integer from 0`,
      );
    }
    return position;
  });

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
  return (u: unknown, c: t.Context) => {
    if (typeof u !== "string") {
      return t.failure(u, c);
    }

    const values = u.split(separator);
    const record: Record<string, string | undefined> = {};
    for (const { name, position } of columns) {
      // "".split("") is [], where every other split has a first value
      record[name] = values.length === 0 ? [u][position] : values[position];
    }

    return typeCodec.validate(record, c);
  };
}

/**
 * A codec that splits a string by `separator` and reads each field from its
 * column. Encode returns the object of encoded fields.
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
 * A codec that splits a string by `separator` and reads each field from its
 * column, and encodes back to a string with each field in its column. A
 * column no field uses is empty. Values are written as they are, so a value
 * that contains the separator splits into more columns.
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
  // wins when two share a column
  const byColumn: (string | undefined)[] = [];
  for (const { name, position } of columns) {
    byColumn[position] = name;
  }
  const names = Array.from(byColumn);

  return (fields: Record<string, FieldValue>): string =>
    names
      .map((name) => (name === undefined ? "" : String(fields[name] ?? "")))
      .join(separator);
}
