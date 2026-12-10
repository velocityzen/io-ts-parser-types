import { map } from "fp-ts/lib/Array.js";
import { Chain } from "fp-ts/lib/Either.js";
import { isString, toLowerCase, trim } from "fp-ts/lib/string.js";
import * as t from "io-ts";

export const toLowerCaseIfString = (a: unknown) =>
  isString(a) ? toLowerCase(a) : a;

export const mapToLowerCaseIfString = map(toLowerCaseIfString);

export const trimIfString = (a: unknown) => (isString(a) ? trim(a) : a);

/**
 * Use to validate a field value is a string and trimming to be safe
 **/
export const TrimmedString = new t.Type(
  "TrimmedString",
  t.string.is,
  (u, c) => Chain.chain(t.string.validate(u, c), (s) => t.success(s.trim())),
  t.identity,
);
