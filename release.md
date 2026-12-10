io-ts-parser-types 3.0.0 makes the number codecs strict and exact. It fixes codecs that decoded or encoded the wrong value without saying so, ships an ES module build, and documents every export. It has breaking changes: the [upgrade guide](https://github.com/velocityzen/io-ts-parser-types/blob/main/UPGRADING.md) lists each one and what to do about it.

## Breaking

- **Node 22, `fp-ts` 2.16 and `io-ts` 2.2.20 or later.** With an `fp-ts` older than 2.14, every number and positional decode threw.
- **Import from the package root.** Deep imports such as `io-ts-parser-types/build/lib/number` no longer resolve. CommonJS and ES modules are both shipped.
- **The number codecs read the whole field.** `"12abc"`, `"1,5"` and `"1.2.3"` fail instead of decoding to 12, 15 and 1.2. Commas are allowed only between thousands. Integers beyond `Number.MAX_SAFE_INTEGER` fail instead of rounding, and so do `"Infinity"` and numbers too large for a double.
- **`decimalFrom` is exact.** It reads plain notation only: no `NaN`, `Infinity`, exponents or hex. It encodes every digit, so `"0.00000001"` encodes as itself, not `"1e-8"`.
- **Codecs that can't work throw a `TypeError` when you build them.** Each error names the problem. That covers:
  - a `typeFromRegexp` without named groups;
  - a position that isn't `[start, end]` or a column index;
  - a field named `__proto__`, which used to vanish silently;
  - a `booleanFrom` without values;
  - a `decimalFrom` with bad `decimals`.
- **Smaller changes:**
  - `TrimmedString.is` accepts only trimmed strings.
  - `nullFrom` trims its `match` values.
  - The positional codecs' `schema` is read-only.

## New

- `integerFrom`, `floatFrom` and `decimalFrom` take the codec's name as their second argument, like the other codecs.
- An API reference in `docs/`, with a tested example for every export. The README covers every export too, and the tests run its examples.

## Fixed

- `floatFrom().is(1.5)` is `true`. It was `t.Int.is`, so `floatFrom` picked the wrong member in a `t.union`.
- `matchPartial`:
  - its `is` checks the selected case;
  - `MatchPartialC` types more than 15 cases;
  - encode keeps every field in place after an emoji or any other character outside the BMP. Those fields used to move one place left.
- `codecTypeFromSeparatedValues` builds at once whatever its columns. A column in the billions used to hang the build, and some far columns were silently left out of encode.
- `decimalFrom` fails on a number outside the `minE` and `maxE` you give it. It used to decode a too-small number as 0, and report a too-large one as "got NaN" decimal places.
- `typeFromRegexp` keeps the error path, and regexps with the `g` or `y` flag no longer break decoding.
- `DecimalFromPercentString` decodes `"1.1%"` to exactly `0.011`.
- A schema error names the field even when the position isn't an array or a number.
- A number codec's failure carries the input as given, and a regexp whose group didn't match says so.

## Documented

The README and API docs say what the string encoders lose:

- `codecTypeFromString` cuts a value longer than its slot.
- `codecTypeFromSeparatedValues` doesn't escape the separator, so a value that contains it splits into more columns. So does a value that ends where another copy of a self-overlapping separator would start, such as `":"` before `"::"`.

## Faster

- `codecTypeFromString` encodes in time linear in the line: 1,000 fields took 290 µs, now 18 µs.
- The separated-values decoders split a line only as far as the last column they read. Reading 2 columns of a 1,000-column line took 17 µs, now 0.1 µs.
- `codecTypeFromSeparatedValues` encodes about twice as fast.

## Deprecated

- `toLowerCaseIfString`, `mapToLowerCaseIfString` and `trimIfString` were exported by mistake. They will be removed in 4.0.
