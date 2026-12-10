import { PathReporter } from "io-ts/lib/PathReporter.js";
import { describe, test, expect } from "vitest";
import { decodeOrUndefined as decode, nullFrom } from "../lib";

describe("nullFrom", () => {
  test("All kind of things can become nothing", () => {
    const codec = nullFrom({ match: ["", "Null", 0, false] });

    expect(decode(codec, "")).toEqual(null);
    expect(decode(codec, "Null")).toEqual(null);
    expect(decode(codec, 0)).toEqual(null);
    expect(decode(codec, undefined)).toEqual(null);
    expect(decode(codec, null)).toEqual(null);
    expect(decode(codec, false)).toEqual(null);

    expect(codec.encode(null)).toEqual(null);

    expect(decode(codec, "null")).toEqual(undefined);
  });

  test("case insensitive", () => {
    const codec = nullFrom({ match: ["null"], caseSensitive: false });

    expect(decode(codec, "null")).toEqual(null);
    expect(decode(codec, "Null")).toEqual(null);
    expect(decode(codec, undefined)).toEqual(null);
    expect(decode(codec, null)).toEqual(null);
  });

  test("match values are trimmed like the input", () => {
    const codec = nullFrom({ match: [" N/A ", 0] });
    expect(decode(codec, "N/A")).toBe(null);
    expect(decode(codec, "  N/A")).toBe(null);
    expect(decode(codec, 0)).toBe(null);
    expect(decode(codec, "n/a")).toBeUndefined();

    const anyCase = nullFrom({ match: [" N/A "], caseSensitive: false });
    expect(decode(anyCase, " n/a ")).toBe(null);
  });

  test("name and failure message", () => {
    expect(nullFrom({ match: [] }).name).toBe("NullFrom");
    expect(nullFrom({ match: [] }, "Empty").name).toBe("Empty");
    expect(PathReporter.report(nullFrom({ match: [] }).decode("x"))).toEqual([
      "cannot parse to a null",
    ]);
  });
});
