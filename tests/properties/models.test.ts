import * as gs from "@hegeldev/hegel/generators";
import { isRight } from "fp-ts/lib/Either.js";
import * as t from "io-ts";
import { PathReporter } from "io-ts/lib/PathReporter.js";
import { describe, expect, test } from "vitest";
import {
  booleanFrom,
  codecTypeFromString,
  matchPartial,
  nullFrom,
  TrimmedString,
  typeFromRegexp,
} from "../../lib";
import { property, reach, right } from "./support";

// booleanFrom and nullFrom against the README's description of them, and
// matchPartial and typeFromRegexp against what they promise: the first case
// that selects, and the same result for the same input whatever came before.

/** Values an option or an input might hold: words, numbers, look-alikes. */
const plainValues = ["Y", "N", "y", "yes", "TRUE", "1", "0", "", "N/A", "-"];
const tokens = gs.oneOf<unknown>(
  gs.sampledFrom<unknown>([
    ...plainValues,
    1,
    0,
    -0,
    Number.NaN,
    true,
    false,
    null,
  ]),
  gs.text({ alphabet: "YNyn01 ", maxSize: 3 }),
);

/** `value`, or a string a reader might write for it: padded, in another case. */
const lookAlikes = (values: unknown[]) =>
  gs.composite((tc): unknown => {
    const value = tc.draw(gs.sampledFrom(values), "value");
    if (typeof value !== "string") {
      return value;
    }
    const cased = tc.draw(
      gs.sampledFrom([value, value.toLowerCase(), value.toUpperCase()]),
      "case",
    );
    const pad = gs.sampledFrom(["", " ", "\t", "  \n"]);
    return `${tc.draw(pad, "before")}${cased}${tc.draw(pad, "after")}`;
  });

/** The README's reading: strings are trimmed, and lower-cased unless case sensitive. */
const normalized = (u: unknown, caseSensitive: boolean) =>
  typeof u === "string"
    ? caseSensitive
      ? u.trim()
      : u.trim().toLowerCase()
    : u;

describe("booleanFrom", () => {
  const seen = reach<"true" | "false" | "the other value" | "rejected">();

  test(
    "decodes a value equal to `true` or `false` after normalizing, and anything else as the README says",
    property((tc) => {
      const given = tc.draw(
        gs.sampledFrom(["both", "true only", "false only"] as const),
        "values given",
      );
      const trueValue = tc.draw(tokens, "true");
      const falseValue = tc.draw(tokens, "false");
      const caseSensitive = tc.draw(gs.booleans(), "caseSensitive");
      const strict = tc.draw(gs.booleans(), "strict");
      const options = {
        ...(given === "false only" ? {} : { true: trueValue }),
        ...(given === "true only" ? {} : { false: falseValue }),
        caseSensitive,
        strict,
      } as Parameters<typeof booleanFrom>[0];
      const input = tc.draw(
        gs.oneOf(lookAlikes([trueValue, falseValue]), tokens),
        "input",
      );

      const codec = booleanFrom(options);
      const result = codec.decode(input);

      const value = normalized(input, caseSensitive);
      const isTrue =
        given !== "false only" &&
        value === normalized(trueValue, caseSensitive);
      const isFalse =
        given !== "true only" &&
        value === normalized(falseValue, caseSensitive);

      if (isTrue) {
        seen(tc, "true");
        expect(right(result)).toBe(true);
      } else if (isFalse) {
        seen(tc, "false");
        expect(right(result)).toBe(false);
      } else if (given === "both" || strict) {
        seen(tc, "rejected");
        expect(isRight(result)).toBe(false);
      } else {
        // with one value given, any other is the other boolean
        seen(tc, "the other value");
        expect(right(result)).toBe(given === "false only");
      }
    }),
  );

  test("booleanFrom reached every outcome", () => {
    seen.expect("true", "false", "the other value", "rejected");
  });
});

