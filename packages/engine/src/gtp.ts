// The practice bot speaks GTP: a command in, one reply out. A reply starts with `=` for an answer and `?` for a
// refusal, then the text. The page's reader (packages/practice, gtpAnswer) and the engine step's (practice-check.ts)
// both read a reply this way.

/** A GTP reply's text: `= TEXT` gives TEXT. Any other reply is a failure, and `fail` makes its error: each reader
 *  words the error as its own page or check shows it. */
export function gtpText(reply: string, fail: (reply: string) => Error): string {
  if (reply.startsWith("=")) return reply.slice(1).trim();
  throw fail(reply);
}
