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

  test("TrimmedString fails on anything but a string", () => {
    expect(decode(TrimmedString, 1)).toBeUndefined();
    expect(decode(TrimmedString, null)).toBeUndefined();
  });

  test("the IfString helpers change strings and pass the rest through", () => {
    const date = new Date(0);
    expect(toLowerCaseIfString("AbC")).toBe("abc");
    expect(toLowerCaseIfString(1)).toBe(1);
    expect(toLowerCaseIfString(date)).toBe(date);
    expect(trimIfString(" a ")).toBe("a");
    expect(trimIfString(null)).toBe(null);
    expect(mapToLowerCaseIfString(["A", 1, " B "])).toEqual(["a", 1, " b "]);
  });
});
