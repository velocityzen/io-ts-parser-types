# io-ts-parser-types

[![NPM Version](https://img.shields.io/npm/v/io-ts-parser-types.svg?style=flat-square)](https://www.npmjs.com/package/io-ts-parser-types)
[![NPM Downloads](https://img.shields.io/npm/dt/io-ts-parser-types.svg?style=flat-square)](https://www.npmjs.com/package/io-ts-parser-types)

[io-ts](https://github.com/gcanti/io-ts) codecs for data that arrives as text: numbers, booleans and nulls the way spreadsheets, CSV exports and older systems write them, and records read from fixed-width lines, separated values and regular expression matches.

## Install

```bash
npm i io-ts-parser-types
```

[`fp-ts`](https://github.com/gcanti/fp-ts) 2.16 or later and [`io-ts`](https://github.com/gcanti/io-ts) 2.2.20 or later are peer dependencies. It runs on Node.js 22 or later, as a CommonJS or an ES module.

Upgrading from 2.x? [UPGRADING.md](UPGRADING.md) lists what changed in 3.0 and what to do about it.

## Example

```ts
import assert from "node:assert/strict";
import {
  booleanFrom,
  codecTypeFromString,
  decimalFrom,
  integerFrom,
  TrimmedString,
} from "io-ts-parser-types";

// a fixed-width line: id, name, price and whether it's for sale
const Product = codecTypeFromString(
  {
    id: { position: [0, 4], codec: integerFrom() },
    name: { position: [4, 14], codec: TrimmedString },
    price: { position: [14, 22], codec: decimalFrom({ decimals: 2 }) },
    forSale: {
      position: [22, 23],
      codec: booleanFrom({ true: "Y", false: "N" }),
    },
  },
  "Product",
);

const product = Product.decode("  42Widget    1,299.00Y");
assert.ok(product._tag === "Right");
assert.equal(product.right.id, 42);
assert.equal(product.right.name, "Widget");
assert.equal(product.right.price.toFixed(2), "1299.00");
assert.equal(product.right.forSale, true);
```

Every codec is an io-ts `Type`: decode returns an `Either`, and failures report through io-ts reporters such as `PathReporter`, with the input as each error's `value`. The examples use `decodeOrUndefined`, which returns the value or `undefined`.

## Numbers

| Codec                          | Decodes                                                                             | `is` accepts                                   | Encode returns            |
| ------------------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------- |
| `integerFrom(options?, name?)` | a string to an integer that a number holds exactly (a safe integer)                 | safe integers                                  | the number                |
| `floatFrom(options?, name?)`   | a string to a finite number, with an optional fraction and exponent                 | finite numbers                                 | the number                |
| `decimalFrom(options, name?)`  | a string to a decimal.js `Decimal`, exactly, with at most `options.decimals` places | finite decimals with at most `decimals` places | a string with every digit |
| `DecimalFromPercentString`     | a percentage to a fraction: `"58%"` to `0.58`                                       | finite numbers                                 | the number                |
| `ZeroFromNull`                 | `null` to `0`, and nothing else                                                     | numbers                                        | the number                |

The string, trimmed, must be the whole number: an optional sign, then digits written plainly (`1234`) or grouped in threes by commas (`1,234`). `floatFrom` and `decimalFrom` take a fraction (`1.5`, `1.`, `.5`), and `floatFrom` an exponent too (`1e3`). Anything else fails, `"12px"` and `"1,23"` included.

The options of `integerFrom`, `floatFrom` and `decimalFrom`:

- `regexp`: read the number from the first capturing group of this regular expression instead of from the whole string. Its `g` and `y` flags are ignored.
- `name`: the codec's name. The second argument, when given, wins.
- `decimals` (`decimalFrom` only, required): the most digits allowed after the point.
- `decimalFrom` also takes decimal.js's [configuration](https://mikemcl.github.io/decimal.js/#constructor-properties), such as `precision` and `rounding`, for the decimals it decodes. A number outside `minE` and `maxE`, which decimal.js would read as 0 or Infinity, fails.

```ts
import assert from "node:assert/strict";
import { PathReporter } from "io-ts/lib/PathReporter.js";
import { decodeOrUndefined, floatFrom, integerFrom } from "io-ts-parser-types";

const Integer = integerFrom();
assert.equal(decodeOrUndefined(Integer, " 1,024 "), 1024);
assert.equal(decodeOrUndefined(Integer, "12px"), undefined);
assert.deepEqual(PathReporter.report(Integer.decode("1.5")), [
  "cannot parse to an integer",
]);

const Float = floatFrom();
assert.equal(decodeOrUndefined(Float, "-1.5e3"), -1500);

// the number in the first group
const Weight = floatFrom({ regexp: /([\d.,]+)\s*kg/ }, "Weight");
assert.equal(decodeOrUndefined(Weight, "net 1,250.5 kg"), 1250.5);
```

`decimalFrom` keeps every digit, which a float can't:

```ts
import assert from "node:assert/strict";
import { Decimal, decimalFrom, decodeOrUndefined } from "io-ts-parser-types";

const Price = decimalFrom({ decimals: 2 });
const price = decodeOrUndefined(Price, "1,234.50");
assert.ok(price instanceof Decimal);
assert.equal(price.toFixed(2), "1234.50");
assert.equal(Price.encode(price.plus("0.01")), "1234.51");

// more places than allowed
assert.equal(decodeOrUndefined(Price, "0.125"), undefined);
```

`Decimal` is decimal.js's class, re-exported so that your code and the codecs share one copy.

`DecimalFromPercentString` and `ZeroFromNull` encode one way: they return the number, not `"58%"` or `null`.

```ts
import assert from "node:assert/strict";
import * as t from "io-ts";
import {
  DecimalFromPercentString,
  decodeOrUndefined,
  ZeroFromNull,
} from "io-ts-parser-types";

assert.equal(decodeOrUndefined(DecimalFromPercentString, "12.5 %"), 0.125);
assert.equal(DecimalFromPercentString.encode(0.125), 0.125);

// a count that a source leaves null when it's zero
const Count = t.union([t.number, ZeroFromNull]);
assert.equal(decodeOrUndefined(Count, null), 0);
assert.equal(decodeOrUndefined(Count, 3), 3);
```

## Booleans and nulls

`booleanFrom(options, name?)` decodes the values a source uses for true and false; `nullFrom(options, name?)` decodes the values it uses for "nothing". Both trim strings before they compare them with `===`, and lower-case them too when `caseSensitive` is `false`. Their encode returns the boolean or `null`: neither writes the source's values back.

`booleanFrom` options:

- `true`, `false`: the values that mean `true` and `false`. Give one or both. With both, decode accepts those two only; with one, anything else is the other boolean.
- `strict`: with one value, fail on anything else instead. Default `false`.
- `caseSensitive`: default `true`.

`nullFrom` options:

- `match`: the values that decode to `null`, besides `null` and `undefined`.
- `caseSensitive`: default `true`.

```ts
import assert from "node:assert/strict";
import { booleanFrom, decodeOrUndefined, nullFrom } from "io-ts-parser-types";

const YesNo = booleanFrom({ true: "yes", false: "no", caseSensitive: false });
assert.equal(decodeOrUndefined(YesNo, " Yes "), true);
assert.equal(decodeOrUndefined(YesNo, "maybe"), undefined);

// with one value, anything else is the other boolean...
const Ticked = booleanFrom({ true: "x" });
assert.equal(decodeOrUndefined(Ticked, ""), false);
// ...unless strict
const OnlyX = booleanFrom({ true: "x", strict: true });
assert.equal(decodeOrUndefined(OnlyX, ""), undefined);

const Missing = nullFrom({ match: ["", "N/A", "-"] });
assert.equal(decodeOrUndefined(Missing, " N/A "), null);
assert.equal(decodeOrUndefined(Missing, undefined), null);
assert.equal(decodeOrUndefined(Missing, "0"), undefined);
```

## Strings

`TrimmedString` decodes a string and trims it, and fails on anything else. Its `is` accepts only strings that are already trimmed.

```ts
import assert from "node:assert/strict";
import { decodeOrUndefined, TrimmedString } from "io-ts-parser-types";

assert.equal(decodeOrUndefined(TrimmedString, "  a b "), "a b");
assert.equal(TrimmedString.is(" a "), false);
```

## Records from strings

### Fixed-width: `typeFromString` and `codecTypeFromString`

`typeFromString(schema, name)` reads each field from its `[start, end]` slice of a string, the arguments of `String.prototype.substring`, and decodes it with the field's codec. A slice past the end of the string is `""`. Its encode returns the record of encoded fields. `codecTypeFromString(schema, name)` reads the same way and encodes back to the string: numbers right-aligned in their slices, everything else left-aligned, padded with spaces.

```ts
import assert from "node:assert/strict";
import { BooleanFromString, NumberFromString } from "io-ts-types";
import {
  codecTypeFromString,
  decodeOrUndefined,
  typeFromString,
} from "io-ts-parser-types";

const schema = {
  id: { position: [1, 2], codec: NumberFromString },
  active: { position: [5, 9], codec: BooleanFromString },
};
const Fields = typeFromString(schema, "Fields");
const Line = codecTypeFromString(schema, "Line");

assert.deepEqual(decodeOrUndefined(Fields, "12345true78"), {
  id: 2,
  active: true,
});
assert.deepEqual(decodeOrUndefined(Line, "12345true78"), {
  id: 2,
  active: true,
});

assert.deepEqual(Fields.encode({ id: 2, active: true }), {
  id: "2",
  active: "true",
});
assert.equal(Line.encode({ id: 2, active: true }), " 2   true");

// the codecs keep the schema
assert.equal(Line.props.id, NumberFromString);
assert.deepEqual(Line.schema, { id: [1, 2], active: [5, 9] });
```

**What fits a slot.** `codecTypeFromString` cuts a value longer than its slice to fit, and io-ts `encode` can't fail, so nothing tells you: `{ a: 12 }` with `position: [0, 1]` encodes as `"1"`, which decodes as `1`. Make each slice as wide as the longest value it holds.

A position that isn't `[start, end]` with `0 <= start <= end`, or a field named `__proto__` (assigning it sets an object's prototype, so the field would vanish), throws a `TypeError` naming the field when the codec is built.

### Separated values: `typeFromSeparatedValues` and `codecTypeFromSeparatedValues`

`typeFromSeparatedValues(separator, schema, name)` splits a string by `separator`, a string or a regular expression, and decodes each field's column, counted from 0. A column past the last is `undefined`. Its encode returns the record of encoded fields. `codecTypeFromSeparatedValues(separator, schema, name)`, whose separator is a string, encodes back to the string, leaving the columns no field uses empty. Its encode throws a `RangeError` when a column is so far out that the line is longer than a JavaScript string can hold.

```ts
import assert from "node:assert/strict";
import * as t from "io-ts";
import { NumberFromString } from "io-ts-types";
import {
  codecTypeFromSeparatedValues,
  decodeOrUndefined,
  TrimmedString,
  typeFromSeparatedValues,
} from "io-ts-parser-types";

const Loose = typeFromSeparatedValues(
  /\s*;\s*/,
  {
    name: { position: 0, codec: TrimmedString },
    age: { position: 2, codec: NumberFromString },
  },
  "Loose",
);
assert.deepEqual(decodeOrUndefined(Loose, "Ada ; London;36"), {
  name: "Ada",
  age: 36,
});

const Row = codecTypeFromSeparatedValues(
  "|",
  {
    name: { position: 0, codec: t.string },
    age: { position: 2, codec: NumberFromString },
  },
  "Row",
);
assert.deepEqual(decodeOrUndefined(Row, "Ada|London|36"), {
  name: "Ada",
  age: 36,
});
assert.equal(Row.encode({ name: "Ada", age: 36 }), "Ada||36");
```

**Values must not contain the separator.** `codecTypeFromSeparatedValues` writes values as they are, with no quoting or escaping, and io-ts `encode` can't fail. A value that contains the separator splits into more columns: with `"|"`, `{ a: "x|y", b: "z" }` encodes as `"x|y|z"`, which decodes as `{ a: "x", b: "y" }`. A separator that overlaps itself, such as `"::"` or `"aba"`, also splits a value that ends where another copy of it would start, `":"` for `"::"` and `"ab"` for `"aba"`: with `"::"`, `{ a: ":", b: "z" }` encodes as `":::z"`, which decodes as `{ a: "", b: ":z" }`. An empty separator splits every value into its characters. A column no field uses is left empty.

A position that isn't an integer from 0, or a field named `__proto__`, throws a `TypeError` naming the field when the codec is built.

### Regular expressions: `typeFromRegexp`

`typeFromRegexp(regexp, codec, name?)` matches a string with `regexp` and decodes the record of its named capturing groups with `codec`. Its `is` and encode are `codec`'s. The `g` and `y` flags are ignored, so one decode doesn't affect the next, and a regexp without a named group throws a `TypeError`.

```ts
import assert from "node:assert/strict";
import * as t from "io-ts";
import { NumberFromString } from "io-ts-types";
import { decodeOrUndefined, typeFromRegexp } from "io-ts-parser-types";

const Size = typeFromRegexp(
  /^(?<width>\d+)x(?<height>\d+)$/,
  t.type({ width: NumberFromString, height: NumberFromString }),
);

assert.deepEqual(decodeOrUndefined(Size, "640x480"), {
  width: 640,
  height: 480,
});
assert.equal(decodeOrUndefined(Size, "640 by 480"), undefined);
```

### Records that depend on a field: `matchPartial`

`matchPartial(match, cases, name?)` decodes the input with `match`, picks the first case whose selector accepts the result, and decodes the same input with that case's codec. It returns both results merged: records are spread, and strings are overlaid, the case's characters over the match's spaces, place by place in UTF-16 code units as positions count them. Each case is a `[selector, codec]` pair; decode fails with `does not match any case` when no selector accepts the value.

```ts
import assert from "node:assert/strict";
import * as t from "io-ts";
import {
  codecTypeFromString,
  decodeOrUndefined,
  integerFrom,
  matchPartial,
} from "io-ts-parser-types";

// the first character says what the rest of the line holds
const kind = codecTypeFromString(
  { kind: { position: [0, 1], codec: t.string } },
  "Kind",
);
const amount = codecTypeFromString(
  { amount: { position: [1, 6], codec: integerFrom() } },
  "Amount",
);
const note = codecTypeFromString(
  { note: { position: [1, 9], codec: t.string } },
  "Note",
);
const Line = matchPartial(kind, [
  [t.type({ kind: t.literal("A") }), amount],
  [t.type({ kind: t.literal("N") }), note],
]);

assert.deepEqual(decodeOrUndefined(Line, "A  125"), { kind: "A", amount: 125 });
assert.deepEqual(decodeOrUndefined(Line, "Nhello"), {
  kind: "N",
  note: "hello",
});
assert.equal(decodeOrUndefined(Line, "X"), undefined);
assert.equal(Line.encode({ kind: "A", amount: 125 }), "A  125");
```

## Helpers

- `decodeOrUndefined(codec, value)`: the decoded value, or `undefined` when decoding fails.
- `decodeEncodeOrUndefined(codec, value)`: decodes and encodes again, which puts the input in the codec's output form; `undefined` when decoding fails.

```ts
import assert from "node:assert/strict";
import { decimalFrom, decodeEncodeOrUndefined } from "io-ts-parser-types";

const Amount = decimalFrom({ decimals: 2 });
assert.equal(decodeEncodeOrUndefined(Amount, " 1,234.50 "), "1234.5");
assert.equal(decodeEncodeOrUndefined(Amount, "1.234"), undefined);
```

`toLowerCaseIfString`, `mapToLowerCaseIfString` and `trimIfString` are internal helpers exported by mistake. They are deprecated and will be removed in 4.0.

## Performance

Build a codec once and reuse it: `decimalFrom` and the record codecs do their setup when they are built, about 1 µs, and none of it again on decode.

On Node 26, a number codec decodes in 25 to 75 ns, about what `Number` and a regular expression take, and `booleanFrom`, `nullFrom` and `TrimmedString` in about 10 ns. `decimalFrom` takes about 220 ns, most of it decimal.js's constructor. A record codec costs what its fields' codecs cost, plus about 300 ns for 8 fields: an 8-field fixed-width or comma-separated line decodes in about 0.6 µs and encodes in 0.2 to 0.3 µs.

Time grows in proportion to the input: the length of a number, the width of a line and the number of fields. The number grammar can't backtrack, so a long near miss fails as fast as it is read. The separated-values decoders split a line only as far as the last column they read, so a wide line costs no more than a narrow one.

`npm run bench` times decode, encode and `is` for every codec; `npm run bench:scaling` checks that time grows no faster than the input, and `npm run bench:memory` that a call leaves nothing on the heap. Both fail when it does.

## API reference

`npm run docs` generates an API reference into `docs/` from the JSDoc in `lib/`, with an example for every codec. [fp-ts-docs](https://github.com/velocityzen/fp-ts-docs) type-checks and runs the examples, and the tests type-check and run the ones in this README.

## License

[MIT](LICENSE)
