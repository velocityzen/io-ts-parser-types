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
import {
  anything,
  lookAlike,
  optionValues,
  property,
  reach,
  regexpFlags,
  right,
} from "./support";

// booleanFrom and nullFrom against the README's description of them, and
// matchPartial and typeFromRegexp against what they promise: the first case
// that selects, and the same result for the same input whatever came before.

/** The README's reading: strings are trimmed, and lower-cased unless case sensitive. */
const normalized = (u: unknown, caseSensitive: boolean) =>
  typeof u === "string"
    ? caseSensitive
      ? u.trim()
      : u.trim().toLowerCase()
    : u;

/** An option as a reader might give it: absent, undefined, true or false. */
const flags = gs.sampledFrom(["absent", undefined, true, false] as const);

describe("booleanFrom", () => {
  const seen = reach<"true" | "false" | "the other value" | "rejected">();

  test(
    "decodes a value equal to `true` or `false` after normalizing, and anything else as the README says",
    property((tc) => {
      const given = tc.draw(
        gs.sampledFrom(["both", "true only", "false only"] as const),
        "values given",
      );
      const trueValue = tc.draw(optionValues, "true");
      const falseValue = tc.draw(optionValues, "false");
      const caseSensitive = tc.draw(flags, "caseSensitive");
      const strict = tc.draw(flags, "strict");
      const options = {
        ...(given === "false only" ? {} : { true: trueValue }),
        ...(given === "true only" ? {} : { false: falseValue }),
        ...(caseSensitive === "absent" ? {} : { caseSensitive }),
        ...(strict === "absent" ? {} : { strict }),
      } as Parameters<typeof booleanFrom>[0];
      const input = tc.draw(
        gs.oneOf(lookAlike(trueValue), lookAlike(falseValue), anything),
        "input",
      );

      const codec = booleanFrom(options);
      const result = codec.decode(input);

      // absent or undefined: case sensitive, not strict
      const sensitive = caseSensitive !== false;
      const value = normalized(input, sensitive);
      const isTrue =
        given !== "false only" && value === normalized(trueValue, sensitive);
      const isFalse =
        given !== "true only" && value === normalized(falseValue, sensitive);

      if (isTrue) {
        seen(tc, "true");
        expect(right(result)).toBe(true);
      } else if (isFalse) {
        seen(tc, "false");
        expect(right(result)).toBe(false);
      } else if (given === "both" || strict === true) {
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
      const match = tc.draw(gs.arrays(anything, { maxSize: 4 }), "match");
      const caseSensitive = tc.draw(flags, "caseSensitive");
      const input = tc.draw(
        gs.oneOf(gs.just(undefined), anything, ...match.map(lookAlike)),
        "input",
      );

      const result = nullFrom({
        match,
        ...(caseSensitive === "absent" ? {} : { caseSensitive }),
      }).decode(input);

      const sensitive = caseSensitive !== false;
      const value = normalized(input, sensitive);
      // SameValueZero, as Array.prototype.includes compares: NaN matches NaN
      const matched = match
        .map((m) => normalized(m, sensitive))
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
  const seen = reach<
    "first case" | "later case" | "no case" | "no cases" | "round trip"
  >();

  test(
    "decodes with the first case whose selector accepts, and decodes what it encodes",
    property((tc) => {
      const width = tc.draw(
        gs.integers({ minValue: 1, maxValue: 3 }),
        "kind width",
      );
      // kinds as the line holds them: `width` UTF-16 units
      const kinds = tc.draw(
        gs.arrays(
          gs
            .text({ minSize: 1, maxSize: width })
            .map((k) => k.slice(0, width).padEnd(width, " ")),
          { minSize: 1, maxSize: 5, unique: true },
        ),
        "kinds",
      );
      const line = tc.draw(
        gs.oneOf(
          gs
            .tuples(gs.sampledFrom(kinds), gs.text({ maxSize: 30 }))
            .map(([kind, body]) => `${kind}${body}`),
          gs.text(),
        ),
        "line",
      );
      const kind = line.substring(0, width);

      // in half the cases the first selector skips the line's kind, so that
      // a later case can select it: chance alone rarely builds that
      const others = kinds.filter((k) => k !== kind);
      const skip =
        others.length > 0 &&
        tc.draw(gs.booleans(), "first selector skips the line's kind");
      const selectors = [
        ...(skip
          ? [
              tc.draw(
                gs.subsequences(others, { minSize: 1, maxSize: 2 }),
                "first selector",
              ),
            ]
          : []),
        ...tc.draw(
          gs.arrays(gs.subsequences(kinds, { minSize: 1, maxSize: 2 }), {
            maxSize: 4,
          }),
          "selectors",
        ),
      ];
      if (selectors.length === 0) seen(tc, "no cases");
      const bodyWidth = tc.draw(
        gs.integers({ minValue: 0, maxValue: 20 }),
        "body width",
      );
      const codec = matchPartial(
        codecTypeFromString(
          { kind: { position: [0, width], codec: t.string } },
          "Kind",
        ),
        selectors.map((selected, index) => [
          t.type({
            kind: t.keyof(Object.fromEntries(selected.map((k) => [k, null]))),
          }),
          codecTypeFromString(
            {
              [`case${String(index)}`]: {
                position: [width, width + bodyWidth],
                codec: TrimmedString,
              },
            },
            `Case${String(index)}`,
          ),
        ]) as [t.Mixed, t.Mixed][],
      );
      const result = codec.decode(line);
      const index = selectors.findIndex((selected) => selected.includes(kind));

      if (index === -1) {
        seen(tc, "no case");
        expect(isRight(result)).toBe(false);
        return;
      }

      seen(tc, index === 0 ? "first case" : "later case");
      const decoded: unknown = right(result);
      expect(decoded).toStrictEqual({
        kind,
        [`case${String(index)}`]: line
          .substring(width, width + bodyWidth)
          .trim(),
      });
      expect(codec.is(decoded)).toBe(true);

      const encoded: unknown = codec.encode(decoded);
      expect(right(codec.decode(encoded))).toStrictEqual(decoded);
      seen(tc, "round trip");
    }),
  );

  test("matchPartial reached the first case, a later case and none", () => {
    seen.expect(
      "first case",
      "later case",
      "no case",
      "no cases",
      "round trip",
    );
  });
});

describe("typeFromRegexp", () => {
  const patterns = [
    String.raw`(?<a>\d+)-(?<b>[a-z]*)`,
    String.raw`^(?<a>\d+)-(?<b>[a-z]*)$`,
    String.raw`(?<a>\d+)?:(?<b>.*)`,
    "(?<a>.)(?<b>.)",
    "(?<a>[^,]*),(?<b>[^,]*)",
  ];
  const inputs = gs.oneOf(
    gs.text(),
    gs.text({ alphabet: "0129-:,abcXY \n", maxSize: 16 }),
    gs.sampledFrom(["12-ab", "x12-ab", "12-", "-ab", "1-a\n2-b", ":", "a,b"]),
  );
  const codec = t.type({
    a: t.union([t.string, t.undefined]),
    b: t.union([t.string, t.undefined]),
  });
  const seen = reach<"matched" | "failed">();

  test(
    "decodes each input as a fresh codec would, whatever it decoded before, with any flags",
    property((tc) => {
      const source = tc.draw(gs.sampledFrom(patterns), "pattern");
      const flags = tc.draw(regexpFlags, "flags");
      const build = () => typeFromRegexp(new RegExp(source, flags), codec);
      const shared = build();
      const sequence = tc.draw(
        gs.arrays(inputs, { minSize: 1, maxSize: 8 }),
        "inputs",
      );

      for (const input of sequence) {
        const result = shared.decode(input);
        // the documented reading: matched once, ignoring g and y
        const match = new RegExp(source, flags.replace(/[gy]/g, "")).exec(
          input,
        );
        seen(tc, isRight(result) ? "matched" : "failed");
        // a failure's context holds the codec itself, so compare reports
        expect(PathReporter.report(result)).toStrictEqual(
          PathReporter.report(build().decode(input)),
        );
        if (match === null) {
          expect(isRight(result)).toBe(false);
        } else {
          // match.groups has no prototype
          expect({ ...(right(result) as object) }).toStrictEqual({
            a: match.groups?.a,
            b: match.groups?.b,
          });
        }
      }
    }),
  );

  test("typeFromRegexp reached matches and failures", () => {
    seen.expect("matched", "failed");
  });
});
