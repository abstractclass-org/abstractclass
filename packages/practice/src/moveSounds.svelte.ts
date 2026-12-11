// The display settings that Practice shares with the review (Hedge School's design 08), as the page's state, and the
// sound of a move: kept in this browser at each change, each change counted as a feature used (Hedge School's design
// 17), and the chosen sound fetched ahead. Call it while the page's component starts: its effects live as long as the
// page.
import { playMove, preload, type MoveSound } from "@abstractclass/site/sound.ts";

/** The move sounds' settings, in a site's display settings. */
export interface SoundDisplay { sound: boolean; moveSound: MoveSound; volume: number }

/** What the sounds read of the practice's page (PracticePage, page.svelte.ts). */
interface SoundPage<Move> {
  game: { played: readonly Move[]; status: string } | null;
  viewAt: number | null;
  used(feature: string): void;
}

/** The settings that `store` keeps, and `hear`, a move's sound, which the page plays for a step forward (PracticeSite's
 *  `forward`). `removes`: the move removes the other player's edges or cells, and has the removal's sound (sound.ts).
 *  `page` gives the page, which may be made after this. */
export function practiceDisplay<D extends SoundDisplay, Move>(store: { load(): D; save(display: D): void },
                                                              page: () => SoundPage<Move>, removes: (move: Move) => boolean) {
  const display = $state<D>(store.load());
  const hear = (move: Move) => { if (display.sound) void playMove(display.volume, display.moveSound, removes(move)); };
  let was = $state.snapshot(display) as D;
  $effect(() => {
    const now = $state.snapshot(display) as D;
    store.save(now);
    for (const k of Object.keys(now) as (keyof D & string)[])
      if (JSON.stringify(now[k]) !== JSON.stringify(was[k])) page().used(`display ${k}`);
    was = now;
  });
  $effect(() => { if (display.sound) preload(display.moveSound); });
  // A new move's sound, for both sides' moves, while the board shows the latest position: not for the moves that a
  // game's start replays.
  let heard = 0;
  $effect(() => {
    const { game, viewAt } = page(), played = game?.played ?? [];
    if (played.length > heard && game?.status !== "starting" && viewAt === null) hear(played[played.length - 1]);
    heard = played.length;
  });
  return { display, hear };
}
