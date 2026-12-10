import { describe, test, expect } from "vitest";
import * as t from "io-ts";
import { PathReporter } from "io-ts/lib/PathReporter.js";
import { NumberFromString, BooleanFromString } from "io-ts-types";

import { decodeOrUndefined as decode, typeFromRegexp } from "../lib";

describe("typeFromRegexp", () => {
  const rx = /p(?<prop>\d+)\/v(?<value>.+)/i;

  test("decode reads the named groups", () => {
    const dataCodec = t.type({
      prop: NumberFromString,
      value: BooleanFromString,
    });

    const codec = typeFromRegexp(rx, dataCodec);

    expect(decode(codec, "p123/vtrue")).toEqual({
      prop: 123,
      value: true,
    });
  });

  test("decode fails when the string does not match", () => {
    const dataCodec = t.type({
      prop: NumberFromString,
      value: BooleanFromString,
    });

    const codec = typeFromRegexp(rx, dataCodec);

    expect(decode(codec, "p123vtrue")).toEqual(undefined);
    expect(PathReporter.report(codec.decode("p123vtrue"))).toEqual([
      "does not match the regular expression",
    ]);
    expect(PathReporter.report(codec.decode(123))).toEqual([
      "Invalid value 123 supplied to : TypeFromRegexp<{ prop: NumberFromString, value: BooleanFromString }>",
    ]);
  });

  test("errors keep the path from the outer codec", () => {
    const outer = t.type({
      field: typeFromRegexp(
        /p(?<prop>\w+)/,
        t.type({ prop: NumberFromString }),
      ),
    });

    expect(PathReporter.report(outer.decode({ field: "pabc" }))).toEqual([
      'Invalid value "abc" supplied to : { field: TypeFromRegexp<{ prop: NumberFromString }> }/field: TypeFromRegexp<{ prop: NumberFromString }>/prop: NumberFromString',
    ]);
  });

  test("g and y flags don't carry state between decodes", () => {
    for (const flags of ["g", "y", "gy", "gi"]) {
      const codec = typeFromRegexp(
        new RegExp(rx.source, flags),
        t.type({ prop: NumberFromString }),
      );
      expect(decode(codec, "p12/vx"), flags).toEqual({
        prop: 12,
        value: "x",
      });
      expect(decode(codec, "p12/vx"), flags).toEqual({
        prop: 12,
        value: "x",
      });
    }
  });

  test("a regexp without named groups is refused when the codec is built", () => {
    expect(() => typeFromRegexp(/p(\d+)/, t.type({}))).toThrow(
      new TypeError(
        "typeFromRegexp: /p(\\d+)/ has no named capturing group. Use (?<name>pattern)",
      ),
    );
  });

  test("is and encode are the inner codec's", () => {
    const dataCodec = t.type({ prop: NumberFromString });
    const codec = typeFromRegexp(rx, dataCodec, "Named");
    expect(codec.name).toBe("Named");
    expect(codec.is({ prop: 1 })).toBe(true);
    expect(codec.is({ prop: "1" })).toBe(false);
    expect(codec.encode({ prop: 1 })).toEqual({ prop: "1" });
  });
});
