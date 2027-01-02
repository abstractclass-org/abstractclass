// Checks the error texts (errors.ts): an error's message alone, as the end of a sentence, a review's refusal of a game,
// and why a request failed.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cannotReview, errorSentence, errorText, fetchReason, wholeSentence } from "./errors.ts";

test("an error's text has no \"Error: \" before it", () => {
  assert.equal(errorText(new Error("the file is empty")), "the file is empty");
  assert.equal(errorText("the file is empty"), "the file is empty");
});

test("an error as a sentence's end has one period", () => {
  assert.equal(errorSentence(new Error("the file is empty")), "the file is empty.");
  assert.equal(errorSentence("the file is empty."), "the file is empty.");
  assert.equal(errorSentence("move 3 is not legal"), "move 3 is not legal.");
  assert.equal(errorSentence("the record stops here..."), "the record stops here...");
  assert.equal(errorSentence(""), ".");
});

test("a text that ends its sentence itself gets no second stop, a closing quote or bracket after the stop too", () => {
  for (const ended of ["Is this your game?", "Sign in first!", "the page still loads…",
    'the page says "sign in."', 'the page asks "who are you?"', "the page says 'no!'", "the page says “wait…”",
    "the page asks ‘who?’", "sign in (is this your game?)", "sign in (at the top.)", 'sign in (it says "now!")',
    "sign in [now!]", "try again in 5…"]) {
    assert.equal(errorSentence(ended), ended);
    assert.equal(errorSentence(new Error(ended)), ended);
  }
});

test("a closing quote or bracket with no stop before it still gets a period", () => {
  assert.equal(errorSentence('not a hex: "3"'), 'not a hex: "3".');
  assert.equal(errorSentence("nothing may follow the result (1-0)"), "nothing may follow the result (1-0).");
  assert.equal(errorSentence("is it (a) or b"), "is it (a) or b.");
  assert.equal(errorSentence("Who? nobody"), "Who? nobody."); // a stop inside the text ends nothing
});

test("a space or a line break at a text's end does not hide its stop, and none stands before the period", () => {
  assert.equal(errorSentence("Sign in first.\n"), "Sign in first.");
  assert.equal(errorSentence("Is this your game? "), "Is this your game?");
  assert.equal(errorSentence("the game has no moves "), "the game has no moves.");
});

test("a message that stands alone is a whole sentence: a capital, and one stop", () => {
  assert.equal(wholeSentence(new Error("the record's Position tag is not the position that you gave")),
               "The record's Position tag is not the position that you gave.");
  // The place in the text ends it already
  assert.equal(wholeSentence("the record has no moves (line 1, column 1)."), "The record has no moves (line 1, column 1).");
  assert.equal(wholeSentence("a { has no closing }"), "A { has no closing }.");
  // A player's word in quotes and a sign stay as they are
  assert.equal(wholeSentence('"a9?" is not a move'), '"a9?" is not a move.');
  assert.equal(wholeSentence('"3a1": a placement has no count'), '"3a1": a placement has no count.');
  assert.equal(wholeSentence("-- comes right after a number"), "-- comes right after a number.");
  const whole = "Hedge School cannot read the position: a position has five fields.";
  assert.equal(wholeSentence(whole), whole);
});

test("a review's refusal names the site, then the problem as a sentence's end", () => {
  assert.equal(cannotReview("Cyanotype", "illegal move 1@0,0"), "Cyanotype cannot review this game: illegal move 1@0,0.");
  assert.equal(cannotReview("Cyanotype", "Move 2 (1@0,0) has the mark x, but the move captures no opponent cells."),
               "Cyanotype cannot review this game: Move 2 (1@0,0) has the mark x, but the move captures no opponent cells.");
});

test("a failed request's reason is its cause's message, else the cause's code, else its own message", () => {
  const failed = (cause: unknown) => new TypeError("fetch failed", { cause });
  const withCode = (error: Error, code: string) => Object.assign(error, { code });
  // A host that does not exist: the message names the host, and the code does not.
  assert.equal(fetchReason(failed(withCode(new Error("getaddrinfo ENOTFOUND example.org"), "ENOTFOUND"))),
    "getaddrinfo ENOTFOUND example.org");
  // localhost with no server: Node's cause is an AggregateError with an empty message.
  assert.equal(fetchReason(failed(withCode(new AggregateError([], ""), "ECONNREFUSED"))), "ECONNREFUSED");
  assert.equal(fetchReason(failed({ code: "ECONNREFUSED" })), "ECONNREFUSED");
  // A cause with no message and no code.
  for (const cause of [{}, "no route", null, undefined]) {
    assert.equal(fetchReason(failed(cause)), "fetch failed", String(cause));
  }
  assert.equal(fetchReason(new Error("terminated")), "terminated");
  assert.equal(fetchReason("no answer"), "no answer");
});
