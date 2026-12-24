// The status of a toast (Toast.svelte): it is in the page before its text, so that a screen reader says the text as it
// comes (W3C's technique ARIA22). The browser tests check the focus after a close, and a toast that comes with its text
// (Hedge School's tests/not-kept-note.spec.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteComponents.ts";
import { render } from "svelte/server";

const { default: Toast } = await import("./Toast.svelte");
const html = (props: { text?: string; failed?: boolean; onclose?: () => void }) =>
  render(Toast, { props }).body.replace(/<!--.*?-->/gs, "").trim();

test("a toast with no text is an empty status: nothing shows, and the text has a status to come into", () => {
  for (const none of [{}, { text: "" }])
    assert.match(html({ ...none, failed: true, onclose() {} }), /^<div [^>]*role="status"[^>]*>\s*<\/div>$/);
});

test("the text and its × are in that status", () => {
  assert.match(html({ text: "Link copied", onclose() {} }), /^<div [^>]*role="status"[^>]*>.*>Link copied<.*aria-label="Close".*<\/div>$/s);
});
