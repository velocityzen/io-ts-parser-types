import * as t from "io-ts";
import { PathReporter } from "io-ts/lib/PathReporter.js";
import { describe, test, expect } from "vitest";
import {
  decodeOrUndefined as decode,
  DecimalFromPercentString,
  floatFrom,
  integerFrom,
  decimalFrom,
  decodeEncodeOrUndefined,
  Decimal,
  ZeroFromNull,
} from "../lib";

describe("number", () => {
  test("integerFrom defaults", () => {
    const IntegerFromString = integerFrom();
    expect(decode(IntegerFromString, "1")).toEqual(1);
    expect(decode(IntegerFromString, " 1 ")).toEqual(1);
    expect(decode(IntegerFromString, " 1,000 ")).toEqual(1000);
    expect(decode(IntegerFromString, " 1.000 ")).toEqual(undefined);
  });

  test("integerFrom regexp", () => {
    const IdFromString = integerFrom({ regexp: /id(\d+)/ });
    expect(decode(IdFromString, "id1")).toEqual(1);
    expect(decode(IdFromString, " id1 ")).toEqual(1);
    expect(decode(IdFromString, " id1000 ")).toEqual(1000);
    expect(decode(IdFromString, " 1000 ")).toEqual(undefined);
  });

  test("integerFrom regexp no capture group", () => {
    const IdFromString = integerFrom({ regexp: /id\d+/ });
    expect(decode(IdFromString, "id1")).toEqual(undefined);
  });

  test("floatFrom defaults", () => {
    const FloatFromString = floatFrom();
    expect(decode(FloatFromString, "1")).toEqual(1);
    expect(decode(FloatFromString, " 1.1 ")).toEqual(1.1);
    expect(decode(FloatFromString, " 1,000.1 ")).toEqual(1000.1);
  });

  test("floatFrom is accepts the floats it decodes", () => {
    const FloatFromString = floatFrom();
    const decoded = decode(FloatFromString, "1.5");
    expect(decoded).toEqual(1.5);
    expect(FloatFromString.is(decoded)).toBe(true);
    expect(FloatFromString.is(1)).toBe(true);
    expect(FloatFromString.is(-0.25)).toBe(true);
    expect(FloatFromString.is(Number.NaN)).toBe(false);
    expect(FloatFromString.is(Number.POSITIVE_INFINITY)).toBe(false);
    expect(FloatFromString.is("1.5")).toBe(false);

    // io-ts picks a union member's encoder by `is`
    const union = t.union([FloatFromString, t.string]);
    expect(union.is(1.5)).toBe(true);
  });

  test("floatFrom failure says number, not integer", () => {
    expect(PathReporter.report(floatFrom().decode("abc"))).toEqual([
      "cannot parse to a number",
    ]);
  });

  test("floatFrom regexp", () => {
    const IdFromString = floatFrom({ regexp: /id([.,\d]+)/ });
    expect(decode(IdFromString, "id1")).toEqual(1);
    expect(decode(IdFromString, " id1.1 ")).toEqual(1.1);
    expect(decode(IdFromString, " id1,000.1 ")).toEqual(1000.1);
  });

  test("floatFrom regexp no capture group", () => {
    const IdFromString = floatFrom({ regexp: /id[.,\d]+/ });
    expect(decode(IdFromString, "id1")).toEqual(undefined);
  });

  test("integerFrom reads the whole field, not a prefix", () => {
    const IntegerFromString = integerFrom();
    for (const input of [
      "12abc",
      "1e5",
      "0x1A",
      "0b11",
      "3 4",
      "1,,2",
      "1,5",
      "12,34",
      "1234,567",
      ",123",
      "123,",
      "1.0",
      "",
      "+",
      "-",
      "Infinity",
      "NaN",
      "١٢",
    ]) {
      expect(decode(IntegerFromString, input), input).toBeUndefined();
    }

    expect(decode(IntegerFromString, "+5")).toBe(5);
    expect(decode(IntegerFromString, "-5")).toBe(-5);
    expect(decode(IntegerFromString, "1,234,567")).toBe(1234567);
    expect(decode(IntegerFromString, "007")).toBe(7);
  });

  test("integerFrom rejects integers a number can't hold exactly", () => {
    const IntegerFromString = integerFrom();
    expect(decode(IntegerFromString, "9007199254740991")).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    expect(
      PathReporter.report(IntegerFromString.decode("12345678901234567890")),
    ).toEqual(["cannot parse to a safe integer"]);
    expect(IntegerFromString.is(2 ** 53)).toBe(false);
    expect(IntegerFromString.is(1.5)).toBe(false);
    expect(IntegerFromString.is(-3)).toBe(true);
  });

  test("floatFrom reads the whole field, not a prefix", () => {
    const FloatFromString = floatFrom();
    for (const input of [
      "1.2.3",
      "12abc",
      "1,5",
      "1,,2",
      "0x10",
      "Infinity",
      "-Infinity",
      "NaN",
      "1e",
      "e5",
      ".",
      "",
      "1 000",
    ]) {
      expect(decode(FloatFromString, input), input).toBeUndefined();
    }

    expect(decode(FloatFromString, ".5")).toBe(0.5);
    expect(decode(FloatFromString, "5.")).toBe(5);
    expect(decode(FloatFromString, "-1,000.25")).toBe(-1000.25);
    expect(decode(FloatFromString, "1.5e3")).toBe(1500);
    expect(decode(FloatFromString, "1E-3")).toBe(0.001);
    expect(PathReporter.report(FloatFromString.decode("1e400"))).toEqual([
      "cannot parse to a finite number",
    ]);
  });

  test("number codecs read the first group of a regexp the same way", () => {
    const IdFromString = integerFrom({ regexp: /id(.+)/ });
    expect(decode(IdFromString, "id 1,000 ")).toBe(1000);
    expect(decode(IdFromString, "id12abc")).toBeUndefined();

    // g and y would make the regexp remember where it stopped
    for (const flags of ["g", "y", "gy"]) {
      const codec = floatFrom({
        regexp: new RegExp(String.raw`v(\d+)`, flags),
      });
      expect(decode(codec, "v12"), flags).toBe(12);
      expect(decode(codec, "v12"), flags).toBe(12);
    }

    const optional = integerFrom({ regexp: /id(\d+)?/ });
    expect(PathReporter.report(optional.decode("id"))).toEqual([
      "the first capturing group of the regular expression did not match",
    ]);
    expect(
      PathReporter.report(integerFrom({ regexp: /id\d+/ }).decode("id1")),
    ).toEqual(["no capturing group present in the regular expression"]);
    expect(PathReporter.report(IdFromString.decode("x"))).toEqual([
      "regular expression did not find a match",
    ]);
  });

  test("number failures carry the input", () => {
    for (const codec of [
      integerFrom(),
      floatFrom(),
      DecimalFromPercentString,
    ]) {
      const result = codec.decode(" 12abc ");
      expect(result._tag).toBe("Left");
      if (result._tag === "Left") {
        expect(result.left.map((e) => e.value)).toEqual([" 12abc "]);
      }
    }

    expect(PathReporter.report(integerFrom().decode(5))).toEqual([
      "Invalid value 5 supplied to : IntegerFromString",
    ]);
  });

  test("DecimalFromPercentString reads the whole number", () => {
    for (const input of [
      "5x%",
      "12abc%",
      "Infinity%",
      "1e2%",
      "%",
      " %",
      "58%%",
      "%58",
      "58",
    ]) {
      expect(decode(DecimalFromPercentString, input), input).toBeUndefined();
    }

    expect(decode(DecimalFromPercentString, "1,000%")).toBe(10);
    expect(decode(DecimalFromPercentString, " 58 % ")).toBe(0.58);
    expect(decode(DecimalFromPercentString, "-12.5%")).toBe(-0.125);
    // the nearest number to 0.011, not 1.1 / 100 = 0.011000000000000001
    expect(decode(DecimalFromPercentString, "1.1%")).toBe(0.011);
    expect(DecimalFromPercentString.is(Number.NaN)).toBe(false);
  });

  test("DecimalFromPercentString", () => {
    expect(decode(DecimalFromPercentString, 0)).toBeUndefined();
    expect(decode(DecimalFromPercentString, 0.1)).toBeUndefined();
    expect(decode(DecimalFromPercentString, "0%")).toEqual(0);
    expect(decode(DecimalFromPercentString, "0.5%")).toEqual(0.005);
    expect(decode(DecimalFromPercentString, "1%")).toEqual(0.01);
    expect(decode(DecimalFromPercentString, "10%")).toEqual(0.1);
    expect(decode(DecimalFromPercentString, "100%")).toEqual(1);
    expect(decode(DecimalFromPercentString, "10")).toBeUndefined();
    expect(decode(DecimalFromPercentString, "string")).toBeUndefined();
    expect(DecimalFromPercentString.encode(0)).toEqual(0);
    expect(DecimalFromPercentString.encode(0.1)).toEqual(0.1);
    expect(DecimalFromPercentString.encode(1)).toEqual(1);
  });

  test("decimalFrom reads plain decimal notation only", () => {
    const Money = decimalFrom({ decimals: 2 });
    for (const input of [
      "NaN",
      "Infinity",
      "-Infinity",
      "0x1F",
      "0b11",
      "0o7",
      "1.5e1",
      "1e5",
      "1,5",
      "12abc",
      "",
    ]) {
      expect(decodeEncodeOrUndefined(Money, input), input).toBeUndefined();
    }

    expect(decodeEncodeOrUndefined(Money, " 1,234.5 ")).toBe("1234.5");
    expect(decodeEncodeOrUndefined(Money, "-.5")).toBe("-0.5");
    expect(decodeEncodeOrUndefined(Money, "+7.")).toBe("7");
    expect(PathReporter.report(Money.decode("1.234"))).toEqual([
      "expected at most 2 decimal places, got 3",
    ]);
    expect(PathReporter.report(Money.decode("0x1F"))).toEqual([
      "cannot parse to a decimal",
    ]);
  });

  test("decimalFrom encodes every digit, in plain notation", () => {
    const Money = decimalFrom({ decimals: 2 });
    expect(decodeEncodeOrUndefined(Money, "12345678901234567890.12")).toBe(
      "12345678901234567890.12",
    );
    expect(decodeEncodeOrUndefined(Money, "123456789012345678901")).toBe(
      "123456789012345678901",
    );

    const Satoshi = decimalFrom({ decimals: 8 });
    expect(decodeEncodeOrUndefined(Satoshi, "0.00000001")).toBe("0.00000001");

    // precision configures arithmetic, not what decode keeps
    const Short = decimalFrom({ decimals: 4, precision: 3 });
    expect(decodeEncodeOrUndefined(Short, "1234.5678")).toBe("1234.5678");
  });

  test("decimalFrom fails on numbers past the configured minE and maxE", () => {
    // decimal.js reads them as 0 and Infinity
    const Small = decimalFrom({ decimals: 6, minE: -3, maxE: 3 });
    expect(decode(Small, "0.001")?.toFixed()).toBe("0.001");
    expect(decode(Small, "9,999.5")?.toFixed()).toBe("9999.5");
    expect(decode(Small, "-0.000")?.isZero()).toBe(true);
    for (const text of ["0.0001", "-0.00012", "10000", "12,345.5"]) {
      expect(PathReporter.report(Small.decode(text)), text).toEqual([
        "out of range: decimal.js's minE is -3 and maxE 3",
      ]);
    }
  });

  test("decimalFrom is checks the decimal places and finiteness", () => {
    const Money = decimalFrom({ decimals: 2 });
    expect(Money.is(new Decimal("1.23"))).toBe(true);
    expect(Money.is(new Decimal("1.234"))).toBe(false);
    expect(Money.is(new Decimal(Number.NaN))).toBe(false);
    expect(Money.is(new Decimal(Number.POSITIVE_INFINITY))).toBe(false);
    expect(Money.is(1.23)).toBe(false);
    expect(Money.is("1.23")).toBe(false);

    // a value decoded by another codec, from another decimal.js clone
    const other = decimalFrom({ decimals: 2, precision: 5 }).decode("9.99");
    expect(other._tag === "Right" && Money.is(other.right)).toBe(true);
  });

  test("decimalFrom refuses decimals that aren't a non-negative integer", () => {
    for (const decimals of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => decimalFrom({ decimals }), String(decimals)).toThrow(
        TypeError,
      );
    }
    expect(decodeEncodeOrUndefined(decimalFrom({ decimals: 0 }), "12")).toBe(
      "12",
    );
  });

  test("decimalFrom", () => {
    const Money = decimalFrom({ decimals: 2 });

    expect(decodeEncodeOrUndefined(Money, 0)).toBeUndefined();
    expect(decodeEncodeOrUndefined(Money, "1.123")).toBeUndefined();

    expect(decodeEncodeOrUndefined(Money, "0.1")).toEqual("0.1");
    expect(decodeEncodeOrUndefined(Money, "0.11")).toEqual("0.11");
    expect(decodeEncodeOrUndefined(Money, "1.1")).toEqual("1.1");
    expect(decodeEncodeOrUndefined(Money, "12345678.12")).toEqual(
      "12345678.12",
    );
  });

  test("ZeroFromNull reads null as 0 and nothing else", () => {
    expect(decode(ZeroFromNull, null)).toBe(0);
    expect(decode(ZeroFromNull, undefined)).toBeUndefined();
    expect(decode(ZeroFromNull, 0)).toBeUndefined();
    expect(decode(ZeroFromNull, "")).toBeUndefined();
    expect(ZeroFromNull.is(0)).toBe(true);
    expect(ZeroFromNull.is(null)).toBe(false);
    expect(ZeroFromNull.encode(0)).toBe(0);
  });

  test("decimalFrom reads the first group of a regexp", () => {
    const codec = decimalFrom({ decimals: 2, regexp: /\$\s*(\S+)/g });
    expect(decode(codec, "total: $ 1,234.50")?.toFixed()).toBe("1234.5");
    expect(decode(codec, "total: $ 1,234.50")?.toFixed()).toBe("1234.5");
    expect(PathReporter.report(codec.decode("total: 12"))).toEqual([
      "regular expression did not find a match",
    ]);
  });

  test("DecimalFromPercentString fails when the number overflows", () => {
    const huge = `${"9".repeat(400)}%`;
    expect(PathReporter.report(DecimalFromPercentString.decode(huge))).toEqual([
      `cannot parse ${huge} to a finite number`,
    ]);
  });

  test("number codecs take the name as the second argument or an option", () => {
    expect(integerFrom().name).toBe("IntegerFromString");
    expect(integerFrom({ name: "Option" }).name).toBe("Option");
    expect(integerFrom(undefined, "Id").name).toBe("Id");
    expect(integerFrom({ name: "Option" }, "Argument").name).toBe("Argument");

    expect(floatFrom().name).toBe("FloatFromString");
    expect(floatFrom({ regexp: /(\S+)/ }, "Price").name).toBe("Price");

    expect(decimalFrom({ decimals: 2 }).name).toBe("DecimalFromString");
    expect(decimalFrom({ decimals: 2, name: "Option" }).name).toBe("Option");
    expect(decimalFrom({ decimals: 2 }, "Amount").name).toBe("Amount");
  });
});
