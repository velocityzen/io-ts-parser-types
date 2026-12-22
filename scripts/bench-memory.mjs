// Checks that codecs keep nothing on the heap once a call has returned, against
// the built package: `npm run bench:memory` builds it first.
//
//   npm run bench:memory -- [--filter <regex>]
//
// --filter  only cases whose "group, name" matches
//
// Each case runs in batches, with a full garbage collection after each one,
// and the table shows how many bytes the heap keeps per call: the slope of the
// heap's size over the batches. Every call gets an input of its own, so a
// cache that grows with what was decoded shows up too. A case that keeps a
// little more than LIMIT bytes per call is measured again over more batches,
// which shrinks noise but not a leak.
//
// It runs without V8's optimizing compilers. The code they compile can hold
// on to old values and drop them later, and that drop can hide a leak. What a
// codec keeps doesn't depend on them.
//
// Exits with 1 if a case leaks, and with 2 if nothing can be said: a leak
// planted on purpose went unseen, a case didn't give the result it should, or
// there is no garbage collector to call.
import { setImmediate as nextTurn } from "node:timers/promises";
import { parseArgs } from "node:util";
import * as t from "io-ts";
import {
  booleanFrom,
  codecTypeFromSeparatedValues,
  codecTypeFromString,
  Decimal,
  DecimalFromPercentString,
  decimalFrom,
  decodeEncodeOrUndefined,
  decodeOrUndefined,
  floatFrom,
  integerFrom,
  mapToLowerCaseIfString,
  matchPartial,
  nullFrom,
  TrimmedString,
  typeFromRegexp,
  typeFromSeparatedValues,
  typeFromString,
  ZeroFromNull,
} from "io-ts-parser-types";

const { values: args } = parseArgs({
  options: {
    filter: { type: "string" },
  },
});

const gc = globalThis.gc;
if (!gc) {
  console.error("run with --expose-gc, as `npm run bench:memory` does");
  process.exit(2);
}

/** Bytes per call. The smallest leak, one array slot per call, is 8. */
const LIMIT = 4;
const BATCHES = 8;
const CALLS = 1_000;
/** How many batches a case is measured over again. */
const RECHECK_BATCHES = 40;
/** Bytes per call that are far beyond noise, and need no second measurement. */
const OBVIOUS = 100;

// ---------------------------------------------------------------------------
// codecs, and the nth input of each

const isRight = (result) => result._tag === "Right";
const isLeft = (result) => result._tag === "Left";

const digits = (n) => String(10_000_000 + n);
const decimal = (n) => `${digits(n)}.25`;

const integer = integerFrom();
const amount = decimalFrom({ decimals: 2 });
const yesNo = booleanFrom({ true: "Y", false: "N", caseSensitive: false });
const notAvailable = nullFrom({ match: ["", "N/A", "-"] });

/** fields with the codec and the width each has in a fixed-width line */
const fields = {
  id: [integer, 8],
  account: [TrimmedString, 14],
  amount: [amount, 14],
  cleared: [yesNo, 1],
  rate: [floatFrom(), 14],
};
const values = (n) => [
  digits(n),
  `ACC-${digits(n)}`,
  decimal(n),
  "Y",
  decimal(n),
];

let end = 0;
const lineSchema = Object.fromEntries(
  Object.entries(fields).map(([name, [codec, width]]) => [
    name,
    { position: [end, (end += width)], codec },
  ]),
);
const widths = Object.values(fields).map(([, width]) => width);
const line = (n) =>
  values(n)
    .map((value, i) => value.padEnd(widths[i]))
    .join("");

const columnSchema = Object.fromEntries(
  Object.entries(fields).map(([name, [codec]], position) => [
    name,
    { position, codec },
  ]),
);
const csv = (n) => values(n).join(",");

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
      { amount: { position: [1, 15], codec: amount } },
      "Detail",
    ),
  ],
]);

