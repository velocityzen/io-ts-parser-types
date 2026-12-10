import { describe, test, expect } from "vitest";
import {
  decodeOrUndefined as decode,
  mapToLowerCaseIfString,
  toLowerCaseIfString,
  TrimmedString,
  trimIfString,
} from "../lib";

describe("string", () => {
  test("TrimmedString", () => {
    expect(decode(TrimmedString, "")).toEqual("");
    expect(decode(TrimmedString, "  ")).toEqual("");
    expect(decode(TrimmedString, " value ")).toEqual("value");

    expect(TrimmedString.encode("value")).toEqual("value");
  });

  test("TrimmedString is accepts only trimmed strings", () => {
    expect(TrimmedString.is("a b")).toBe(true);
    expect(TrimmedString.is("")).toBe(true);
    expect(TrimmedString.is(" a ")).toBe(false);
    expect(TrimmedString.is("a\n")).toBe(false);
    expect(TrimmedString.is(1)).toBe(false);
  });

  test("TrimmedString fails on anything but a string", () => {
    expect(decode(TrimmedString, 1)).toBeUndefined();
    expect(decode(TrimmedString, null)).toBeUndefined();
  });

  /* eslint-disable @typescript-eslint/no-deprecated -- tested until 4.0 removes them */
  test("the IfString helpers change strings and pass the rest through", () => {
    const date = new Date(0);
    expect(toLowerCaseIfString("AbC")).toBe("abc");
    expect(toLowerCaseIfString(1)).toBe(1);
    expect(toLowerCaseIfString(date)).toBe(date);
    expect(trimIfString(" a ")).toBe("a");
    expect(trimIfString(null)).toBe(null);
    expect(mapToLowerCaseIfString(["A", 1, " B "])).toEqual(["a", 1, " b "]);
  });
  /* eslint-enable @typescript-eslint/no-deprecated */
});
