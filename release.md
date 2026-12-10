io-ts-parser-types 3.0.0 makes the number codecs strict and exact, fixes `floatFrom`'s and `matchPartial`'s `is`, ships an ES module build, and documents every export. It has breaking changes: the [upgrade guide](https://github.com/velocityzen/io-ts-parser-types/blob/main/UPGRADING.md) lists each one and what to do about it.

## Breaking

- Node 22, `fp-ts` 2.16 and `io-ts` 2.2.20 or later.
- Import from the package root: deep imports such as `io-ts-parser-types/build/lib/number` no longer resolve. CommonJS and ES modules are both shipped.
- The number codecs read the whole field: `"12abc"`, `"1,5"` and `"1.2.3"` fail instead of decoding to 12, 15 and 1.2. Commas are allowed only between thousands, and integers beyond `Number.MAX_SAFE_INTEGER` fail.
- `decimalFrom` reads plain notation only (no `NaN`, `Infinity`, exponents or hex) and encodes every digit: `"0.00000001"` encodes as itself, not `"1e-8"`.
- Codecs that can't work throw a `TypeError` when built: a `typeFromRegexp` without named groups, a position that isn't `[start, end]` or a column index, a field named `__proto__`, `booleanFrom` without values, `decimalFrom` with bad `decimals`.
- `TrimmedString.is` accepts only trimmed strings, `nullFrom` trims its `match` values, and the positional codecs' `schema` is read-only.

## New

- `integerFrom`, `floatFrom` and `decimalFrom` take the name as their second argument.
- An API reference with a type-checked, tested example for every export, and README examples that the tests run.

## Fixed

- `floatFrom().is(1.5)` is `true`; it was `t.Int.is`.
- `matchPartial`'s `is` checks the selected case, and `MatchPartialC` types more than 15 cases.
- `typeFromRegexp` keeps the error path, and `g` or `y` regexps no longer break decoding.
- `DecimalFromPercentString` decodes `"1.1%"` to exactly `0.011`.

## Faster

- `codecTypeFromString` encodes in time linear in the line; it was quadratic in the number of fields unless their names sorted in position order.
- The separated-values decoders split a line only as far as the last column they read.

## Deprecated

- `toLowerCaseIfString`, `mapToLowerCaseIfString` and `trimIfString`, for removal in 4.0.