const codecs = {
  integerFrom: [integer, digits],
  "integerFrom with a regexp": [
    integerFrom({ regexp: /qty=(\S+)/ }),
    (n) => `qty=${digits(n)}`,
  ],
  floatFrom: [floatFrom(), decimal],
  decimalFrom: [amount, decimal],
  DecimalFromPercentString: [DecimalFromPercentString, (n) => `${decimal(n)}%`],
  ZeroFromNull: [ZeroFromNull, () => null],
  booleanFrom: [yesNo, (n) => (n % 2 === 0 ? " y " : " N ")],
  nullFrom: [notAvailable, () => "N/A"],
  TrimmedString: [TrimmedString, (n) => ` ${digits(n)} `],
  typeFromRegexp: [
    typeFromRegexp(
      /^(?<id>\d+) (?<amount>[\d.]+) (?<currency>[A-Z]{3})$/,
      t.type({ id: integer, amount, currency: t.string }),
    ),
    (n) => `${digits(n)} ${decimal(n)} USD`,
  ],
  typeFromString: [typeFromString(lineSchema, "Line"), line],
  codecTypeFromString: [codecTypeFromString(lineSchema, "Line"), line],
  typeFromSeparatedValues: [
    typeFromSeparatedValues(/\s*,\s*/, columnSchema, "Csv"),
    csv,
  ],
  codecTypeFromSeparatedValues: [
    codecTypeFromSeparatedValues(",", columnSchema, "Csv"),
    csv,
  ],
  matchPartial: [records, (n) => `D${decimal(n).padEnd(14)}`],
};

/** The same case for every codec. */
const each = (run) =>
  Object.fromEntries(
    Object.entries(codecs).map(([name, [codec, input]]) => [
      name,
      (n) => run(codec, input, n),
    ]),
  );

// ---------------------------------------------------------------------------
// cases

/** What `input` decodes to. */
const decoded = (codec, input) => {
  const result = codec.decode(input);
  if (isLeft(result)) {
    throw new Error(`${codec.name} did not decode ${JSON.stringify(input)}`);
  }
  return result.right;
};

const groups = [
  {
    title: "decode",
    gives: isRight,
    cases: each((codec, input, n) => codec.decode(input(n))),
  },
  {
    title: "decode, not a string",
    gives: isLeft,
    // the input is new too: an error holds on to it
    cases: each((codec, _, n) => codec.decode({ invalid: n })),
  },
  {
    title: "decode, a string that doesn't parse",
    gives: isLeft,
    cases: Object.fromEntries(
      Object.entries(each((codec, _, n) => codec.decode(`x${n}`))).filter(
        // any string is a TrimmedString
        ([name]) => name !== "TrimmedString",
      ),
    ),
  },
  {
    title: "encode",
    gives: (result) => result !== undefined,
    cases: each((codec, input, n) => codec.encode(decoded(codec, input(n)))),
  },
  {
    title: "is",
    gives: (result) => result === true,
    cases: each((codec, input, n) => codec.is(decoded(codec, input(n)))),
  },
  {
    title: "build a codec, then decode once",
    gives: isRight,
    cases: {
      integerFrom: (n) => integerFrom().decode(digits(n)),
      "integerFrom with a regexp": (n) =>
        integerFrom({ regexp: /qty=(\S+)/ }).decode(`qty=${digits(n)}`),
      floatFrom: (n) => floatFrom().decode(decimal(n)),
      decimalFrom: (n) => decimalFrom({ decimals: 2 }).decode(decimal(n)),
      booleanFrom: () => booleanFrom({ true: "Y", false: "N" }).decode("Y"),
      nullFrom: () => nullFrom({ match: ["N/A"] }).decode("N/A"),
      codecTypeFromString: (n) =>
        codecTypeFromString(lineSchema, "Line").decode(line(n)),
      codecTypeFromSeparatedValues: (n) =>
        codecTypeFromSeparatedValues(",", columnSchema, "Csv").decode(csv(n)),
    },
  },
  {
    title: "helpers",
    gives: (result) => result !== undefined,
    cases: {
      decodeOrUndefined: (n) => decodeOrUndefined(amount, decimal(n)),
      decodeEncodeOrUndefined: (n) =>
        decodeEncodeOrUndefined(amount, decimal(n)),
      mapToLowerCaseIfString: (n) => mapToLowerCaseIfString([`A${n}`, n]),
      "new Decimal": (n) => new Decimal(decimal(n)),
    },
  },
];

