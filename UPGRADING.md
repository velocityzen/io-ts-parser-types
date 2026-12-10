# Upgrading from 2.x to 3.0

3.0.0 keeps every export of 2.6.0, so most code compiles and runs as it is. What changed:

- the peer dependencies, Node, and how the package is imported;
- which strings the number codecs accept, and what `decimalFrom` encodes;
- schemas and regexps that can't work now throw when the codec is built;
- three small behaviour changes: `TrimmedString.is`, `nullFrom`'s `match` and the positional codecs' `schema` type.

Each section below says what changed, how to spot affected code and what to write instead. The [changelog](CHANGELOG.md) lists every change, fixes included.

## Checklist

1. Run on Node.js 22 or later, with `fp-ts` 2.16 or later and `io-ts` 2.2.20 or later.
2. Import from `io-ts-parser-types`, not from a path inside the package.
3. Check the number fields you decode: a field with text after the number, or with commas anywhere but between thousands, now fails.
4. If you store or compare what `decimalFrom` encodes, expect every digit and no exponents.
5. Build your codecs once at startup, or in a test, to catch the schemas and regexps that now throw.
6. Replace `toLowerCaseIfString`, `mapToLowerCaseIfString` and `trimIfString` before 4.0.

## Requirements

- **Node.js 22 or later.** 2.x declared no `engines`.
- **fp-ts 2.16 or later.** 2.x asked for 2.13.1, but every decode of the number, fixed-width and separated-values codecs threw below 2.14, which added `Either.flatMap`.
- **io-ts 2.2.20 or later**, as before.

## Imports

The package has an `exports` map, with a CommonJS build and an ES module build. Only the package root is exported:

```ts
// 2.x
import { integerFrom } from "io-ts-parser-types/build/lib/number";

// 3.0
import { integerFrom } from "io-ts-parser-types";
```

## Number codecs read the whole field

`integerFrom`, `floatFrom`, `decimalFrom` and `DecimalFromPercentString` match the whole trimmed field, or the trimmed first group of `regexp`, against one grammar: an optional sign, digits written plainly or grouped in threes by commas, then for `floatFrom` and `decimalFrom` an optional fraction, and for `floatFrom` an optional exponent.

In 2.x, `integerFrom`, `floatFrom` and `DecimalFromPercentString` deleted every comma and read the longest number at the start of the field, so malformed fields decoded to other numbers. They now fail:

| Codec                      | Input                | 2.6.0                       | 3.0.0                     |
| -------------------------- | -------------------- | --------------------------- | ------------------------- |
| `integerFrom()`            | `"12abc"`            | `12`                        | fails                     |
| `integerFrom()`            | `"1e5"`              | `1`                         | fails                     |
| `integerFrom()`            | `"0x1A"`             | `0`                         | fails                     |
| `integerFrom()`            | `"1,5"`              | `15`                        | fails                     |
| `floatFrom()`              | `"1.2.3"`            | `1.2`                       | fails                     |
| `floatFrom()`              | `"1e400"`            | `Infinity`                  | fails                     |
| `DecimalFromPercentString` | `"1,000%"`           | `0.01`                      | `10`                      |
| `DecimalFromPercentString` | `"1.1%"`             | `0.011000000000000001`      | `0.011`                   |
| `integerFrom()`            | `"9007199254740993"` | `9007199254740992`, rounded | fails: not a safe integer |

**To spot it:** look for number fields that carry units, codes or other text next to the number (`"12 kg"`, `"#12"`), or that use a comma as the decimal separator (`"1,5"`).

**What to write instead:** read the number out with `regexp`, whose first capturing group is the number:

```ts
import { floatFrom, integerFrom } from "io-ts-parser-types";

const Weight = floatFrom({ regexp: /([\d.,]+)\s*kg/ });
const Ticket = integerFrom({ regexp: /#(\d+)/ });
```

A decimal comma, as in `"1,5"`, isn't supported: replace it with a point before decoding.

`integerFrom`'s `is` accepts safe integers only, and `floatFrom`'s accepts finite numbers (it was `t.Int.is`, which rejected every non-integer).

## `decimalFrom`

**Decode** reads the same plain notation. `"NaN"`, `"Infinity"`, exponents (`"1.5e1"`) and hexadecimal, binary and octal literals (`"0x1F"`) now fail.

**Encode** writes every digit, in plain notation, with `Decimal#toFixed()`:

| Decoded from                | 2.6.0 encodes            | 3.0.0 encodes               |
| --------------------------- | ------------------------ | --------------------------- |
| `"12345678901234567890.12"` | `"12345678901234567890"` | `"12345678901234567890.12"` |
| `"0.00000001"`              | `"1e-8"`                 | `"0.00000001"`              |
| `"1.50"`                    | `"1.5"`                  | `"1.5"`                     |

**`is`** accepts a finite `Decimal` with at most `decimals` places, from any copy of decimal.js.

**`decimals`** must be a non-negative integer, or `decimalFrom` throws a `TypeError`.

## Codecs that can't work throw when built

These used to build a codec that failed every decode, or decoded garbage. They now throw a `TypeError` when the codec is built, with a message naming the problem:

- `typeFromRegexp` with a regexp that has no named capturing group. Name the groups: `/(?<width>\d+)x(?<height>\d+)/`.
- `typeFromString` and `codecTypeFromString` with a position that isn't `[start, end]` with `0 <= start <= end`, such as `[2]` or `[3, 1]`.
- `typeFromSeparatedValues` and `codecTypeFromSeparatedValues` with a position that isn't an integer from 0, such as `-1` or `1.5`.
- The four positional codecs with a field named `__proto__`. Assigning that name sets an object's prototype, so the field was silently left out, and a field named `length` beside it threw an error naming neither. Rename the field and map it back after decoding.
- `booleanFrom` with options that have neither a `true` nor a `false` value.
- `decimalFrom` with `decimals` that isn't a non-negative integer.

**To spot it:** build your codecs at module load, as most code does, and run your tests.

## Smaller changes

- **`TrimmedString.is`** accepts only trimmed strings. Decode still trims, so this matters only where `is` picks a member of a `t.union` or a `matchPartial` case.
- **`nullFrom`** trims the strings in `match`, as it trims its input: `match: [" N/A "]` now matches `"N/A"`. If you padded `match` values to make them match nothing, remove them.
- **The positional codecs' `schema`** is a frozen copy, read-only in its type. Code that assigned to `codec.schema.x`, or passed it where a mutable `number[]` is expected, needs a copy: `[...codec.schema.x]`.
- **`codec.props`** of a positional codec is typed as the field codecs. It was typed as the schema entries (`{ position, codec }`), which `props` never held at runtime.
- **Failures** of the number codecs carry the input as their `value`. Some carried the trimmed or comma-stripped string.

## Deprecated

`toLowerCaseIfString`, `mapToLowerCaseIfString` and `trimIfString` will be removed in 4.0. They are one-liners:

```ts
const toLowerCaseIfString = (a: unknown) =>
  typeof a === "string" ? a.toLowerCase() : a;
const trimIfString = (a: unknown) => (typeof a === "string" ? a.trim() : a);
const mapToLowerCaseIfString = (as: unknown[]) => as.map(toLowerCaseIfString);
```
