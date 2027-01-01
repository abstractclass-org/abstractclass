// The board editor's page (Hedge School's design 21, item 10), what every site's /editor shares: the opening (the
// position from the address, the browser or the player's early typing), a link that the player opens over the page, the
// engine's start and its end, the engine's latest answer on the position or its failure, the position's field, Copy,
// Analyze and the events (design 17). Each site gives its notation, its reader and its question to the engine
// (EditorSite), and the page's text, board, tools and numbers. EditorPosition.svelte shows the field, Analyze and
// the engine's answer, and EditorKeys.svelte the keys and clicks.
// Make it as the page's component starts: it starts effects.
import { onDestroy, onMount, tick, untrack } from "svelte";
import { EngineWorker, loadManifest, moduleOf } from "@abstractclass/engine/client.ts";
import { errorSentence } from "@abstractclass/engine/errors.ts";
import type { Analytics } from "@abstractclass/site/analytics.svelte.ts";
import { assignPage, openLinked } from "@abstractclass/site/tabPage.svelte.ts";
import { takeHash } from "@abstractclass/site/takeHash.ts";
import { readLocal, writeLocal } from "@abstractclass/storage/local.ts";

/** What Copy says when the browser refuses the clipboard: text that a player follows, in strict Simplified Technical
 *  English. COPY_AGAIN where the field does not hold the position, so that the page has nothing to select. */
const COPY_REFUSED = "The browser did not let the page copy the position.";
const COPY_BY_HAND = `${COPY_REFUSED} The page selected it in the field. Press Ctrl+C, or touch and hold the position `
  + "and select Copy.";
const COPY_AGAIN = `${COPY_REFUSED} Try again.`;

/** What a site gives its board editor. `A` is the engine's answer on a position. */
export interface EditorSite<A> {
  key: string; // the position's key in this browser
  notation(): string | null; // the position being made, or null while a drag changes it: the change counts at its end
  /** Sets up the position of a text, or says why it does not read, in words that can follow a colon. `from`: the
   *  page's address, the browser, or the player, in the field. */
  read(text: string, from: "address" | "kept" | "typed"): string | null;
  /** The engine's answer on a position. Its refusal is an answer too. A failure of the engine throws
   *  (@abstractclass/engine's startCheck.ts, answered). */
  ask(engine: EngineWorker, notation: string): Promise<A>;
  /** Whether the Analysis board opens from the latest position, by the engine's answer on it: a game reaches it, and is
   *  not over. */
  opens(answer: A): boolean;
  analytics: Pick<Analytics, "startAnalytics" | "track" | "engineError">;
}

export class BoardEditor<A> {
  field = $state(""); // the position's field, as the player types it
  /** Why its text did not read, or null. A new object for each text that does not read: EditorPosition draws a new line
   *  for each, so that a screen reader says the same reason again. */
  fieldError = $state.raw<{ reason: string } | null>(null);
  copied = $state(false);
  /** The browser refused the clipboard to Copy, until a Copy that works, the next position that the page sets up, or a
   *  text that does not read. `inField`: the field holds the position, and EditorPosition selects it. A new object for
   *  each, as for `fieldError`. No error report: the player can mend it, and the site has no part in it. */
  copyRefused = $state.raw<{ line: string; inField: boolean } | null>(null);
  failed = $state(false); // the engine did not start
  /** The engine has not answered on the latest position yet: `answer` is on an earlier one, or null. */
  reading = $state(true);
  answer = $state.raw<A | null>(null);
  /** The engine started, then failed on the position that was the latest one, and has given no answer since. The page
   *  shows the site's line (EditorPosition), and the player can still change the position and copy it. `answer` is null
   *  then: an answer from before the failure is on a position that the player has left. */
  broken = $state(false);
  private reported = false; // the page sends one report of such a failure, however often the position changes after it
  private engine = $state.raw<EngineWorker | null>(null); // once it has started
  private worker: EngineWorker | null = null; // from before its start, so that a page that goes meanwhile ends it
  private left = false;
  private position = ""; // the latest one that counts, which the browser keeps: Copy and Analyze take it
  private taken = $state(""); // the field's text that the page has read last, or has written there
  private judged: string | null = null; // the latest position, once the engine has answered or failed on it
  /** The engine's latest answer lets the board open. A new position from a field or from a button counts as one that
   *  does until the engine's answer on it, so that a press on Analyze in between is not lost. */
  private opens = $state(false);
  /** An opening of the board is in the analytics, and this page is still there: a second press while the board's page
   *  loads is the same opening. */
  private counted = false;
  /** Analyze was pressed before the engine's answer on this position, which then opens the board or not (null: no press
   *  waits). What the player does next ends the wait: no board opens that they did not ask for last. */
  private wanted: string | null = null;
  get waiting() { return this.wanted !== null; }
  /** The engine's latest answer is on a position from before a text that did not read, and it went with that text. It
   *  does not come back for the moment that the engine reads the next position: a screen reader would say it again. */
  private outdated = $state(false);
  /** Whether the page shows what the engine says of the position. Not while the field's text does not read: the player
   *  would take the words for the text's. */
  readonly showsAnswer = $derived(this.fieldError === null && !this.outdated);
  /** Whether Analyze takes a press. It also takes one on a text that the page has not read, or that does not read: the
   *  press then leads to the reason. */
  readonly pressable = $derived(this.opens || this.fieldError !== null || this.field !== this.taken);