describe("nullFrom", () => {
  const seen = reach<"nullish" | "matched" | "rejected">();

  test(
    "decodes undefined, null and every value equal to a match after normalizing, to null",
    property((tc) => {
      const match = tc.draw(gs.arrays(tokens, { maxSize: 4 }), "match");
      const caseSensitive = tc.draw(gs.booleans(), "caseSensitive");
      const input = tc.draw(
        gs.oneOf(
          lookAlikes(match.length > 0 ? match : [""]),
          tokens,
          gs.just(undefined),
        ),
        "input",
      );

      const result = nullFrom({ match, caseSensitive }).decode(input);

      const value = normalized(input, caseSensitive);
      // SameValueZero, as Array.prototype.includes compares: NaN matches NaN
      const matched = match
        .map((m) => normalized(m, caseSensitive))
        .includes(value);

      if (input === undefined || input === null) {
        seen(tc, "nullish");
        expect(right(result)).toBeNull();
      } else if (matched) {
        seen(tc, "matched");
        expect(right(result)).toBeNull();
      } else {
        seen(tc, "rejected");
        expect(isRight(result)).toBe(false);
      }
    }),
  );

  test("nullFrom reached every outcome", () => {
    seen.expect("nullish", "matched", "rejected");
  });
});

describe("matchPartial", () => {
  const kinds = ["A", "B", "C"] as const;
  const seen = reach<"first case" | "later case" | "no case" | "round trip">();

  test(
    "decodes with the first case whose selector accepts, and decodes what it encodes",
    property((tc) => {
      const selectors = tc.draw(
        gs.arrays(
          gs.subsequences([...kinds]).filter((s) => s.length > 0),
          {
            minSize: 1,
            maxSize: 4,
          },
        ),
        "selectors",
      );
      const width = tc.draw(gs.integers({ minValue: 1, maxValue: 6 }), "width");
      const codec = matchPartial(
        codecTypeFromString(
          { kind: { position: [0, 1], codec: t.string } },
          "Kind",
        ),
        selectors.map((selected, index) => [
          t.type({
            kind: t.keyof(Object.fromEntries(selected.map((k) => [k, null]))),
          }),
          codecTypeFromString(
            {
              [`case${String(index)}`]: {
                position: [1, 1 + width],
                codec: TrimmedString,
              },
            },
            `Case${String(index)}`,
          ),
        ]) as [t.Mixed, t.Mixed][],
      );
      const kind = tc.draw(gs.sampledFrom(["A", "B", "C", "D"]), "kind");
      const body = tc.draw(
        gs.text({ alphabet: "xyz019 ", maxSize: 8 }),
        "body",
      );
      const line = `${kind}${body}`;

      const result = codec.decode(line);
      const index = selectors.findIndex((selected) =>
        (selected as string[]).includes(kind),
      );

      if (index === -1) {
        seen(tc, "no case");
        expect(isRight(result)).toBe(false);
        return;
      }

      seen(tc, index === 0 ? "first case" : "later case");
      const decoded: unknown = right(result);
      expect(decoded).toStrictEqual({
        kind,
        [`case${String(index)}`]: body.slice(0, width).trim(),
      });
      expect(codec.is(decoded)).toBe(true);

      const encoded: unknown = codec.encode(decoded);
      expect(right(codec.decode(encoded))).toStrictEqual(decoded);
      seen(tc, "round trip");
    }),
  );

  test("matchPartial reached the first case, a later case and none", () => {
    seen.expect("first case", "later case", "no case", "round trip");
  });
});

describe("typeFromRegexp", () => {
  const flagSets = gs
    .subsequences(["g", "y", "i", "m", "s", "d"])
    .map((flags) => flags.join(""));
  const inputs = gs.oneOf(
    gs.text({ alphabet: "0129-abcXY \n", maxSize: 12 }),
    gs.sampledFrom(["12-ab", "x12-ab", "12-", "-ab", "1-a\n2-b"]),
  );
  const seen = reach<"matched" | "failed">();

  test(
    "decodes each input as a fresh codec would, whatever it decoded before, with any flags",
    property((tc) => {
      const flags = tc.draw(flagSets, "flags");
      const source = String.raw`(?<a>\d+)-(?<b>[a-z]*)`;
      const build = () =>
        typeFromRegexp(
          new RegExp(source, flags),
          t.type({ a: t.string, b: t.string }),
        );
      const shared = build();
      const sequence = tc.draw(
        gs.arrays(inputs, { minSize: 1, maxSize: 6 }),
        "inputs",
      );

      for (const input of sequence) {
        const result = shared.decode(input);
        const fresh = build().decode(input);
        seen(tc, isRight(result) ? "matched" : "failed");
        // a failure's context holds the codec itself, so compare reports
        expect(PathReporter.report(result)).toStrictEqual(
          PathReporter.report(fresh),
        );
      }
    }),
  );

  test("typeFromRegexp reached matches and failures", () => {
    seen.expect("matched", "failed");
  });
});
