// lib/helpers.ts is internal; these pin the behaviour the codecs rely on.
import { describe, expect, test } from "vitest";
import { captureGroupCount, mergeAll, statelessRegExp } from "../lib/helpers";

describe("mergeAll", () => {
  test("merges records, the second winning", () => {
    expect(mergeAll({ a: 1, b: 2 }, { b: 3, c: 4 })).toEqual({
      a: 1,
      b: 3,
      c: 4,
    });
  });

  test("overlays strings, the second's characters over the first's spaces", () => {
    expect(mergeAll("1   5", "  3")).toBe("1 3 5");
    expect(mergeAll("12", "    5")).toBe("12  5");
    // places are UTF-16 code units, as fixed-width positions count them
    expect(mergeAll("𐀀  ", "   1")).toBe("𐀀 1");
    expect(mergeAll("  ", "𐀀7")).toBe("𐀀7");
  });

  test("gives the second value when either one is not a record or string", () => {
    const same = { a: 1 };
    expect(mergeAll(same, same)).toBe(same);
    expect(mergeAll({ a: 1 }, 2)).toBe(2);
    expect(mergeAll("a", 2)).toBe(2);
    expect(mergeAll(1, { a: 1 })).toEqual({ a: 1 });
    expect(mergeAll(null, "a")).toBe("a");
  });
});

describe("regexp helpers", () => {
  test("statelessRegExp drops g and y and keeps the rest", () => {
    const plain = /a/i;
    expect(statelessRegExp(plain)).toBe(plain);
    expect(statelessRegExp(/a/giy).flags).toBe("i");
    expect(statelessRegExp(/a/gmsu).flags).toBe("msu");
  });

  test("captureGroupCount counts every group, named or not", () => {
    expect(captureGroupCount(/a/)).toBe(0);
    expect(captureGroupCount(/(?:a)/)).toBe(0);
    expect(captureGroupCount(/(a)|(b)/)).toBe(2);
    expect(captureGroupCount(/(?<x>a)(b)/)).toBe(2);
    // a sticky or global regexp counts the same
    expect(captureGroupCount(/(a)/gy)).toBe(1);
    // the u flag is kept, so u-only syntax still parses
    expect(captureGroupCount(/(\p{L})/u)).toBe(1);
  });
});
