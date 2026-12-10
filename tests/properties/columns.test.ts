import * as gs from "@hegeldev/hegel/generators";
import * as t from "io-ts";
import { describe, expect, test } from "vitest";
import {
  codecTypeFromSeparatedValues,
  typeFromSeparatedValues,
} from "../../lib";
import { property, reach, regexpFlags, right } from "./support";

// MM-1275: the separated-values decoders read each column as the whole line
// split at the separator would have it, whatever the separator: any string,
// the empty string, or a regexp with any flags and capturing groups, whose
// captures `split` puts between the values; and whatever the column, up to
// and past the 2^32 - 1 entries an array can hold.

/** Regexps that split, some with groups that capture or don't take part. */
const regexpSources = [
  String.raw`\s*,\s*`,
  ",|;",
  "(,)",
  "(-)?,",
  "(?:)",
  String.raw`\p{Zs}+`,
  "(a)|(b)",
];

/** A separator, and a string it matches to build lines from. */
const separators = gs.oneOf<{ separator: string | RegExp; sample: string }>(
  gs
    .oneOf(gs.sampledFrom(["", ",", "|", ";;", " "]), gs.text({ maxSize: 4 }))
    .map((separator) => ({ separator, sample: separator })),
  gs
    .tuples(gs.sampledFrom(regexpSources), regexpFlags)
    .map(([source, flags]) => ({
      separator: new RegExp(source, flags),
      sample:
        { "(?:)": "", [String.raw`\p{Zs}+`]: " ", "(a)|(b)": "a" }[source] ??
        ",",
    })),
);

const columns = gs.oneOf(
  gs.integers({ minValue: 0, maxValue: 8 }),
  gs.integers({ minValue: 0, maxValue: 200 }),
  gs.sampledFrom([2 ** 32 - 2, 2 ** 32 - 1, 2 ** 32, Number.MAX_SAFE_INTEGER]),
);

describe("separated-values decode", () => {
  const seen = reach<
    "string" | "regexp" | "empty separator" | "past the end" | "no columns"
  >();

  test(
    "reads each column as split reads it",
    property((tc) => {
      const { separator, sample } = tc.draw(separators, "separator");
      const positions = tc.draw(gs.arrays(columns, { maxSize: 8 }), "columns");
      const line = tc.draw(
        gs.oneOf(
          gs.text(),
          gs
            .arrays(gs.text({ maxSize: 8 }), { maxSize: 12 })
            .map((cells) => cells.join(sample)),
        ),
        "line",
      );
      const schema = Object.fromEntries(
        positions.map((position, i) => [
          `c${String(i)}`,
          { position, codec: t.unknown },
        ]),
      );

      const all = line.split(separator);
      // "".split("") is [], where every other split has a first value
      const cells = all.length === 0 ? [line] : all;
      const expected = Object.fromEntries(
        positions.map((position, i) => [`c${String(i)}`, cells[position]]),
      );

      seen(tc, typeof separator === "string" ? "string" : "regexp");
      if (separator === "" || String(separator) === "/(?:)/") {
        seen(tc, "empty separator");
      }
      if (positions.some((p) => p >= cells.length)) seen(tc, "past the end");
      if (positions.length === 0) seen(tc, "no columns");

      expect(
        right(typeFromSeparatedValues(separator, schema, "Row").decode(line)),
      ).toStrictEqual(expected);
      if (typeof separator === "string") {
        expect(
          right(
            codecTypeFromSeparatedValues(separator, schema, "Row").decode(line),
          ),
        ).toStrictEqual(expected);
      }
    }),
  );

  test("decode reached every kind of separator, columns past the end, and none", () => {
    seen.expect(
      "string",
      "regexp",
      "empty separator",
      "past the end",
      "no columns",
    );
  });
});
