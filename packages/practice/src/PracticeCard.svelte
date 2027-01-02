<script lang="ts">
  // The settings card before a practice game (Hedge School's design 24), as Lichess's "Play with the computer": the
  // bot's settings (the network, the visits for each move, the variety, the komi), the player's name, then the side,
  // which starts the game. The site gives its text above the settings, its notes and its networks, and a game that needs
  // them gives a setting of its own above the network (a board's size), its komi's rule and its sides' names. The
  // choices are the page's: the card changes them in place.
  import type { Snippet } from "svelte";
  import SettingChoice from "@abstractclass/site/SettingChoice.svelte";
  import Swatch from "@abstractclass/site/Swatch.svelte";
  import { HEAD_START, MAX_VISITS, VARIETY_HELP, VARIETY_NAME, VISIT_STOPS, komiTaken, visitsStop, visitsTaken,
           type KomiRule, type PracticeChoices, type Variety } from "./practice.ts";

  interface Props {
    choices: PracticeChoices;
    networks: [string, string][]; // each network the site offers: its id, and its name for the list
    networkHelp: string;
    nameHelp?: string; // what the player's name is for (Hedge School's: the game's record)
    bot?: string; // the bot's name, at a sentence's start: "HedgeFund starts 300 points ahead"
    ready: boolean; // the rules are loaded: a game can start
    saving: boolean; // the page saves the last game first, for over a second (PracticePage.saving): no game can start
    intro: Snippet; // what the game is, under the heading
    notes?: Snippet; // the site's notices: a record brought, a game aborted
    settings?: Snippet; // the game's own settings, above the network: the board's size
    komiRule?: KomiRule; // how the game's komi works (PracticePage.komiRule). None: the player's head start in points
    names?: readonly [string, string]; // the first player's name and the second's
    onside: (side: PracticeChoices["side"]) => void; // a side chosen: the game starts
  }
  let { choices = $bindable(), networks, networkHelp,
        nameHelp = `For the game's record. Without one, the record says "You".`, bot = "The bot", ready, saving, intro, notes,
        settings, komiRule = HEAD_START, names = ["Blue", "Red"], onside }: Props = $props();

  // The visits box's text while the player types in it (null: it shows the setting). The visits change when the box is
  // left or Enter is pressed, as in the engine settings. A number that the bot does not take stays in the box with the
  // range, and no game starts until it changes. The komi's box works the same way. A size chosen drops the text typed
  // in it, as another size has another range: the box shows the komi that the game gets. A komi that the next game's
  // start does not take (`komiRule`) stops the game too.
  let visitsTyped = $state<string | null>(null);
  const visitsWrong = $derived(visitsTyped !== null && !visitsTaken(Number(visitsTyped)));
  let komiTyped = $derived<string | null>((void choices.size, null));
  const komiWrong = $derived(komiTyped === "" || !komiTaken(Number(komiTyped ?? choices.komi), komiRule)); // "": Number gives 0
  const range = (n: number) => n.toLocaleString("en");
</script>

