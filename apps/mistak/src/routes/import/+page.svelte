<script lang="ts">
  // The import page (docs/design/34-tak-site.md, item 10; Hedge School's designs 21 and 22, as on Cyanotype): a game
  // that comes in from outside, after the `#` (@abstractclass/import's importHash.ts). It takes a playtak game's number
  // (`playtak=`, a parameter that its payload names), which the site's Function fetches, a game from the tools for
  // playtak's pages (src/lib/import/tools.ts), with the tool, its version and the position that the page showed, and a
  // record as the other sites take it (`record=`, from another site's link, with a partner's `save=`). A tool's button
  // in playtak's list of past games sends the game's number (`tool=` with `playtak=`) and no position. The game leaves
  // the address at once, and the visit counts start after that. The engine's rules then check the record once, with
  // each move's flattening mark (recordCheck.ts): a record that they refuse shows why, and opens nothing. Else the
  // player chooses the review or the Analysis board. The review's choice keeps the game in this browser (game/import.ts,
  // keepChecked, with this page's check), then opens its review by the game's id (openReview). A link (`record=` or
  // `playtak=`, with no tool) asks no choice: the page keeps its game, with the partner's save page when `save=` is on
  // a partner's host (game/partners.ts), and opens its review at once. A partner's page that sends a review that it
  // kept (`from=`) gets the review's arrival step (PartnerArrival.svelte). A browser that cannot keep the game stays on
  // this page, with why. The Analysis board opens by its own address with the record, at the position that the game's
  // page showed. For an out-of-date tool, the page also says how to update it, and counts it. The page counts the
  // import as Hedge School's does (its design 17): the review's import once the game is kept, by its source, and the
  // board's by the source that its address names (`via`), which the board counts. A game that the page cannot read,
  // fetch, open or keep counts as a failed import to the review. The page alone goes to the tools, and counts nothing.
  import { reportCheck } from "@abstractclass/site/checkReport.ts";
  import { inLinkWords } from "@abstractclass/site/engineLines.ts";
  import { openLinked, openPage } from "@abstractclass/site/tabPage.svelte.ts";
  import { onMount } from "svelte";
  import { replaceState } from "$app/navigation";
  import { BOOKMARK_VERSION } from "@abstractclass/import/bookmarklet.ts";
  import { NO_RECORD, analysisAddress, readImportHash, staleTool, type FetchHash,
           type Tool } from "@abstractclass/import/importHash.ts";
  import { holdsGame } from "@abstractclass/site/addressHash.ts";
  import { openHeld, openReview } from "@abstractclass/import/openReview.ts";
  import { keepWithPartner } from "@abstractclass/import/partners.ts";
  import { settled } from "@abstractclass/import/importPhase.ts";
  import ToolChoice from "@abstractclass/import/ToolChoice.svelte";
  import { errorSentence } from "@abstractclass/engine/errors.ts";
  import { keepHelp } from "@abstractclass/analysis/games.ts";
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import { keepChecked } from "#lib/game/import.ts";
  import { gamePartner } from "#lib/game/partners.ts";
  import { playerNames } from "#lib/game/record.ts";
  import { bringPlaytak, bringRecord, type Brought } from "#lib/import/ways.ts";
  import { checkRecord, type Checked } from "#lib/review/recordCheck.ts";
  import { engineError, startAnalytics, track } from "#lib/analytics.svelte.ts";
  import { toolSource, trackImport, trackImportFailed, type ImportFailure, type ImportSource } from "#lib/game/sources.ts";
  import { ENGINE_NAME, SITE_NAME } from "#lib/site.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";
  import PartnerArrival from "@abstractclass/review/PartnerArrival.svelte";
  import { ARRIVAL } from "#lib/review/arrival.ts";

  const MESSAGE = "box-content max-w-184 mx-auto my-6 px-4 grid gap-4";

  // What the page shows: the fetch of a playtak game, the game while the engine checks it, then the choice with the
  // check's answer, the review's wait while the game is kept, a partner's kept review, or why the page opens nothing.
  // `keeping`: the failure came while the page kept the game, not while it read or checked it. `source`: the import's
  // source, for its events.
  type Phase = { at: "reading" } | { at: "playtak" } | { at: "partner"; from: string; save: string | null }
    | { at: "checking"; sent: FetchHash; brought: Brought; source: ImportSource }
    | { at: "choose"; sent: FetchHash; brought: Brought; source: ImportSource; checked: Checked } | { at: "keeping" }
    | { at: "failed"; message: string; keeping: boolean; help: string | null };
  let phase = $state.raw<Phase>({ at: "reading" });
  let stale = $state<Tool | null>(null); // the tool, when it is out of date

  onMount(async () => {
    if (!holdsGame(location.hash)) { location.replace("/tools"); return; }
    const hash = location.hash.slice(1);
    await replaceState(location.pathname, {}); // async: the address changes only once it resolves
    startAnalytics();
    // A failure by the step that fails (Hedge School's design 17): the address, then the record, then the rules.
    let sent: FetchHash, brought: Brought, source: ImportSource = "site_link", failure: ImportFailure = "link";
    try {
      sent = readImportHash(hash, "playtak");
      if (sent.tool) source = toolSource(sent.tool);
      // A partner's page that sends a kept review (`from=`): the review's arrival step. A shared review (`packed=`)
      // does not come in here.
      if (sent.from !== null) { phase = { at: "partner", from: sent.from, save: sent.save }; return; }
      // Mistak's tools always send their version, so a record with no tool (a link's) has no tool to update.
      const old = staleTool(sent, { bookmarklet: String(BOOKMARK_VERSION), userscript: __USERSCRIPT_CODE__ });
      stale = old === "older" ? null : old;
      if (stale) track("tool_out_of_date", { stale_tool: stale });
      if (sent.id !== null) {
        phase = { at: "playtak" };
        brought = await bringPlaytak(sent.id, fetch, !sent.tool); // a button in the list has no link to name
      } else {
        if (!sent.record.trim()) throw new Error(sent.link ? NO_RECORD : "this link does not hold a game record");
        failure = "record";
        brought = bringRecord(sent.record, false);
      }
    } catch (e) {
      phase = { at: "failed", keeping: false, help: null,
                message: `${SITE_NAME} could not read the game: ${errorSentence(e)}` };
      trackImportFailed("review", source, failure);
      return;
    }
    // A link goes straight to the review: the page says that it imports the game while the rules check it.
    const linked = !sent.tool && (sent.link || sent.id !== null);
    phase = linked ? { at: "keeping" } : { at: "checking", sent, brought, source };
    let checked: Checked;
    try {
      checked = await checkRecord(brought.game);
    } catch (e) { // an engine that failed in the check refused nothing: Takumi's line for it, for a link
      trackImportFailed("review", source, "engine");
      reportCheck(e, engineError);
      phase = { at: "failed", keeping: false, help: null,
                message: `${SITE_NAME} cannot open this game: ${errorSentence(inLinkWords(e, ENGINE_NAME))}` };
      return;
    }
    if (checked.problem) {
      trackImportFailed("review", source, "rejected");
      phase = { at: "failed", message: `${SITE_NAME} cannot open this game: ${errorSentence(checked.problem)}`, keeping: false,
                help: null };
    } else if (linked) await keepAndReview({ sent, brought, source, checked });
    else phase = { at: "choose", sent, brought, source, checked };
  });

  // Each choice replaces this page in the history: Back then leads to the page before it.
  /** The review's choice. */
  const reviewChosen = () => { if (phase.at === "choose") void keepAndReview(phase); };
  /** The review: the game kept with this page's check, with its partner's save page when a link names one, then its
   *  review. The import counts by its source and the game's length, and a failure as rejected (Hedge School's design
   *  17). A failure says why in Hedge School's words ("… could not import the game:"), then the import's own
   *  (game/import.ts), in whole sentences. */
  async function keepAndReview({ sent, brought, source, checked }: Omit<Extract<Phase, { at: "choose" }>, "at">) {
    phase = { at: "keeping" };
    try {
      const id = await keepWithPartner(() => keepChecked(brought.text, brought.game, checked), gamePartner(sent.save));
      trackImport("review", source, brought.game.moves.length);
      openReview(id);
    } catch (e) {
      phase = { at: "failed", keeping: true, help: keepHelp(e),
                message: `${SITE_NAME} could not import the game: ${errorSentence(e)}` };
      trackImportFailed("review", source, "rejected");
      openHeld(e); // a fault: the tab's memory holds the game
    }
  }
  /** The Analysis board, by its own address in this page's place: the board counts the import, by the source that the
   *  address names. A tab that holds games that the browser refused keeps them (openPage). */
  const analyzeChosen = (sent: FetchHash, brought: Brought, source: ImportSource) =>
    void openPage(analysisAddress({ record: brought.text, at: sent.at }, brought.game.moves.length, source));
  // What each choice does, in strict Simplified Technical English: the player follows it.
  const REVIEW_TEXT = `The engine examines all the moves of the game. It gives a quality label to each move. ${SITE_NAME} `
    + "keeps the game in this browser.";
  const analyzeText = (sent: FetchHash) => `The Analysis board shows ${sent.at === null
    ? "the position after the last move of the game" : "the position that you saw on playtak.com"}. Make your own `
    + "moves to examine other lines.";

  /** The position that the game's page showed, in words: `at` is the moves before it. PTN numbers two moves a number,
   *  White's first. */
  function shown(at: number, moves: number): string {
    if (at === 0) return "The playtak.com page showed the start of the game.";
    if (at >= moves) return "The playtak.com page showed the position after the last move.";
    return `The playtak.com page showed the position after ${at % 2 === 1 ? "White's" : "Black's"} move `
      + `${Math.ceil(at / 2)}.`;
  }
