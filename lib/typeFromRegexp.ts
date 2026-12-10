/**
 * `typeFromRegexp`: a codec that reads a record from the named groups of a
 * regular expression.
 *
 * @since 1.3.0
 */
import * as t from "io-ts";
import { statelessRegExp } from "./helpers.js";

/**
 * A codec that matches a string with `regexp` and decodes the record of its
 * named capturing groups with `codec`. A group that didn't take part in the
 * match is `undefined`. Decode fails with "does not match the regular
 * expression" when there's no match, and `codec`'s errors keep their path.
 * `is` and encode are `codec`'s: encode returns what `codec` encodes, not a
 * string.
 *
 * The `g` and `y` flags are ignored, so decodes don't depend on each other.
 * It throws a `TypeError` when `regexp` has no named group.
 *
 * @example
 * import * as t from "io-ts";
 * import { NumberFromString } from "io-ts-types";
 * import { decodeOrUndefined, typeFromRegexp } from "io-ts-parser-types";
 *
 * const Size = typeFromRegexp(
 *   /^(?<width>\d+)x(?<height>\d+)$/,
 *   t.type({ width: NumberFromString, height: NumberFromString }),
 * );
 *
 * assert.deepStrictEqual(decodeOrUndefined(Size, "640x480"), {
 *   width: 640,
 *   height: 480,
 * });
 * assert.strictEqual(decodeOrUndefined(Size, "640 by 480"), undefined);
 *
 * @category combinators
 * @since 1.3.0
 */
export function typeFromRegexp<A, O>(
  regexp: RegExp,
  codec: t.Type<A, O>,
  name = `TypeFromRegexp<${codec.name}>`,
) {
  // g and y would make exec carry lastIndex from one decode to the next
  const rx = statelessRegExp(regexp);
  // an empty alternative always matches, with a groups object when the
  // regexp has named groups
  if (new RegExp(`${rx.source}|`, rx.flags).exec("")?.groups === undefined) {
    throw new TypeError(
      `typeFromRegexp: ${String(regexp)} has no named capturing group. Use (?<name>pattern)`,
    );
  }

  return new t.Type<A, O, unknown>(
    name,
    codec.is,
    (u, c) => {
      if (typeof u !== "string") {
        return t.failure(u, c);
      }

      const match = rx.exec(u);
      if (match === null) {
        return t.failure(u, c, "does not match the regular expression");
      }

      // the check above makes groups an object; validate, not decode, so
      // that errors keep the path to this codec
      return codec.validate(match.groups, c);
    },
    codec.encode,
  );
}