<!-- The card's one column is as wide as the card, so that a setting's text longer than a line (a network's name) wraps,
     and no setting runs past the card. -->
<main class="flex justify-center my-6 px-4">
  <section class="w-full max-w-[34rem] grid grid-cols-1 gap-1 bg-panel border border-line rounded-lg px-5 pt-5 pb-6">
    <h1 class="text-2xl font-bold">Practice against bot</h1>
    <p class="mb-2 text-sm text-muted">{@render intro()}</p>
    {@render notes?.()}
    {@render settings?.()}
    <SettingChoice label="Network" help={networkHelp} options={networks}
                   get={() => choices.bot.network} set={v => (choices.bot.network = v)} />
    <!-- The visits: a slider over the doublings, and a box that takes any whole number in their range (design 24). The
         slider shows the doubling at or below a typed number. -->
    <div class="py-1.5">
      <div class="flex items-center justify-between gap-3">
        <label for="visits" class="text-sm font-medium">Visits for each move</label>
        <input id="visits" type="number" min="1" max={MAX_VISITS} step="1" value={visitsTyped ?? choices.bot.visits}
               aria-invalid={visitsWrong} aria-describedby={visitsWrong ? "visits-message" : undefined}
               class="w-[4.5rem] text-right tabular-nums"
               oninput={e => (visitsTyped = e.currentTarget.value)}
               onchange={e => {
                 const v = e.currentTarget.valueAsNumber;
                 if (visitsTaken(v)) { choices.bot.visits = v; visitsTyped = null; }
               }} />
      </div>
      {#if visitsWrong}
        <p id="visits-message" class="text-xs text-error" role="alert">Type a whole number from 1 to {MAX_VISITS.toLocaleString("en")}.</p>
      {/if}
      <p class="text-xs text-muted">More visits play stronger, and take longer. We have not yet measured how strong
        each setting plays.</p>
      <input type="range" min="0" max={VISIT_STOPS.length - 1} step="1" value={visitsStop(choices.bot.visits)}
             aria-label="Visits for each move"
             aria-valuetext="{choices.bot.visits.toLocaleString("en")} {choices.bot.visits === 1 ? "visit" : "visits"}"
             class="w-full mt-1 accent-(--accent)"
             oninput={e => { visitsTyped = null; choices.bot.visits = VISIT_STOPS[e.currentTarget.valueAsNumber]; }} />
      <div class="flex justify-between text-xs text-muted tabular-nums"><span>1</span><span>{MAX_VISITS.toLocaleString("en")}</span></div>
    </div>
    <SettingChoice label="Variety" help={VARIETY_HELP[choices.bot.variety]}
                   options={Object.entries(VARIETY_NAME)} get={() => choices.bot.variety} set={v => (choices.bot.variety = v as Variety)} />
    <!-- The komi (design 24): the points that the player starts ahead, and below 0 the bot's. A slider by steps of 50,
         and a box that takes any whole number in the range, as the visits' box does. The slider shows the stop nearest
         to a typed number. The numbers and the words are the komi rule's (KomiRule). -->
    <div class="py-1.5">
      <div class="flex items-center justify-between gap-3">
        <label for="komi" class="text-sm font-medium">Komi</label>
        <input id="komi" type="number" min={-komiRule.largest} max={komiRule.largest} step={komiRule.grain} value={komiTyped ?? choices.komi}
               aria-invalid={komiWrong} aria-describedby={komiWrong ? "komi-message" : "komi-help"}
               class="w-[4.5rem] text-right tabular-nums"
               oninput={e => (komiTyped = e.currentTarget.value)}
               onchange={e => {
                 const v = e.currentTarget.valueAsNumber;
                 if (komiTaken(v, komiRule)) { choices.komi = v || 0; komiTyped = null; }
               }} />
      </div>
      {#if komiWrong}
        <p id="komi-message" class="text-xs text-error" role="alert">{komiRule.typed} from {range(-komiRule.largest)} to {range(komiRule.largest)}.</p>
      {/if}
      <!-- The help keeps the room of its longest text, so a new komi moves neither the slider nor the buttons under it:
           a press on a button also ends the number in the field, and the button would leave the pointer. -->
      <div class="grid text-xs text-muted">
        <p id="komi-help" class="col-start-1 row-start-1">{komiRule.what} {komiRule.help(choices.komi, bot)}</p>
        {#each [0, komiRule.grain, -komiRule.grain, komiRule.largest, -komiRule.largest] as komi, i (i)}
          <p class="col-start-1 row-start-1 invisible" aria-hidden="true">{komiRule.what} {komiRule.help(komi, bot)}</p>
        {/each}
      </div>
      <input type="range" min={-komiRule.largest} max={komiRule.largest} step={komiRule.step} value={choices.komi}
             aria-label="Komi" aria-valuetext={komiRule.help(choices.komi, bot)}
             class="w-full mt-1 accent-(--accent)"
             oninput={e => { komiTyped = null; choices.komi = e.currentTarget.valueAsNumber || 0; }} />
      <!-- The slider's ends say whose head start each is, whatever colour each side plays. The two outer columns are
           equal, so the 0 stands at the slider's middle, where the thumb stands at komi 0, whatever the bot's name. A
           name too long for its column wraps, and a word too long for it breaks, so the name does not run over the 0. -->
      <div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-x-2 text-xs text-muted tabular-nums">
        <span data-testid="komi-label-bot" class="wrap-break-word">{komiRule.ends(bot)[0]}</span>
        <span data-testid="komi-zero">0</span>
        <span data-testid="komi-label-you" class="text-right">{komiRule.ends(bot)[1]}</span>
      </div>
    </div>
    <div class="py-1.5">
      <label for="name" class="text-sm font-medium">Your name</label>
      <p class="mb-1 text-xs text-muted">{nameHelp}</p>
      <input id="name" class="w-full max-w-72 px-2 py-1" maxlength="40" placeholder="You" autocomplete="off" bind:value={choices.name} />
    </div>
    <!-- The side starts the game, as on Lichess: Random in the middle, larger. The row may take 1rem of the card's
         padding on each side. A row wider than that (Mistak's White and Black, in a wide font at 320 pixels) puts its
         last side on a second line, inside the card's border. While the page saves the last game, the sides are off by
         aria-disabled: a button that `disabled` turns off drops the keyboard's focus, which the side pressed has. The
         page starts no game at a key pressed then (PracticePage, newGame). -->
    <div class="mt-3 pt-4 border-t border-line">
      <p class="mb-3 text-sm font-medium text-center" role="status">
        {!ready ? "Loading the rules…" : saving ? "Saving your last game…" : "Choose your side to start"}
      </p>
      <div class="-mx-4 flex flex-wrap justify-center items-end gap-4">
        {#each [["blue", 0, names[0]], ["random", "either", "Random"], ["red", 1, names[1]]] as const as [side, dot, label] (side)}
          <button type="button" disabled={!ready || visitsWrong || komiWrong} aria-disabled={saving || undefined}
                  onclick={() => onside(side)}
                  class={["grid justify-items-center gap-1.5 rounded-lg", side === "random" ? "px-5 py-4" : "px-4 py-3",
                          choices.side === side && "border-accent", saving && "opacity-50 pointer-events-none"]}
                  aria-label="Play as {label}">
            <span class={side === "random" ? "text-[2.75rem] leading-none" : "text-[2rem] leading-none"}><Swatch player={dot} /></span>
            <span class="text-sm">{label}</span>
          </button>
        {/each}
      </div>
    </div>
  </section>
</main>
