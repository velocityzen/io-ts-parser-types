import { Chain } from "fp-ts/lib/Either.js";
import { Mixed, Type, appendContext, failure, success } from "io-ts";

import { mergeAll } from "./helpers.js";

import { MatchPartialC } from "./types.js";

interface TypeDefinition {
  caseCodecs: Mixed[];
  matchCodecs: Mixed[];
}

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
