// Decode, encode and `is` cost per codec, against the built package: run
// `npm run build` first (`npm run bench` does both). Each row is the median
// of 7 runs, each timing enough calls to take about 50 ms, after a warm-up.
// Compare rows within one run: absolute numbers depend on the machine.
import Decimal from "decimal.js";
import * as t from "io-ts";
import {
  booleanFrom,
  codecTypeFromSeparatedValues,
  codecTypeFromString,
  DecimalFromPercentString,
  decimalFrom,
  floatFrom,
  integerFrom,
  matchPartial,
  nullFrom,
  TrimmedString,
  typeFromRegexp,
  typeFromSeparatedValues,
  typeFromString,
} from "io-ts-parser-types";

const RUNS = 7;
const TARGET_MS = 50;

let sink;

function measure(fn) {
  // warm up, and find how many calls take about TARGET_MS
  let calls = 1;
  for (;;) {
    const start = performance.now();
    for (let i = 0; i < calls; i++) sink = fn();
    const ms = performance.now() - start;
    if (ms >= TARGET_MS / 4) {
      calls = Math.max(1, Math.round((calls * TARGET_MS) / ms));
      break;
    }
    calls *= 4;
  }

  const ns = [];
  for (let run = 0; run < RUNS; run++) {
    const start = performance.now();
    for (let i = 0; i < calls; i++) sink = fn();
    ns.push(((performance.now() - start) * 1e6) / calls);
  }
  ns.sort((a, b) => a - b);
  return ns[Math.floor(RUNS / 2)];
}

function table(title, rows) {
  console.log(`\n${title}`);
  const width = Math.max(...rows.map(([name]) => name.length));
  for (const [name, fn] of rows) {
    const ns = measure(fn);
    console.log(`  ${name.padEnd(width)}  ${ns.toFixed(0).padStart(7)} ns/op`);
  }
}

const integer = integerFrom();
const integerRegexp = integerFrom({ regexp: /qty=(\S+)/ });
const float = floatFrom();
const amount = decimalFrom({ decimals: 2 });
const yesNo = booleanFrom({ true: "Y", false: "N", caseSensitive: false });
const notAvailable = nullFrom({ match: ["", "N/A", "-"] });

// a bank statement line: 8 fields over 60 characters
const statementSchema = {
  date: { position: [0, 8], codec: integerFrom() },
  account: { position: [8, 18], codec: TrimmedString },
  kind: { position: [18, 20], codec: TrimmedString },
  amount: { position: [20, 34], codec: decimalFrom({ decimals: 2 }) },
  currency: { position: [34, 37], codec: TrimmedString },
  cleared: {
    position: [37, 38],
    codec: booleanFrom({ true: "Y", false: "N" }),
  },
  rate: { position: [38, 46], codec: floatFrom() },
  memo: { position: [46, 60], codec: TrimmedString },
};
const statementLine =
  "20240105ACC-0001  CR      1,234.56USDY  1.0825Invoice 42    ";
const statementDecode = typeFromString(statementSchema, "Statement");
const statementCodec = codecTypeFromString(statementSchema, "Statement");
const statement = statementCodec.decode(statementLine).right;

// the same record as comma-separated values
const csvSchema = Object.fromEntries(
  Object.entries(statementSchema).map(([name, { codec }], column) => [
    name,
    { position: column, codec },
  ]),
);
const csvLine = "20240105,ACC-0001,CR,1234.56,USD,Y,1.0825,Invoice 42";
const csvDecode = typeFromSeparatedValues(/\s*,\s*/, csvSchema, "Csv");
const csvCodec = codecTypeFromSeparatedValues(",", csvSchema, "Csv");
const csvRecord = csvCodec.decode(csvLine).right;

const regexpCodec = typeFromRegexp(
  /^(?<date>\d{8}) (?<amount>[\d,.]+) (?<currency>[A-Z]{3})$/,
  t.type({ date: integerFrom(), amount, currency: t.string }),
);

