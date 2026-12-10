import * as gs from "@hegeldev/hegel/generators";
import * as t from "io-ts";
import { describe, expect, test } from "vitest";
import { codecTypeFromString } from "../../lib";
import { fieldNames, property, reach } from "./support";

// MM-1274: what codecTypeFromString's encode writes, for any layout, gaps,
// overlaps and empty slots included, against a model: a line of spaces as
// long as the furthest end, with each field written over it in name order,
// cut to its width, numbers aligned right and everything else left.

/** What an encoded field can be: io-ts encoders may return any of these. */
type FieldValue = string | number | bigint | boolean | null | undefined;

interface Slot {
  name: string;
  start: number;
  end: number;
  value: FieldValue;
}

function overlay(slots: Slot[]): string {
  const line = Array.from<string>({
    length: Math.max(0, ...slots.map((s) => s.end)),
  }).fill(" ");
  for (const { start, end, value } of [...slots].sort((a, b) =>
    a.name < b.name ? -1 : 1,
  )) {
    const width = end - start;
    const text = String(value ?? "").slice(0, width);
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

const fieldValues = gs.oneOf<FieldValue>(
  gs.text(),
  gs.integers(),
  gs.floats(),
  gs.bigIntegers(),
  gs.booleans(),
  gs.none(),
  gs.just(undefined),
);

describe("codecTypeFromString encode", () => {
  const seen = reach<
    "overlapping" | "disjoint" | "empty slot" | "gap" | "no fields" | "cut"
  >();

  test(
    "writes each field over a line of spaces, in name order",
    property((tc) => {
      const names = tc.draw(
        gs.arrays(fieldNames, { unique: true, maxSize: 12 }),
        "names",
      );
      const slots: Slot[] = names.map((name) => {
        const start = tc.draw(
          gs.oneOf(
            gs.integers({ minValue: 0, maxValue: 12 }),
            gs.integers({ minValue: 0, maxValue: 300 }),
          ),
          `${name}: start`,
        );
        const width = tc.draw(
          gs.oneOf(
            gs.integers({ minValue: 0, maxValue: 6 }),
            gs.integers({ minValue: 0, maxValue: 60 }),
          ),
          `${name}: width`,
        );
        const value = tc.draw(fieldValues, `${name}: value`);
        return { name, start, end: start + width, value };
      });
      // t.unknown encodes each value as it is
      const codec = codecTypeFromString(
        Object.fromEntries(
          slots.map(({ name, start, end }) => [
            name,
            { position: [start, end], codec: t.unknown },
          ]),
        ),
        "Layout",
      );

      const byStart = [...slots].sort((a, b) => a.start - b.start);
      const overlapping = byStart.some(
        (slot, i) => i > 0 && slot.start < byStart[i - 1].end,
      );
      if (slots.length === 0) seen(tc, "no fields");
      else seen(tc, overlapping ? "overlapping" : "disjoint");
      if (slots.some((s) => s.start === s.end)) seen(tc, "empty slot");
      if (
        byStart.some((s, i) => s.start > (i === 0 ? 0 : byStart[i - 1].end))
      ) {
        seen(tc, "gap");
      }
      if (slots.some((s) => String(s.value ?? "").length > s.end - s.start)) {
        seen(tc, "cut");
      }

      expect(
        codec.encode(Object.fromEntries(slots.map((s) => [s.name, s.value]))),
      ).toBe(overlay(slots));
    }),
  );

  test("layouts reached overlaps, disjoint slots, empty slots, gaps and cuts", () => {
    seen.expect(
      "overlapping",
      "disjoint",
      "empty slot",
      "gap",
      "no fields",
      "cut",
    );
  });
});
