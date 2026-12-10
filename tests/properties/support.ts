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

const digits = (min: number, max: number) =>
  gs.text({ alphabet: "0123456789", minSize: min, maxSize: max });

/** Plain or comma-grouped digits, or digits and commas in any order. */
const integerParts = gs.oneOf(
  digits(1, 25),
  digits(1, 18).map(withThousands),
  gs.text({ alphabet: "0123456789,", minSize: 1, maxSize: 14 }),
  gs.just(""),
);

/**
 * Text near the number grammar: valid numbers in every form the grammar
 * allows, and near misses a parser might accept by mistake: a misplaced
 * comma, a second point, an exponent without digits, a unit or a word after
 * the number, hex, binary, `Infinity`, `NaN`, white space inside.
 */
const padding = gs.sampledFrom(["", "", " ", "  ", "\t", "\n", "\u00a0"]);

/** Numbers in every form the grammar allows, padded with white space. */
export const validNumberTexts: gs.PrintableGenerator<string> = gs.composite(
  (tc) => {
    const sign = tc.draw(gs.sampledFrom(["", "", "-", "+"]), "sign");
    const integer = tc.draw(
      gs.oneOf(digits(1, 25), digits(1, 18).map(withThousands), gs.just("")),
      "integer part",
    );
    const fraction = tc.draw(
      integer === ""
        ? digits(1, 10).map((d) => `.${d}`)
        : gs.oneOf(
            gs.just(""),
            digits(0, 10).map((d) => `.${d}`),
          ),
      "fraction",
    );
    const exponent = tc.draw(
      gs.oneOf(
        gs.just(""),
        gs.just(""),
        gs
          .tuples(
            gs.sampledFrom(["e", "E"]),
            gs.sampledFrom(["", "+", "-"]),
            digits(1, 3),
          )
          .map(([e, s, d]) => `${e}${s}${d}`),
      ),
      "exponent",
    );
    return `${tc.draw(padding, "before")}${sign}${integer}${fraction}${exponent}${tc.draw(padding, "after")}`;
  },
);

export const numberTexts: gs.PrintableGenerator<string> = gs.oneOf(
  validNumberTexts,
  gs.composite((tc) => {
    const sign = tc.draw(
      gs.sampledFrom(["", "", "-", "+", "--", "+-"]),
      "sign",
    );
    const integer = tc.draw(integerParts, "integer part");
    const fraction = tc.draw(
      gs.oneOf(
        gs.just(""),
        digits(0, 12).map((d) => `.${d}`),
        gs.sampledFrom([".", "..", ".5.5", ".,5"]),
      ),
      "fraction",
    );
    const exponent = tc.draw(
      gs.oneOf(
        gs.just(""),
        gs
          .tuples(
            gs.sampledFrom(["e", "E"]),
            gs.sampledFrom(["", "+", "-"]),
            digits(0, 4),
          )
          .map(([e, s, d]) => `${e}${s}${d}`),
      ),
      "exponent",
    );
    const suffix = tc.draw(
      gs.sampledFrom(["", "", "", "%", " %", "px", " kg", "x", "_000", "abc"]),
      "suffix",
    );
    return `${tc.draw(padding, "before")}${sign}${integer}${fraction}${exponent}${suffix}${tc.draw(padding, "after")}`;
  }),
  gs.sampledFrom([
    "",
    " ",
    "-",
    "+",
    ".",
    ",",
    "%",
    "e5",
    "Infinity",
    "-Infinity",
    "NaN",
    "0x1F",
    "0b11",
    "0o17",
    "1e400",
    "-1e400",
    "9007199254740991",
    "9007199254740992",
    "-9007199254740993",
    "1_000",
    "1 000",
    "١٢٣",
    "１２",
  ]),
  gs.text({ maxSize: 12 }),
);

/**
 * Half valid numbers, half {@link numberTexts}: the parity properties check
 * both sides of the grammar, and each valid form needs enough cases to show.
 */
export const parityTexts: gs.PrintableGenerator<string> = gs.oneOf(
  validNumberTexts,
  numberTexts,
);
