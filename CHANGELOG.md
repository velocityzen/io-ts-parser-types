# Changelog

## 3.0.0

This release has breaking changes, listed first. The [upgrade guide](https://github.com/velocityzen/io-ts-parser-types/blob/main/UPGRADING.md) shows what to change in your code.

### Breaking

- `fp-ts` 2.16 or later is a peer dependency (was 2.13.1). Below 2.14, which added `Either.flatMap`, every decode of the number, fixed-width and separated-values codecs threw. `io-ts` stays at 2.2.20 or later.
- Node 22 or later is required.
- The package has an `exports` map, with CommonJS in `build/cjs` and ES modules in `build/esm`. Deep imports such as `io-ts-parser-types/build/lib/number` no longer resolve: import from `io-ts-parser-types`.
- `integerFrom`, `floatFrom` and `DecimalFromPercentString` read the whole field, trimmed. They used to read a prefix after deleting every comma, so a malformed field decoded to another number: `"12abc"` was 12, `"1,5"` was 15, `"1.2.3"` was 1.2 and `"1,000%"` was 0.01, and `integerFrom` read `"1e5"` as 1 and `"0x1A"` as 0. These now fail. Commas are allowed only between groups of three digits.
- `integerFrom` fails on integers beyond `Number.MAX_SAFE_INTEGER` instead of rounding them, and its `is` accepts safe integers only.
- `floatFrom` and `DecimalFromPercentString` fail on `"Infinity"` and on numbers that overflow to it, such as `"1e400"`.
- `decimalFrom` reads plain decimal notation only. It used to decode `"NaN"`, `"Infinity"`, exponents and hexadecimal, binary and octal literals: `decimalFrom({ decimals: 2 })` decoded `"0x1F"` as 31 and `"1.5e1"` as 15.
- `decimalFrom` encodes every digit, in plain notation (`toFixed()`). It used to round to the precision, 20 significant digits by default, and write exponents: `"12345678901234567890.12"` encoded as `"12345678901234567890"`, and `"0.00000001"` as `"1e-8"`.
- `decimalFrom` throws a `TypeError` when `decimals` isn't a non-negative integer. `NaN` or a negative number used to make every decode pass or every decode fail.
- `typeFromRegexp` throws a `TypeError` when its regexp has no named capturing group. Every decode used to fail instead.
- `typeFromString`, `codecTypeFromString`, `typeFromSeparatedValues` and `codecTypeFromSeparatedValues` throw a `TypeError` naming the field when a position can't work: `[2]`, `[3, 1]`, `-1`, `1.5`, `null` or `"1"`. Such a schema used to decode garbage, or throw an error that named no field. They also throw for a field named `__proto__`: assigning that name sets an object's prototype, so the field was silently left out.
- The positional codecs' `schema` is a frozen copy, read-only in its type: `Readonly<Record<keyof P, readonly number[]>>` for fixed-width and `Readonly<Record<keyof P, number>>` for separated values.
- `TrimmedString.is` accepts only strings that are already trimmed, the values decode returns. `TrimmedString.is(" a ")` was `true`.
- `nullFrom` trims the strings in `match` as it trims its input. `match: [" N/A "]` used to match nothing.
- `booleanFrom` throws a `TypeError` when its options have neither a `true` nor a `false` value.

### Added

- `integerFrom`, `floatFrom` and `decimalFrom` take the codec's name as their second argument, like the other codecs. `options.name` still works.
- A native ES module build.
- An API reference, generated into `docs/` by `npm run docs` with [fp-ts-docs](https://github.com/velocityzen/fp-ts-docs). Every export is documented, and its examples are type-checked and run in CI.
- The README covers every export, and its examples are type-checked and run by the tests.
- `npm run bench`, a benchmark of decode, encode and `is` for every codec, and `npm run bench:scaling`, which checks that time grows no faster than the input.

### Deprecated

- `toLowerCaseIfString`, `mapToLowerCaseIfString` and `trimIfString` are internal helpers that were exported by mistake. They will be removed in 4.0.

### Fixed

- `floatFrom`'s `is` accepts the floats it decodes. It was `t.Int.is`, so `floatFrom().is(1.5)` was `false`, and a `floatFrom` codec in a `t.union` or a `matchPartial` case picked the wrong member.
- `matchPartial`'s `is` checks the selected case's codec as well as `match`. It accepted values that decode never returns.
- `matchPartial` encodes a line with a character outside the BMP, such as an emoji, in place. It overlaid the strings by code point, while positions count UTF-16 code units, so every field after such a character moved one place left and decoded back wrong.
- `codecTypeFromSeparatedValues` keeps only the columns it writes. It built an array as long as the last column, so a column of 2³² − 2 took minutes to build or threw `RangeError: Invalid array length`, and a column from 2³² − 1 on, which an array can't index, was silently left out of encode. A line too long for a string now throws a `RangeError` on encode.
- `decimalFrom` fails on a number outside the `minE` and `maxE` it is given. decimal.js reads such a number as 0 or Infinity, so with `minE: -3`, `"0.0001"` decoded to 0, and with `maxE: 3`, `"12345"` failed with "expected at most 2 decimal places, got NaN".
- The README and the `codecTypeFromSeparatedValues` docs give the whole condition for a record to come back from its line: no value contains the separator, and, with a separator that overlaps itself such as `"::"`, none ends where another copy would start, such as `":"`. They said only the first.
- `MatchPartialC` types every case. It typed only the first 15, through 500 lines of conditional types keyed on a misspelt `lenght`.
- The positional codecs' `props` are typed as the field codecs, as they are at runtime. They were typed as the schema entries, so `codec.props.x.position` type-checked and was `undefined`.
- `typeFromRegexp` reports a failure inside its codec with the full path, such as `field/prop`. It used to start a new context.
- `typeFromRegexp` and the number codecs' `regexp` option ignore the `g` and `y` flags. With `y`, decoding the same input twice failed the second time; with `g`, `typeFromRegexp` failed on every input.
- A number codec whose regexp's first group took no part in the match says so, rather than "no capturing group present in the regular expression".
- `DecimalFromPercentString` moves the decimal point instead of dividing by 100, so `"1.1%"` decodes to `0.011` and not `0.011000000000000001`. Spaces before the `%` are allowed.
- The package no longer ships `.tool-versions`.

### Changed

- Every number codec failure carries the input as its `value`. Some carried the trimmed or comma-stripped string.
- The positional codecs work out their fields once, when they are built, instead of on every decode and encode.
- The README and JSDoc state what the string encoders lose: `codecTypeFromString` cuts a value longer than its slot, and `codecTypeFromSeparatedValues` doesn't escape the separator.
- `codecTypeFromString` encodes in time linear in the line. It used to copy the line for each field, unless the fields' names sorted in position order: 1,000 fields took 290 µs, now 18 µs, and an 8-field line 460 ns, now 260 ns.
- The separated-values decoders split a line only as far as the last column they read. Reading 2 columns of a 1,000-column line took 17 µs, now 0.1 µs.

## 2.6.0 and earlier

See the [tags on GitHub](https://github.com/velocityzen/io-ts-parser-types/tags).
