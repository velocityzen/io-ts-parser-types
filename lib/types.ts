import * as t from "io-ts";

/**
 * The codec `matchPartial` returns: what `match` decodes, merged with what
 * one of the cases decodes.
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
