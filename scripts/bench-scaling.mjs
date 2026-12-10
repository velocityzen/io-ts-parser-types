// How time grows with the size of the input, against the built package: run
// `npm run build` first (`npm run bench:scaling` does both). Each size is 10
// times the one before, so for code that is linear in its input each row
// takes about 10 times as long. A row more than 30 times the one before is
// marked, and the script exits with 1: a quadratic loop, or a regular
// expression that backtracks. The number inputs are the near misses that
// make a backtracking pattern retry: long runs of digits and groups, without
// the part that would let them match.
import * as t from "io-ts";
import {
  codecTypeFromSeparatedValues,
  codecTypeFromString,
  decimalFrom,
  floatFrom,
  integerFrom,
  typeFromSeparatedValues,
} from "io-ts-parser-types";

const LIMIT = 30;
let slow = false;

function median(run, times = 5) {
  const ms = [];
  for (let i = 0; i < times; i++) {
    const start = performance.now();
    run();
    ms.push(performance.now() - start);
  }
  ms.sort((a, b) => a - b);
  return ms[Math.floor(times / 2)];
}

function table(title, prepare, sizes = [10, 100, 1_000]) {
  console.log(`\n${title}`);
  let previous;
  for (const n of sizes) {
    const run = prepare(n);
    // enough repetitions that the smallest size takes a measurable time
    const repeat = Math.max(1, Math.round(100_000 / n));
    const ms = median(() => {
      for (let i = 0; i < repeat; i++) run();
    });
    const per = (ms * 1e3) / repeat;
    const ratio = previous === undefined ? undefined : per / previous;
    const flag =
      ratio !== undefined && ratio > LIMIT
        ? "  <- grows faster than the input"
        : "";
    if (flag) slow = true;
    console.log(
      `  n = ${String(n).padStart(6)}  ${per.toFixed(2).padStart(10)} µs/op${ratio === undefined ? "" : `  x${ratio.toFixed(1)}`}${flag}`,
    );
    previous = per;
  }
}

/**
 * n fixed-width text fields of 10 characters, and a line and record for them.
 * The codec writes fields in name order: `reversed` names them against their
 * positions, so that each field is written before the one to its left.
 */
function fixedWidth(n, reversed = false) {
  const schema = {};
  const record = {};
  let line = "";
  for (let i = 0; i < n; i++) {
    const name = `f${String(reversed ? n - i : i).padStart(5, "0")}`;
    schema[name] = { position: [i * 10, i * 10 + 10], codec: t.string };
    record[name] = `value ${i}`.padEnd(10).slice(0, 10);
    line += record[name];
  }
  return { codec: codecTypeFromString(schema, "Wide"), record, line };
}

/** n separated-values columns, a line, and a schema that reads only the first two. */
function columns(n) {
  const schema = {};
  const record = {};
  const cells = [];
  for (let i = 0; i < n; i++) {
    const name = `c${String(i).padStart(5, "0")}`;
    schema[name] = { position: i, codec: t.string };
    record[name] = `value ${i}`;
    cells.push(record[name]);
  }
  const firstTwo = {
    c0: { position: 0, codec: t.string },
    c1: { position: 1, codec: t.string },
  };
  return {
    codec: codecTypeFromSeparatedValues(",", schema, "Wide"),
    firstTwo: codecTypeFromSeparatedValues(",", firstTwo, "FirstTwo"),
    firstTwoRegexp: typeFromSeparatedValues(/\s*,\s*/, firstTwo, "FirstTwo"),
    record,
    line: cells.join(","),
  };
}

table("codecTypeFromString, decode n fields", (n) => {
  const { codec, line } = fixedWidth(n);
  return () => codec.decode(line);
});
table("codecTypeFromString, encode n fields", (n) => {
  const { codec, record } = fixedWidth(n);
  return () => codec.encode(record);
});
table(
  "codecTypeFromString, encode n fields named against their positions",
  (n) => {
    const { codec, record } = fixedWidth(n, true);
    return () => codec.encode(record);
  },
);
table("codecTypeFromSeparatedValues, decode n columns", (n) => {
  const { codec, line } = columns(n);
  return () => codec.decode(line);
});
table("codecTypeFromSeparatedValues, encode n columns", (n) => {
  const { codec, record } = columns(n);
  return () => codec.encode(record);
});
table("codecTypeFromSeparatedValues, read 2 of n columns", (n) => {
  const { firstTwo, line } = columns(n);
  return () => firstTwo.decode(line);
});
table("typeFromSeparatedValues with a regexp, read 2 of n columns", (n) => {
  const { firstTwoRegexp, line } = columns(n);
  return () => firstTwoRegexp.decode(line);
});

const sizes = [100, 1_000, 10_000];
const integer = integerFrom();
const float = floatFrom();
const decimal = decimalFrom({ decimals: 2 });

table(
  "integerFrom, n digits and a letter",
  (n) => {
    const s = `${"1".repeat(n)}x`;
    return () => integer.decode(s);
  },
  sizes,
);
table(
  "integerFrom, n/4 comma groups and a short one",
  (n) => {
    const s = `1${",234".repeat(n / 4)},12`;
    return () => integer.decode(s);
  },
  sizes,
);
table(
  "floatFrom, n digits and an exponent without digits",
  (n) => {
    const s = `${"1".repeat(n)}.5e`;
    return () => float.decode(s);
  },
  sizes,
);
table(
  "floatFrom, n/4 comma groups, then a point and a letter",
  (n) => {
    const s = `1${",234".repeat(n / 4)}.5x`;
    return () => float.decode(s);
  },
  sizes,
);
table(
  "decimalFrom, n digits after the point",
  (n) => {
    const s = `1.${"0".repeat(n)}5`;
    return () => decimal.decode(s);
  },
  sizes,
);

if (slow) {
  console.log(`\nA row took more than ${LIMIT} times the one before.`);
  process.exitCode = 1;
}