const kind = codecTypeFromString(
  { kind: { position: [0, 1], codec: t.string } },
  "Kind",
);
const records = matchPartial(kind, [
  [
    t.type({ kind: t.literal("H") }),
    codecTypeFromString(
      { batch: { position: [1, 9], codec: TrimmedString } },
      "Header",
    ),
  ],
  [
    t.type({ kind: t.literal("D") }),
    codecTypeFromString(
      {
        account: { position: [1, 11], codec: TrimmedString },
        amount: { position: [11, 25], codec: decimalFrom({ decimals: 2 }) },
      },
      "Detail",
    ),
  ],
]);
const detailLine = "DACC-0001        1,234.56";
const detail = records.decode(detailLine).right;

// the benchmarks below time these records: they must decode
for (const [name, value] of Object.entries({ statement, csvRecord, detail })) {
  if (value === undefined) throw new Error(`${name} did not decode`);
}

table("baselines", [
  ['Number("1234.5")', () => Number("1234.5")],
  ['new Decimal("1234.56")', () => new Decimal("1234.56")],
  ['"1,234,567".replaceAll(",", "")', () => "1,234,567".replaceAll(",", "")],
  ['csv line .split(",")', () => csvLine.split(",")],
  ['" a ".trim()', () => " a ".trim()],
]);

table("decode, numbers", [
  ['integerFrom "1234"', () => integer.decode("1234")],
  ['integerFrom "1,234,567"', () => integer.decode("1,234,567")],
  ['integerFrom with a regexp "qty=12"', () => integerRegexp.decode("qty=12")],
  ['floatFrom "1234.5"', () => float.decode("1234.5")],
  ['floatFrom "-1.5e-3"', () => float.decode("-1.5e-3")],
  ['decimalFrom "1,234.56"', () => amount.decode("1,234.56")],
  [
    'DecimalFromPercentString "58.5%"',
    () => DecimalFromPercentString.decode("58.5%"),
  ],
]);

table("decode, other scalars", [
  ['booleanFrom " y "', () => yesNo.decode(" y ")],
  ['nullFrom "N/A"', () => notAvailable.decode("N/A")],
  ['TrimmedString " a "', () => TrimmedString.decode(" a ")],
]);

table("decode, invalid input", [
  ['integerFrom "12abc"', () => integer.decode("12abc")],
  ['integerFrom with a regexp "qty"', () => integerRegexp.decode("qty")],
  ['floatFrom "abc"', () => float.decode("abc")],
  ['decimalFrom "1.234"', () => amount.decode("1.234")],
  ["decimalFrom, not a string", () => amount.decode(12)],
  ['booleanFrom "x"', () => yesNo.decode("x")],
]);

table("decode, records", [
  ["typeFromString, 8 fields", () => statementDecode.decode(statementLine)],
  ["codecTypeFromString, 8 fields", () => statementCodec.decode(statementLine)],
  [
    "typeFromSeparatedValues, 8 columns, regexp",
    () => csvDecode.decode(csvLine),
  ],
  ["codecTypeFromSeparatedValues, 8 columns", () => csvCodec.decode(csvLine)],
  [
    "typeFromRegexp, 3 groups",
    () => regexpCodec.decode("20240105 1,234.56 USD"),
  ],
  ["matchPartial, 2 cases", () => records.decode(detailLine)],
]);

table("build a codec", [
  ["integerFrom()", () => integerFrom()],
  ["decimalFrom({ decimals: 2 })", () => decimalFrom({ decimals: 2 })],
  [
    "codecTypeFromString, 8 fields",
    () => codecTypeFromString(statementSchema, "S"),
  ],
  [
    "codecTypeFromSeparatedValues, 8 columns",
    () => codecTypeFromSeparatedValues(",", csvSchema, "C"),
  ],
]);

const decimal = new Decimal("1234.56");

table("encode", [
  ["decimalFrom", () => amount.encode(decimal)],
  ["DecimalFromPercentString", () => DecimalFromPercentString.encode(0.585)],
  ["codecTypeFromString, 8 fields", () => statementCodec.encode(statement)],
  ["codecTypeFromSeparatedValues, 8 columns", () => csvCodec.encode(csvRecord)],
  ["matchPartial, 2 cases", () => records.encode(detail)],
]);

table("is", [
  ["integerFrom", () => integer.is(1234)],
  ["decimalFrom", () => amount.is(decimal)],
  ["codecTypeFromString, 8 fields", () => statementCodec.is(statement)],
  ["matchPartial, 2 cases", () => records.is(detail)],
]);

if (sink === undefined) console.log("");
