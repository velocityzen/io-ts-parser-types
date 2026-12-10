import { PathReporter } from "io-ts/lib/PathReporter.js";
import { describe, test, expect } from "vitest";
import { decodeOrUndefined as decode, booleanFrom } from "../lib";

describe("boolean", () => {
  test("from both values", () => {
    const BooleanFrom01 = booleanFrom({ true: "1", false: "0" });
    expect(decode(BooleanFrom01, "1")).toEqual(true);
    expect(decode(BooleanFrom01, " 1  ")).toEqual(true);
    expect(decode(BooleanFrom01, "0")).toEqual(false);
    expect(decode(BooleanFrom01, " 0   ")).toEqual(false);

    expect(BooleanFrom01.encode(true)).toEqual(true);
    expect(BooleanFrom01.encode(false)).toEqual(false);
  });

  test("from only true value", () => {
    const BooleanFrom01 = booleanFrom({ true: 1 });
    expect(decode(BooleanFrom01, 1)).toEqual(true);
    expect(decode(BooleanFrom01, "1")).toEqual(false);
    expect(decode(BooleanFrom01, "0")).toEqual(false);
  });

  test("from strict only true value", () => {
    const BooleanFrom01 = booleanFrom({ true: 1, strict: true });
    expect(decode(BooleanFrom01, 1)).toEqual(true);
    expect(decode(BooleanFrom01, 0)).toEqual(undefined);
    expect(decode(BooleanFrom01, "1")).toEqual(undefined);
    expect(decode(BooleanFrom01, "0")).toEqual(undefined);
  });

  test("from only false value", () => {
    const BooleanFrom01 = booleanFrom({ false: 0 });
    expect(decode(BooleanFrom01, 0)).toEqual(false);
    expect(decode(BooleanFrom01, 1)).toEqual(true);
    expect(decode(BooleanFrom01, "1")).toEqual(true);
    expect(decode(BooleanFrom01, "0")).toEqual(true);
  });

  test("from strict only false value", () => {
    const BooleanFrom01 = booleanFrom({ false: 0, strict: true });
    expect(decode(BooleanFrom01, 0)).toEqual(false);
    expect(decode(BooleanFrom01, 1)).toEqual(undefined);
    expect(decode(BooleanFrom01, "1")).toEqual(undefined);
    expect(decode(BooleanFrom01, "0")).toEqual(undefined);
  });

  test("case sensitive", () => {
    const BooleanFromYN = booleanFrom({ true: "Y", false: "N" });
    expect(decode(BooleanFromYN, "Y")).toEqual(true);
    expect(decode(BooleanFromYN, "y")).toEqual(undefined);
    expect(decode(BooleanFromYN, " Y  ")).toEqual(true);
    expect(decode(BooleanFromYN, "N")).toEqual(false);
    expect(decode(BooleanFromYN, " N   ")).toEqual(false);
    expect(decode(BooleanFromYN, "n")).toEqual(undefined);

    expect(BooleanFromYN.encode(true)).toEqual(true);
    expect(BooleanFromYN.encode(false)).toEqual(false);
  });

  test("case insensitive", () => {
    const BooleanFromYN = booleanFrom({
      true: "Y",
      false: "N",
      caseSensitive: false,
    });
    expect(decode(BooleanFromYN, "Y")).toEqual(true);
    expect(decode(BooleanFromYN, "y")).toEqual(true);
    expect(decode(BooleanFromYN, "N")).toEqual(false);
    expect(decode(BooleanFromYN, "n")).toEqual(false);

    expect(BooleanFromYN.encode(true)).toEqual(true);
    expect(BooleanFromYN.encode(false)).toEqual(false);
  });

  test("the name and failure message describe the values", () => {
    const both = booleanFrom({ true: " Y ", false: "N", strict: true });
    expect(both.name).toBe('BooleanFrom (Strict True: "Y" / False: "N")');
    expect(booleanFrom({ true: 1 }).name).toBe('BooleanFrom (True: "1")');
    expect(booleanFrom({ false: 0, strict: true }).name).toBe(
      'BooleanFrom (Strict False: "0")',
    );
    expect(booleanFrom({ true: "y" }, "YesFlag").name).toBe("YesFlag");

    expect(PathReporter.report(both.decode("x"))).toEqual([
      'cannot parse to a boolean, expected Strict True: "Y" / False: "N"',
    ]);
  });

  test("is accepts booleans only", () => {
    const codec = booleanFrom({ true: "Y", false: "N" });
    expect(codec.is(true)).toBe(true);
    expect(codec.is(false)).toBe(true);
    expect(codec.is("Y")).toBe(false);
  });

  test("options with neither a true nor a false value are refused", () => {
    expect(() => booleanFrom({ strict: true } as never)).toThrow(
      new TypeError(
        "booleanFrom: options need a true value, a false value or both",
      ),
    );
  });
});