  constructor(private readonly site: EditorSite<A>) {
    onMount(() => this.open()); // before the effects below, which write the field and the browser's copy
    onDestroy(() => { this.left = true; this.worker?.terminate(); });
    // A link with a position that the player opens in this tab, such as one pasted over the page, changes the `#`
    // alone: the page loads again for it. The shell listens, not EditorPosition: no site shows that when the engine did
    // not start, and Hedge School shows it only after the engine's first answer.
    onMount(() => {
      addEventListener("hashchange", openLinked);
      addEventListener("pagehide", this.gone);
      return () => { removeEventListener("hashchange", openLinked); removeEventListener("pagehide", this.gone); };
    });
    // At each change, the field shows the position and the browser keeps it. An effect of its own: when the engine
    // arrives, a text in the field that did not read keeps its reason.
    $effect(() => this.showPosition());
    // At each change, and when the engine arrives, the engine reads the position. Only the latest answer counts. An
    // engine that failed is asked again at the next change: a trap of its module leaves it usable (channel.ts).
    $effect(() => {
      const n = site.notation();
      let latest = true;
      this.reading = true;
      this.judged = null;
      if (this.wanted !== n) this.stay(); // an edit of the board. The engine's arrival changes nothing
      if (n !== null && this.engine) void site.ask(this.engine, n).then(answer => {
        if (!latest) return;
        this.answer = answer;
        this.reading = this.broken = false;
        this.judge(n, site.opens(answer));
      }, e => {
        if (this.left) return; // the page ended its engine as it went, which is no failure (design 17)
        if (latest) {
          this.broken = true;
          this.answer = null;
          this.judge(n, false);
        }
        if (this.reported) return;
        this.reported = true;
        site.analytics.engineError(e, "load");
      });
      return () => { latest = false; };
    });
  }

  /** The page goes, and the browser can bring it back as it was (its back/forward cache). The engine's answer can come
   *  then: no board opens by itself, and a new press counts a new opening. */
  private gone = () => {
    this.stay();
    this.counted = false;
  };

  /** The engine has judged the latest position `n`: a press on Analyze that waited for it opens the board, or ends. */
  private judge(n: string, opens: boolean) {
    this.judged = n;
    this.opens = opens;
    this.outdated = false;
    if (opens && this.waiting) this.openBoard();
    this.stay();
  }

  /** The field shows the position, with no reason and no word of Copy, and the browser keeps it. */
  private showPosition() {
    const n = this.site.notation();
    if (n === null) return;
    // Untracked: a reason that comes must not run the effect that calls this, which would take the reason away
    if (n !== this.position && untrack(() => this.fieldError)) this.outdated = true;
    this.position = this.field = this.taken = n;
    this.fieldError = this.copyRefused = null;
    writeLocal(this.site.key, n);
  }

