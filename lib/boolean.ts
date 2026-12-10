import * as t from "io-ts";
import { normalizer } from "./helpers.js";

export type BooleanFromOptions = {
  strict?: boolean;
  caseSensitive?: boolean;
} & (
  | {
      true: unknown;
      false: unknown;
    }
  | {
      true: unknown;
    }
  | {
      false: unknown;
    }
);

/**
 * generic boolean codec creator function.
 *
 * With both a `true` and a `false` value, decode accepts those two only.
 * With one of them, anything else decodes to the other boolean, unless
 * `strict` is set. Strings are trimmed, and lower-cased too when
 * `caseSensitive` is `false`.
 **/
export function booleanFrom(
  values: BooleanFromOptions,
  name?: string,
): t.Type<boolean, boolean> {
  const hasTrue = Object.hasOwn(values, "true");
  const hasFalse = Object.hasOwn(values, "false");
  if (!hasTrue && !hasFalse) {
    throw new TypeError(
      "booleanFrom: options need a true value, a false value or both",
    );
  }

  const normalize = normalizer(values.caseSensitive);
  const { true: trueValue, false: falseValue } = values as {
    true?: unknown;
    false?: unknown;
  };
  const whenTrue = normalize(trueValue);
  const whenFalse = normalize(falseValue);
  // with one value, anything else is the other boolean, unless strict
  const otherwise = hasTrue && hasFalse ? undefined : !hasTrue;
  const strict = values.strict === true;

  const described = [
    hasTrue ? `True: "${String(whenTrue)}"` : "",
    hasFalse ? `False: "${String(whenFalse)}"` : "",
  ]
    .filter(Boolean)
    .join(" / ");
  const description = `${strict ? "Strict " : ""}${described}`;

  return new t.Type<boolean, boolean, unknown>(
    name ?? `BooleanFrom (${description})`,
    t.boolean.is,
    (u, c) => {
      const value = normalize(u);
      if (hasTrue && value === whenTrue) {
        return t.success(true);
      }

      if (hasFalse && value === whenFalse) {
        return t.success(false);
      }

      return otherwise === undefined || strict
        ? t.failure(u, c, `cannot parse to a boolean, expected ${description}`)
        : t.success(otherwise);
    },
    t.identity,
  );
}
