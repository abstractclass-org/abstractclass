// A game against the practice bot (engine-70dfdc0f, 32 visits), in which Blue placed each move the legal placement
// farthest to the left, until Blue's legal placements needed two views. Blue moves next. The practice bot's test
// (bot.engine.test.ts) and the review's test of the root views (review/rootViews.engine.test.ts) start from it.

/** The game's moves, in the record's notation. */
export const SPREAD = ("1@-13,-1 1:0,0>2:-2,1 2@1,-3 1@-16,-1 1@-19,-1 1:0,1>2:2,-1 2@-1,-4 1@-22,-1 1@-25,-1 2@-5,-4 " +
  "2@-7,0 1@-28,-1 1@-31,-1 2@-3,0 2@-8,-5 1@-34,-1 1@-37,-1 2@-12,-5 2@-12,2 1@-40,-1 1@-43,-1 2@-15,1 2@-19,2 " +
  "1@-46,-1 1@-49,-1 1@-13,-2 2@-23,2 1@-52,-1 1@-55,-1 2@-27,2 2@-30,1 1@-58,-1 1@-61,-1 1:-2,2>2:0,2 2@-35,2 " +
  "1@-64,-1").split(" ");
