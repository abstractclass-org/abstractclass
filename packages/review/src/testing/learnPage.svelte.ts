// A page for the tests of learning from mistakes (learn.test.ts): what the review's view gives its LearnMode, as state
// that the test changes, with the board's position, and an analysis that plays a move of a try once the rules answer
// (`rules`) and whose search answers as the test says (`tell`). The mode's effects run in a root of their own, as a
// component's do.
import { flushSync } from "svelte";
import type { Words } from "@abstractclass/analysis/testing/game.ts";
import type { LearnEvent, Moment } from "@abstractclass/analysis/learn.ts";
import type { Analysis, Review, Unit } from "@abstractclass/analysis/model.ts";
import { pathKey } from "@abstractclass/analysis/tree.ts";
import { LearnMode, type LearnPage, type MapHint } from "../learn.svelte.ts";
import type { LearnEnd } from "../learnEvents.ts";

export class LearnTestPage {
  path = $state.raw<string[]>([]);
  settings = $state("turn both lite 512");
  map = $state<MapHint>("ready"); // the area map of a mistake's turn, as a hint
  kind = $state(false); // the best turn's start has a kind to say in words
  after = $state.raw<Record<string, Analysis<string>>>({}); // the analyses outside the game, by path key
  opened: (Moment<Words> | null)[] = []; // each moment that the mode opened, and null for none
  looks = 0; // how often the card brought the board into view
  drops = 0; // the tries that ended with no verdict
  played: string[] = []; // the lines that the mode added to the tree
  ended: LearnEnd[] = []; // the `learn_end` events
  rules = Promise.resolve(); // what a move of a try waits for
  tell: (event: LearnEvent<Words>) => void = () => {}; // the try's listener
  #calls = 0; // another move of a try, or its end, makes a move that waits for the rules stale, as in playTry
  #trying = false; // a try has no verdict yet
  readonly mode: LearnMode<Words>;
  #game = $state.raw() as ReturnType<LearnPage<Words>["game"]>;
  readonly end: () => void;

  constructor(view: LearnPage<Words>["view"], R: Review<Words>, positionAt: (path: string[]) => Words["position"], unit: Unit = "turn", rings = true) {
    const names = R.data.moves.map(m => view.moveName(m.edge));
    this.#game = {
      openMoment: m => { this.opened.push(m); },
      playTry: async (path, tell) => {
        const call = ++this.#calls;
        await this.rules;
        if (call !== this.#calls) return;
        this.#trying = true;
        this.tell = event => { if (event.type === "judged" && event.verdict !== "deeper") this.#trying = false; tell(event); };
        tell({ type: "play", after: positionAt(path) });
      },
      dropTry: () => { this.#calls++; if (this.#trying) this.drops++; this.#trying = false; },
      trySeconds: () => 5, tryError: () => "", positionAt,
      analysisOf: path => this.after[pathKey(path)] ?? (pathKey(path) === pathKey(names.slice(0, path.length)) ? R.data.analysis[path.length] : undefined),
    };
    let mode!: LearnMode<Words>;
    this.end = $effect.root(() => {
      mode = new LearnMode<Words>({
        view: { ...view, kindOf: () => (this.kind ? { noun: "a word" } : null) }, review: () => R, game: () => this.#game, unit: () => unit, names: () => names, path: () => this.path, depth: () => 512,
        settings: () => this.settings, mapHint: () => this.map, rings, showBoard: () => this.looks++, go: p => this.go(p),
        playLine: async p => { this.played.push(pathKey(p)); this.go(p); }, ended: end => { this.ended.push(end); },
      });
    });
    this.mode = mode;
    flushSync();
  }
  /** The board goes to a position, as the view's setPath takes it there. */
  go(path: string[]) { this.mode.moved(path); this.path = path; }
  /** Another analysis of the game takes the place of the page's (Review again). It answers the moments that the mode opens
   *  on it. */
  another(): (Moment<Words> | null)[] {
    const opened: (Moment<Words> | null)[] = [];
    this.#game = { ...this.#game!, openMoment: m => { opened.push(m); } };
    flushSync();
    return opened;
  }
  /** The state of the mode once its effects have run. */
  get step() { flushSync(); return this.mode.state?.step ?? "closed"; }
}
