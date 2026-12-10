/**
 * `matchPartial`: a codec for records whose layout depends on one of their
 * fields, such as fixed-width lines with the record type in the first column.
 *
 * @since 1.1.0
 */
import { Chain } from "fp-ts/lib/Either.js";
import { Mixed, Type, appendContext, failure, success } from "io-ts";

import { mergeAll } from "./helpers.js";

import { MatchPartialC } from "./types.js";

interface TypeDefinition {
  caseCodecs: Mixed[];
  matchCodecs: Mixed[];
}

/**
 * A codec that decodes the input with `match`, picks the first case whose
 * selector accepts the result (`selector.is`), and decodes the same input
 * with that case's codec. It returns both results merged: records are spread,
 * the case's fields last, and strings are overlaid, the case's characters
 * over the match's spaces.
 *
 * Each case is a `[selector, codec]` pair. Decode fails with "does not match
 * any case" when no selector accepts what `match` decoded, and a case's
 * errors carry the case's index in their context. Encode merges what `match`
 * and the selected case's codec encode; with no case selected, it is what
 * `match` encodes.
 *
 * @example
 * import * as t from "io-ts";
 * import {
 *   codecTypeFromString,
 *   decodeOrUndefined,
 *   integerFrom,
 *   matchPartial,
 * } from "io-ts-parser-types";
 *
 * // the first character says what the rest of the line holds
 * const kind = codecTypeFromString(
 *   { kind: { position: [0, 1], codec: t.string } },
 *   "Kind",
 * );
 * const amount = codecTypeFromString(
 *   { amount: { position: [1, 6], codec: integerFrom() } },
 *   "Amount",
 * );
 * const note = codecTypeFromString(
 *   { note: { position: [1, 9], codec: t.string } },
 *   "Note",
 * );
 * const Line = matchPartial(kind, [
 *   [t.type({ kind: t.literal("A") }), amount],
 *   [t.type({ kind: t.literal("N") }), note],
 * ]);
 *
 * assert.deepStrictEqual(decodeOrUndefined(Line, "A  125"), {
 *   kind: "A",
 *   amount: 125,
 * });
 * assert.deepStrictEqual(decodeOrUndefined(Line, "Nhello"), {
 *   kind: "N",
 *   note: "hello",
 * });
 * assert.strictEqual(decodeOrUndefined(Line, "X"), undefined);
 * assert.strictEqual(Line.encode({ kind: "A", amount: 125 }), "A  125");
 *
 * @category combinators
 * @since 1.1.0
 */
export function matchPartial<P extends [Mixed, Mixed][], A, O = A, I = unknown>(
  match: Type<A, O, I>,
  cases: P,
  name = `MatchPartial<${match.name}>`,
): MatchPartialC<P, A, O, I> {
  const { caseCodecs, matchCodecs } = cases.reduce<TypeDefinition>(
    (defs, [c, m]) => {
      defs.caseCodecs.push(c);
      defs.matchCodecs.push(m);
      return defs;
    },
    { caseCodecs: [], matchCodecs: [] },
  );

  const codec = new Type<A, O, I>(
    name,
    // what decode returns: a value of `match` that a case selects, and
    // that the selected case's codec accepts
    (u): u is A => {
      if (!match.is(u)) {
        return false;
      }

      const index = caseCodecs.findIndex((c) => c.is(u));
      return index !== -1 && matchCodecs[index].is(u);
    },

    (u, c) =>
      Chain.chain(match.validate(u, c), (a) => {
        const index = caseCodecs.findIndex((c) => c.is(a));
        if (index === -1) {
          const errorContext = appendContext(c, "match", match, a);
          return failure(u, errorContext, "does not match any case");
        }

        const codec = matchCodecs[index];
        const context = appendContext(c, String(index), codec, u);
        return Chain.chain(codec.validate(u, context), (o) =>
          success(mergeAll(a, o)),
        );
      }),

    (o) => {
      const index = caseCodecs.findIndex((c) => c.is(o));
      if (index === -1) {
        return match.encode(o);
      }

      const codec = matchCodecs[index];
      // eslint-disable-next-line @typescript-eslint/no-unsafe-return
      return mergeAll(match.encode(o), codec.encode(o));
    },
  );

  return codec;
}
