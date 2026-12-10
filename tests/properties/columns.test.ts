import * as gs from "@hegeldev/hegel/generators";
import * as t from "io-ts";
import { describe, expect, test } from "vitest";
import {
  codecTypeFromSeparatedValues,
  typeFromSeparatedValues,
} from "../../lib";
import { property, reach, right } from "./support";

// MM-1275: the separated-values decoders read each column as the whole line
// split at the separator would have it, whatever the separator: a string, an
// empty string, or a regexp, with capturing groups, whose captures `split`
// puts between the values.

const separators = gs.oneOf<string | RegExp>(
  gs.sampledFrom<string | RegExp>([",", "|", ";;", " ", ""]),
  gs.sampledFrom<string | RegExp>([/\s*,\s*/, /,|;/, /(,)/, /(-)?,/, /(?:)/]),
);

describe("separated-values decode", () => {
  const seen = reach<
    "string" | "regexp" | "capturing group" | "past the end"
  >();

  test(
    "reads each column as split reads it",
    property((tc) => {
      const separator = tc.draw(separators, "separator");
      const positions = tc.draw(
        gs.subsequences([0, 1, 2, 3, 4, 5, 6, 7, 8], { minSize: 1 }),
        "columns",
      );
      const line = tc.draw(
        gs.text({ alphabet: "ab,;| -", maxSize: 20 }),
        "line",
      );
      const schema = Object.fromEntries(
        positions.map((position) => [
          `c${String(position)}`,
          { position, codec: t.unknown },
        ]),
      );

      const all = line.split(separator);
      // "".split("") is [], where every other split has a first value
      const cells = all.length === 0 ? [line] : all;
      const expected = Object.fromEntries(
        positions.map((position) => [`c${String(position)}`, cells[position]]),
      );

      seen(tc, typeof separator === "string" ? "string" : "regexp");
      if (separator instanceof RegExp && separator.source.includes("(-)")) {
        seen(tc, "capturing group");
      }
      if (positions.some((p) => p >= cells.length)) seen(tc, "past the end");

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

  test("decode reached every kind of separator and columns past the end", () => {
    seen.expect("string", "regexp", "capturing group", "past the end");
  });
});