// ---------------------------------------------------------------------------
// harness

/** The heap's size once everything that can be collected is. */
async function heapUsed() {
  await nextTurn();
  gc();
  return process.memoryUsage().heapUsed;
}

/**
 * The median of the slopes between every two points, which one jump of the
 * heap, from a table that grows for example, moves less than it moves a mean.
 */
function slope(sizes) {
  const slopes = [];
  for (let i = 0; i < sizes.length; i++) {
    for (let j = i + 1; j < sizes.length; j++) {
      slopes.push((sizes[j] - sizes[i]) / (j - i));
    }
  }
  slopes.sort((a, b) => a - b);
  return slopes[Math.floor(slopes.length / 2)];
}

/** Counts up over all the calls of a case, so that no input comes twice. */
let call = 0;

/** How many bytes the heap keeps per call of `run`. */
async function keptPerCall(run, batches) {
  // allocated up front, so that measuring doesn't grow the heap
  const sizes = new Float64Array(batches);
  // the first batches fill V8's caches, and those of the libraries
  for (let batch = -2; batch < batches; batch++) {
    for (let i = 0; i < CALLS; i++) {
      run(call++);
    }
    const size = await heapUsed();
    if (batch >= 0) {
      sizes[batch] = size;
    }
  }
  return slope(sizes) / CALLS;
}

/**
 * `keptPerCall`, measured again if it is over the limit but could be noise. A
 * big leak is not, and many batches of it could fill the heap.
 */
async function check(run) {
  call = 0;
  const kept = await keptPerCall(run, BATCHES);
  return kept > LIMIT && kept < OBVIOUS
    ? keptPerCall(run, RECHECK_BATCHES)
    : kept;
}

// A check that can't fail shows nothing, so first it has to find the smallest
// leak there is: one number per call, in an array that is never emptied.
const leaked = [];
const control = await check(() => {
  leaked.push(1);
});
if (control <= LIMIT) {
  console.error(
    `a planted leak of 8 B per call measured ${control.toFixed(1)} B: ` +
      "this check can't be trusted here",
  );
  process.exit(2);
}
leaked.length = 0;

const filter = args.filter ? new RegExp(args.filter, "i") : undefined;
const nameWidth = Math.max(
  ...groups.flatMap(({ cases }) => Object.keys(cases).map((s) => s.length)),
);
// adding 0 turns -0 into 0
const show = (bytes) => (Math.round(bytes * 10) / 10 + 0).toFixed(1);

console.log(
  `bytes kept per call, limit ${LIMIT} ` +
    `(planted leak of 8: ${control.toFixed(1)})`,
);

let measured = 0;
const leaks = [];
for (const { title, gives, cases } of groups) {
  const chosen = Object.entries(cases).filter(
    ([name]) => !filter || filter.test(`${title}, ${name}`),
  );
  if (chosen.length > 0) {
    console.log(`\n${title}`);
  }
  for (const [name, run] of chosen) {
    const result = run(0);
    if (!gives(result)) {
      console.error(`${title}, ${name} gave ${JSON.stringify(result)}`);
      process.exit(2);
    }

    const kept = await check(run);
    measured += 1;
    console.log(`  ${name.padEnd(nameWidth)}  ${show(kept).padStart(7)}`);
    if (kept > LIMIT) {
      leaks.push(`${title}, ${name}: ${kept.toFixed(1)} B per call`);
    }
  }
}

if (measured === 0) {
  console.error(`no case matches ${args.filter}`);
  process.exit(2);
}
if (leaks.length > 0) {
  console.error(
    `\n${leaks.length} of ${measured} cases leak:\n  ${leaks.join("\n  ")}`,
  );
  process.exit(1);
}
console.log(`\nno leaks in ${measured} cases`);