  /** The position from the address, which leaves it before the analytics start (design 22, takeHash), else the one that
   *  the browser kept. Then a text typed in a prerendered field before this code ran (the field starts empty, so a text
   *  in it is the player's): the binding took it, but no handler heard Enter. The page reads it as Enter does, after
   *  the first update, which writes the position in the field. */
  private open() {
    const { key, read, analytics } = this.site, typed = this.field;
    const brought = new URLSearchParams(takeHash()).get("position");
    analytics.startAnalytics();
    if (!brought || read(brought, "address") !== null) {
      const kept = readLocal(key);
      if (kept) read(kept, "kept");
    }
    analytics.track("editor_open");
    if (typed) void tick().then(() => { this.field = typed; this.readField(); });
    void this.start();
  }

  private async start() {
    try {
      const manifest = await loadManifest();
      if (this.left) return;
      if (!manifest || !moduleOf(manifest)) throw new Error("no engine on this site: run `npm run engine` first");
      this.worker = new EngineWorker();
      await this.worker.init(manifest);
      this.engine = this.worker;
    } catch (e) {
      if (this.left) return; // the page ended its engine as it went, which is no failure (design 17)
      this.failed = true; // the page shows the site's line: the error goes in the report only
      this.site.analytics.engineError(e, "load");
    }
  }

  /** Enter in the field, or its change: sets up its position, or shows why it does not read. No flushSync here:
   *  Chromium sends the change also while an update takes an edited field out of the page. */
  readField = () => {
    const reason = this.site.read(this.field, "typed");
    this.taken = this.field;
    if (reason) {
      this.fieldError = { reason: `This is not a position that the editor can set up: ${errorSentence(reason)}` };
      this.copyRefused = null;
    } else this.newPosition();
  };

  /** A button that sets up a position by `set`. The field shows that position, also when the board holds it already:
   *  the effect above does not run then, and a text that did not read would stay with its reason. */
  press(set: () => void) {
    set();
    this.newPosition();
  }

  /** A field or a button has given a position. Analyze takes a press on one that the engine has not judged, until its
   *  answer. The window hears each field's change too (EditorPosition): a number can give a new position, and a tap on
   *  Analyze ends the number and sends its click before the answer. The effects above have run by then, as a browser
   *  empties its microtasks between two listeners, so this compares with `judged` and not with `position`. */
  allowPress = () => { if (this.site.notation() !== this.judged) this.opens = true; };

  /** The field or a button of the shell has set up a position. */
  private newPosition() {
    this.allowPress();
    this.stay();
    this.showPosition();
  }

  copy = async () => {
    const text = this.position;
    try {
      await navigator.clipboard.writeText(text);
    } catch { // no permission, a page without the focus, or no Clipboard API
      if (this.position !== text) return;
      const inField = this.field === text;
      this.copied = false;
      this.copyRefused = { line: inField ? COPY_BY_HAND : COPY_AGAIN, inField };
      return;
    }
    this.copyRefused = null;
    this.copied = true;
    setTimeout(() => (this.copied = false), 2000);
  };

  /** Analyze: opens the Analysis board from the position, once the engine has said that it opens. False: the field's
   *  text does not read, so the page stays, and the player has to correct the text. */
  analyze(): boolean {
    if (this.field !== this.taken) this.readField(); // a text that came with no change event
    if (this.fieldError) return false;
    if (this.judged !== this.position) this.wanted = this.position;
    else if (this.opens) this.openBoard();
    return true;
  }

  /** Ends the wait of a press on Analyze: the player did something else. */
  stay = () => { this.wanted = null; };

  private openBoard() {
    if (!this.counted) this.site.analytics.track("editor_analyze");
    this.counted = true;
    assignPage(`/analysis#${new URLSearchParams({ position: this.position, via: "editor" })}`);
  }
}
