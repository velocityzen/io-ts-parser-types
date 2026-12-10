import * as hegel from "@hegeldev/hegel";
import type { TestCase } from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { isLeft } from "fp-ts/lib/Either.js";
import * as t from "io-ts";
import { PathReporter } from "io-ts/lib/PathReporter.js";
import { expect } from "vitest";

/** A vitest test body that runs `body` as a Hegel property. */
export function property(body: (tc: TestCase) => void): () => void {
  return () => {
    hegel.test(body);
  };
}

/**
 * A reach counter: `seen(tc, outcome)` records an outcome as a Hegel event
 * (`PROPERTY_STATISTICS=1` prints their shares) and counts it;
 * `seen.expect(...)`, after the property, fails if no test case reached one
 * of them. A green property whose interesting outcomes never happened passed
 * without testing anything.
 */
export function reach<K extends string>(): ((tc: TestCase, key: K) => void) & {
  expect: (...keys: K[]) => void;
} {
  const counts = new Map<K, number>();
  const seen = (tc: TestCase, key: K) => {
    tc.event(key);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  return Object.assign(seen, {
    expect: (...keys: K[]) => {
      for (const key of keys) {
        expect(
          counts.get(key) ?? 0,
          `no test case reached "${key}"`,
        ).toBeGreaterThan(0);
      }
    },
  });
}

/** The value of a decode that must succeed, or a failure with its report. */
export function right<A>(result: t.Validation<A>): A {
  if (isLeft(result)) {
    throw new Error(PathReporter.report(result).join("\n"));
  }

  return result.right;
}

/** What the reference scanner reads from a number's text. */
export interface Scanned {
  /** The text without its commas, for `Number` or `Decimal`. */
  plain: string;
  /** Digits after the point, trailing zeros removed: decimal.js's places. */
  places: number;
  grouped: boolean;
}

export interface Grammar {
  fraction: boolean;
  exponent: boolean;
}

const isDigit = (c: string | undefined) =>
  c !== undefined && c >= "0" && c <= "9";

/**
 * The number grammar of the README, written as a scanner rather than as the
 * library's regular expressions, so that the two can disagree: an optional
 * sign; digits, plain or grouped in threes by commas; then, as `grammar`
 * allows, a fraction (`1.5`, `1.`, `.5`) and an exponent (`1e3`). The text
 * must be all number. `undefined` when it isn't one.
 */
export function scanNumber(
  text: string,
  grammar: Grammar,
): Scanned | undefined {
  let i = 0;
  if (text[i] === "+" || text[i] === "-") {
    i += 1;
  }

  // the integer part: digits and commas
  const intStart = i;
  while (isDigit(text[i]) || text[i] === ",") {
    i += 1;
  }
  const intPart = text.slice(intStart, i);
  const grouped = intPart.includes(",");
  if (grouped) {
    const groups = intPart.split(",");
    const [first, ...rest] = groups;
    if (first.length < 1 || first.length > 3) {
      return undefined;
    }
    if (rest.some((group) => group.length !== 3)) {
      return undefined;
    }
  }

  let fraction = "";
  let hasPoint = false;
  if (grammar.fraction && text[i] === ".") {
    hasPoint = true;
    i += 1;
    const fractionStart = i;
    while (isDigit(text[i])) {
      i += 1;
    }
    fraction = text.slice(fractionStart, i);
  }

  // digits before the point, or after it
  if (intPart.length === 0 && (!hasPoint || fraction.length === 0)) {
    return undefined;
  }

  if (grammar.exponent && (text[i] === "e" || text[i] === "E")) {
    i += 1;
    if (text[i] === "+" || text[i] === "-") {
      i += 1;
    }
    const exponentStart = i;
    while (isDigit(text[i])) {
      i += 1;
    }
    if (i === exponentStart) {
      return undefined;
    }
  }

  if (i !== text.length) {
    return undefined;
  }

  let places = fraction.length;
  while (places > 0 && fraction[places - 1] === "0") {
    places -= 1;
  }

  return { plain: text.replaceAll(",", ""), places, grouped };
}

/** `n` with commas between groups of three digits in its integer part. */
export function withThousands(text: string): string {
  const sign = text.startsWith("-") || text.startsWith("+") ? text[0] : "";
  const unsigned = text.slice(sign.length);
  const point = unsigned.search(/[.eE]/);
  const digits = point === -1 ? unsigned : unsigned.slice(0, point);
  const rest = point === -1 ? "" : unsigned.slice(point);
  let grouped = "";
  for (let end = digits.length; end > 0; end -= 3) {
    const group = digits.slice(Math.max(0, end - 3), end);
    grouped = grouped === "" ? group : `${group},${grouped}`;
  }

  return `${sign}${grouped}${rest}`;
}

/** Every character `String.prototype.trim` removes. */
export const WHITESPACE = "\t\n\v\f\r                  　﻿";

/** Characters that look like white space but that trim keeps. */
export const NOT_WHITESPACE = "​᠎⁠­\u0085";

/** White space trim removes: none, or a run of any of it. */
export const spaces: gs.PrintableGenerator<string> = gs.oneOf(
  gs.just(""),
  gs.text({ alphabet: WHITESPACE, minSize: 1, maxSize: 8 }),
);

/** White space mixed with characters that only look like it. */
const lookAlikeSpaces = gs.text({
  alphabet: `${WHITESPACE}${NOT_WHITESPACE}`,
  minSize: 1,
  maxSize: 8,
});

const asciiDigits = (minSize: number, maxSize: number) =>
  gs.text({ alphabet: "0123456789", minSize, maxSize });

/**
 * Runs of digits in three bands: short, long, and longer than a double can
 * hold (309 digits overflow it).
 */
const digitRuns = (minSize: 0 | 1) =>
  gs.oneOf(
    asciiDigits(minSize, 4),
    asciiDigits(minSize, 40),
    asciiDigits(300, 420),
  );

const exponents = gs
  .tuples(
    gs.sampledFrom(["e", "E"]),
    gs.sampledFrom(["", "+", "-"]),
    gs.oneOf(asciiDigits(1, 3), asciiDigits(1, 12)),
  )
  .map(([e, s, d]) => `${e}${s}${d}`);

/** Numbers in every form the grammar allows, padded with white space. */
export const validNumberTexts: gs.PrintableGenerator<string> = gs.composite(
  (tc) => {
    const sign = tc.draw(gs.sampledFrom(["", "-", "+"]), "sign");
    const integer = tc.draw(
      gs.oneOf(digitRuns(1), digitRuns(1).map(withThousands), gs.just("")),
      "integer part",
    );
    const fraction = tc.draw(
      integer === ""
        ? digitRuns(1).map((d) => `.${d}`)
        : gs.oneOf(
            gs.just(""),
            digitRuns(0).map((d) => `.${d}`),
          ),
      "fraction",
    );
    const exponent = tc.draw(gs.oneOf(gs.just(""), exponents), "exponent");
    return `${tc.draw(spaces, "before")}${sign}${integer}${fraction}${exponent}${tc.draw(spaces, "after")}`;
  },
);

/** Separators other notations put between groups of digits. */
const groupSeparators = [",", ".", " ", " ", " ", "'", "_", "٬", "，"];

/** Integer parts near the grammar: valid, misgrouped, or other digits. */
const nearIntegers = gs.oneOf(
  digitRuns(1),
  digitRuns(1).map(withThousands),
  gs.composite((tc) => {
    const separator = tc.draw(gs.sampledFrom(groupSeparators), "separator");
    return tc.draw(
      gs.text({ alphabet: `0123456789${separator}`, minSize: 1, maxSize: 20 }),
      "digits and separators",
    );
  }),
  // every Unicode decimal digit, which `Number` and `\d` don't read
  gs.text({ categories: ["Nd"], minSize: 1, maxSize: 8 }),
  gs.just(""),
);

/**
 * Text near the number grammar: near misses a parser might accept by
 * mistake (another minus sign, a misplaced or foreign group separator, a
 * decimal comma, a second point, another exponent marker, an exponent
 * without digits, a prefix, a unit, white space that trim keeps, digits of
 * other scripts), JavaScript's own number literals, any text in the
 * alphabet of numbers, and any text at all.
 */
export const numberTexts: gs.PrintableGenerator<string> = gs.oneOf(
  validNumberTexts,
  gs.composite((tc) => {
    const prefix = tc.draw(
      gs.oneOf(
        gs.just(""),
        gs.sampledFrom(["0x", "0X", "0b", "0B", "0o", "0O", "#", "$", "€"]),
      ),
      "prefix",
    );
    const sign = tc.draw(
      gs.oneOf(
        gs.sampledFrom(["", "-", "+"]),
        gs.sampledFrom(["--", "+-", "−", "‐", "–", "﹣", "－", "＋", "("]),
      ),
      "sign",
    );
    const integer = tc.draw(nearIntegers, "integer part");
    const fraction = tc.draw(
      gs.oneOf(
        gs.just(""),
        gs
          .tuples(
            gs.sampledFrom([".", ",", "·", "٫", "．", ".."]),
            digitRuns(0),
          )
          .map(([point, d]) => `${point}${d}`),
        gs.sampledFrom([".5.5", ".,5", ".e", ".+5"]),
      ),
      "fraction",
    );
    const exponent = tc.draw(
      gs.oneOf(
        gs.just(""),
        gs
          .tuples(
            gs.sampledFrom(["e", "E", "d", "^", "×10^", "ee", "e+-"]),
            gs.sampledFrom(["", "+", "-"]),
            asciiDigits(0, 6),
          )
          .map(([e, s, d]) => `${e}${s}${d}`),
      ),
      "exponent",
    );
    const suffix = tc.draw(
      gs.oneOf(
        gs.just(""),
        gs.sampledFrom(["%", " %", "‰", "％", "px", " kg", "x", "_000", "n"]),
        gs.text({ maxSize: 4 }),
      ),
      "suffix",
    );
    const padding = gs.oneOf(spaces, lookAlikeSpaces);
    return `${tc.draw(padding, "before")}${prefix}${sign}${integer}${fraction}${exponent}${suffix}${tc.draw(padding, "after")}`;
  }),
  gs.sampledFrom([
    "",
    "-",
    "+",
    ".",
    ",",
    "%",
    "e5",
    "Infinity",
    "-Infinity",
    "+Infinity",
    "NaN",
    "0x1F",
    "0b11",
    "0o17",
    "1e400",
    "-1e400",
    "1e-400",
    "4.9e-324",
    "2.4703282292062328e-324",
    "1.7976931348623157e308",
    "1.7976931348623159e308",
    "9007199254740991",
    "9007199254740992",
    "-9007199254740993",
    "1n",
    "1_000",
    "1 000",
    "١٢٣",
    "１２",
  ]),
  gs.text({ alphabet: "0123456789,.eE+-% \t", maxSize: 30 }),
  gs.text(),
);

/**
 * Half valid numbers, half {@link numberTexts}: the parity properties check
 * both sides of the grammar, and each valid form needs enough cases to show.
 */
export const parityTexts: gs.PrintableGenerator<string> = gs.oneOf(
  validNumberTexts,
  numberTexts,
);

/** `value` as a reader might write it: in another case, padded with white space. */
export const lookAlike = (value: unknown): gs.PrintableGenerator<unknown> =>
  typeof value !== "string"
    ? gs.just(value).printWith((v, p) => {
        p.text(show(v));
      })
    : gs.composite((tc) => {
        const cased = tc.draw(
          gs.sampledFrom([value, value.toLowerCase(), value.toUpperCase()]),
          "case",
        );
        const padding = gs.oneOf(spaces, lookAlikeSpaces);
        return `${tc.draw(padding, "before")}${cased}${tc.draw(padding, "after")}`;
      });

/**
 * Field names: any text, and names that collide with what objects and
 * arrays already have, such as `constructor`, `length` and indices.
 * `__proto__`, which no io-ts record can hold, has its own property.
 */
export const fieldNames: gs.PrintableGenerator<string> = gs.oneOf(
  gs.text({ maxSize: 12 }).filter((name) => name !== "__proto__"),
  gs.sampledFrom([
    "a",
    "",
    "constructor",
    "toString",
    "hasOwnProperty",
    "valueOf",
    "length",
    "0",
    "1",
    "10",
    "-1",
    "01",
  ]),
);

const hostile = new Proxy(
  {},
  {
    get: () => {
      throw new Error("read a property");
    },
    has: () => {
      throw new Error("asked for a property");
    },
    ownKeys: () => {
      throw new Error("listed the properties");
    },
    getOwnPropertyDescriptor: () => {
      throw new Error("described a property");
    },
  },
);

/** Values no codec decodes, or that a careless one would read from, by name. */
const oddities = new Map<unknown, string>([
  [Symbol("s"), "Symbol(s)"],
  [() => "1", "() => 1"],
  [new Date(0), "new Date(0)"],
  [new Date(Number.NaN), "new Date(NaN)"],
  [new String(" 1 "), 'new String(" 1 ")'],
  [new Number(1), "new Number(1)"],
  [new Boolean(true), "new Boolean(true)"],
  [Object.create(null), "Object.create(null)"],
  [/1/g, "/1/g"],
  [new Map([["a", "1"]]), "new Map([[a, 1]])"],
  [new Uint8Array([49]), "new Uint8Array([49])"],
  [{ toString: () => "1", valueOf: () => 1 }, "{ toString, valueOf }"],
  [hostile, "hostile"],
]);

/**
 * A value as the report shows it, reading nothing from the odd values: the
 * hostile proxy throws on any read, so Hegel must not print it as a value.
 */
export function show(value: unknown): string {
  const odd = oddities.get(value);
  if (odd !== undefined) return odd;
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "bigint") return `${String(value)}n`;
  if (Object.is(value, -0)) return "-0";
  if (Array.isArray(value)) return `[${value.map(show).join(", ")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value).map(
      ([key, entry]) => `${JSON.stringify(key)}: ${show(entry)}`,
    );
    return `{ ${entries.join(", ")} }`;
  }
  return String(value);
}

/**
 * Values to give booleanFrom as its `true` and `false`: any primitive, and
 * objects `String` can convert, since the codec's name shows them.
 */
export const optionValues: gs.PrintableGenerator<unknown> = gs.oneOf<unknown>(
  gs.text(),
  numberTexts,
  gs.floats(),
  gs.integers(),
  gs.bigIntegers(),
  gs.booleans(),
  gs.none(),
  gs.just(undefined),
  gs.sampledFrom<unknown>([
    Symbol("s"),
    new Date(0),
    [],
    {},
    ["Y"],
    new String("Y"),
    new Number(1),
  ]),
);

/** Any value: every primitive, odd objects, and arrays and records of them. */
export const anything: gs.PrintableGenerator<unknown> = gs.recursive<unknown>(
  gs.oneOf<unknown>(
    gs.text(),
    numberTexts,
    gs.floats(),
    gs.integers(),
    gs.bigIntegers(),
    gs.booleans(),
    gs.none(),
    gs.just(undefined),
    gs.sampledFrom([...oddities.keys()]).printWith((v, p) => {
      p.text(show(v));
    }),
  ),
  (children) =>
    gs.oneOf<unknown>(
      gs.arrays(children, { maxSize: 4 }),
      gs
        .maps(fieldNames, children, { maxSize: 4 })
        .map((entries) => Object.fromEntries(entries))
        .printWith((v, p) => {
          p.text(show(v));
        }),
    ),
  { maxDepth: 3 },
);

/** Any set of regexp flags: d, g, i, m, s and y, with u, v or neither. */
export const regexpFlags: gs.PrintableGenerator<string> = gs
  .tuples(
    gs.subsequences(["d", "g", "i", "m", "s", "y"]),
    gs.sampledFrom(["", "u", "v"]),
  )
  .map(([some, unicode]) => `${some.join("")}${unicode}`);
