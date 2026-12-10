import * as t from "io-ts";
import { statelessRegExp } from "./helpers.js";

/**
 * A codec that matches a string with `regexp` and validates the named
 * capturing groups with `codec`. It throws a `TypeError` when `regexp` has
 * no named group.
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