</script>

<svelte:window onhashchange={openLinked} />

<PageMeta title={SITE_NAME} noindex /> <!-- a game that a link carries, nothing to index (design 23) -->

<main class={MESSAGE}>
  <!-- The texts that a player follows, in strict Simplified Technical English. -->
  {#if stale}
    <p class="px-4 py-3 bg-panel border border-accent rounded-lg" role="status">
      {#if stale === "bookmarklet"}Your bookmarklet is an old version. Go to the <a href="/tools">tools page</a>. Drag
        the button to the bookmarks bar again. Then delete the old bookmark.
      {:else}Your userscript is older than the userscript on this site. Tampermonkey updates it at its next check. To
        update it now, open the Mistak userscript on the <a href="/tools">tools page</a>. Tampermonkey then shows the
        update.{/if}
    </p>
  {/if}
  {#if phase.at === "reading"}
    <p class="text-muted">Opening the game…</p>
  {:else if phase.at === "playtak"}
    <p class="text-muted" role="status">Getting the game from playtak.com…</p>
  {:else if phase.at === "keeping"}
    <p class="text-muted">Importing the game…</p>
  {:else if phase.at === "partner"}
    <PartnerArrival site={ARRIVAL} from={phase.from} save={phase.save} />
  {:else if phase.at === "failed"}
    <p class="error-quote" role="alert"><AlertText line={phase.message} /></p>
    <!-- `help`: the line that helps after a game that the browser did not keep (keepHelp), in strict Simplified
         Technical English, as text that a player follows. -->
    {#if phase.help}<p>{phase.help}</p>
    {:else if !phase.keeping}<p>The newest bookmarklet and userscript are on the <a href="/tools">tools page</a>.</p>{/if}
    <p><a href="/review">Review another game</a></p>
  {:else}
    {@const { sent, brought, source } = phase}
    {@const names = playerNames(brought.game.tags)}
    {@const moves = brought.game.moves.length}
    <ToolChoice heading={sent.site === "playtak.com" ? "A game from playtak.com" : "A game"}
                players="{names.blue} against {names.red}" length="{moves} {moves === 1 ? 'move' : 'moves'}"
                pending={phase.at === "checking" ? "The engine examines the moves of the game…" : undefined}
                review={{ label: "Review the game", text: REVIEW_TEXT, onclick: reviewChosen }}
                analyze={{ label: "Analyze on the board", text: analyzeText(sent),
                           onclick: () => analyzeChosen(sent, brought, source) }}>
      <!-- No position: the player chose the game in the list of past games, or the board's page did not tell it. The
           board's text (analyzeText) says where the board opens. -->
      {#if sent.tool && sent.at !== null}<p>{shown(sent.at, moves)}</p>{/if}
    </ToolChoice>
    {#if settled(phase.at)}
      <details>
        <summary class="cursor-pointer">The record</summary>
        <pre class="mt-2 p-3 bg-panel border border-line rounded font-mono text-sm whitespace-pre-wrap
                    [overflow-wrap:anywhere]">{brought.text}</pre>
      </details>
    {/if}
  {/if}
</main>
{#if settled(phase.at)}<SiteFooter />{/if}
