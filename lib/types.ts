/**
 * The type of the codec `matchPartial` returns.
 *
 * @since 1.2.0
 */
import * as t from "io-ts";

/**
 * The codec `matchPartial` returns: what `match` decodes, merged with what
 * one of the cases decodes. `P` is the cases, `A`, `O` and `I` the decoded,
 * encoded and input types of `match`.
 *
 * @category model
 * @since 1.2.0
 */
export type MatchPartialC<
  P extends [t.Mixed, t.Mixed][],
  A,
  O = A,
  I = unknown,
> = t.Type<
  A & t.TypeOf<P[number][1]>,
  O & t.OutputOf<P[number][1]>,
  I & t.InputOf<P[number][1]>
>;
