import * as gs from "@hegeldev/hegel/generators";
import * as t from "io-ts";
import { describe, expect, test } from "vitest";
import { codecTypeFromString, integerFrom } from "../../lib";
import { property, reach } from "./support";

// MM-1274: what codecTypeFromString's encode writes, for any layout, gaps,
// overlaps and empty slots included, against a model: a line of spaces as
// long as the furthest end, with each field written over it in name order,
// cut to its width, numbers aligned right and the rest left.

interface Slot {
  name: string;
  start: number;
  end: number;
  value: string | number;
}

function overlay(slots: Slot[]): string {
  const line = Array.from<string>({
    length: Math.max(0, ...slots.map((s) => s.end)),
  }).fill(" ");
  for (const { start, end, value } of [...slots].sort((a, b) =>
    a.name < b.name ? -1 : 1,
  )) {
    const width = end - start;
    const text = String(value).slice(0, width);
    const padded =
      typeof value === "number"
        ? text.padStart(width, " ")
        : text.padEnd(width, " ");
    for (let i = 0; i < width; i += 1) {
      line[start + i] = padded[i];
    }
  }
  return line.join("");
}

describe("codecTypeFromString encode", () => {
  const seen = reach<"overlapping" | "disjoint" | "empty slot" | "gap">();

  test(
    "writes each field over a line of spaces, in name order",
    property((tc) => {
      const count = tc.draw(
        gs.integers({ minValue: 1, maxValue: 6 }),
        "fields",
      );
      const names = tc.draw(
        gs.permutations(["a", "b", "c", "d", "e", "f"].slice(0, count)),
        "names",
      );
      const slots: Slot[] = names.map((name) => {
        const start = tc.draw(
          gs.integers({ minValue: 0, maxValue: 12 }),
          `${name}: start`,
        );
        const width = tc.draw(
          gs.integers({ minValue: 0, maxValue: 6 }),
          `${name}: width`,
        );
        const value = tc.draw(
          gs.oneOf<string | number>(
            gs.text({ alphabet: "xyz 019", maxSize: 8 }),
            gs.integers({ minValue: -9999, maxValue: 99999 }),
          ),
          `${name}: value`,
        );
        return { name, start, end: start + width, value };
      });
      const codec = codecTypeFromString(
        Object.fromEntries(
          slots.map(({ name, start, end, value }) => [
            name,
            {
              position: [start, end],
              codec: typeof value === "number" ? integerFrom() : t.string,
            },
          ]),
        ),
        "Layout",
      );

      const byStart = [...slots].sort((a, b) => a.start - b.start);
      const overlapping = byStart.some(
        (slot, i) => i > 0 && slot.start < byStart[i - 1].end,
      );
      seen(tc, overlapping ? "overlapping" : "disjoint");
      if (slots.some((s) => s.start === s.end)) seen(tc, "empty slot");
      if (
        byStart.some((s, i) => s.start > (i === 0 ? 0 : byStart[i - 1].end))
      ) {
        seen(tc, "gap");
      }

      expect(
        codec.encode(Object.fromEntries(slots.map((s) => [s.name, s.value]))),
      ).toBe(overlay(slots));
    }),
  );

  test("layouts reached overlaps, disjoint slots, empty slots and gaps", () => {
    seen.expect("overlapping", "disjoint", "empty slot", "gap");
  });
});
