import * as t from "io-ts";
import { normalizer } from "./helpers.js";

export interface NullFromOptions {
  match: unknown[];
  caseSensitive?: boolean;
}

/**
 * A codec that decodes `null`, `undefined` and every value in `match` to
 * `null`. Strings, in the input and in `match`, are trimmed, and lower-cased
 * too when `caseSensitive` is `false`.
 */
export function nullFrom(options: NullFromOptions, name = "NullFrom") {
  const normalize = normalizer(options.caseSensitive);
  const matchTo = new Set(options.match.map(normalize));

  return new t.Type<null, null, unknown>(
    name,
    t.null.is,
    (u, c) =>
      u === undefined || u === null || matchTo.has(normalize(u))
        ? t.success(null)
        : t.failure(u, c, "cannot parse to a null"),
    t.identity,
  );
}
