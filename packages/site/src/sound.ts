// Move sounds (Hedge School's design 08), on every site: a move has one sound, and a move that removes the other
// player's edges or cells has another, the removal's (Enclosure's edge that cuts, Blueprints' placement that captures,
// Tak's stack move that covers an opponent's piece), from a set that the display settings choose. Each site serves the
// clips from its own static folder, at the paths below: Cyanotype's are Hedge School's, byte for byte (its
// sound.test.ts).
// - Button (the default), from Pixabay under the Pixabay Content License: "Button Press" by DRAGON-STUDIO (382713) for
//   a move, "Select Button UI" by Emilianodleon (395763) for a removal.
// - Pencil: two strokes from "Pencil_lines" by tmkappelt (freesound.org/s/85702, CC0), each without its first 60 ms
//   of quiet scratching: the one from 1.24 seconds for a move, the one from 0.72 seconds for a removal, played 12%
//   faster (two semitones higher). The recording's strokes are about as bright as each other, so the speed makes the
//   removal's higher pitch.
// Each sound is fixed, so that a removal is told by ear. Browsers start sound only after the visitor's first click or
// key.

interface Clip {
  url: string;
  rate: number; // the playback speed, which also sets the pitch
}

// The files keep Hedge School's names: `edge` for a move, `cut` for a removal.
export const MOVE_SOUNDS = {
  button: { move: { url: "/sounds/button/edge.mp3", rate: 1 }, removal: { url: "/sounds/button/cut.mp3", rate: 1 } },
  pencil: { move: { url: "/sounds/pencil/edge.mp3", rate: 1 }, removal: { url: "/sounds/pencil/cut.mp3", rate: 1.12 } },
} satisfies Record<string, Record<"move" | "removal", Clip>>;
export type MoveSound = keyof typeof MOVE_SOUNDS;
/** The sets' names in the display settings, in their order there. The choice shows when there are two or more. */
export const MOVE_SOUND_NAMES: Record<MoveSound, string> = { button: "Button", pencil: "Pencil" };
/** Whether a kept value is one of the sets (the display settings' `isSound`). */
export const isMoveSound = (s: unknown): s is MoveSound => typeof s === "string" && s in MOVE_SOUNDS;

const KINDS = ["move", "removal"] as const;
let ctx: AudioContext | null = null;
/** A clip's download, and its decoded sound from the first move on. */
interface Load { file: Promise<ArrayBuffer>; sound?: Promise<AudioBuffer> }
const loads = new Map<string, Load>(); // by the clip's address: under way, or done

function audio(): AudioContext | null {
  try {
    return (ctx ??= new AudioContext());
  } catch {
    return null; // no Web Audio here: silence
  }
}

async function download(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.arrayBuffer();
}

/** A clip's load, started if there is none. One whose download or decoding fails is dropped, so that the next move
 *  starts it again. */
function load(url: string): Load {
  let l = loads.get(url);
  if (!l) {
    l = { file: download(url) };
    loads.set(url, l);
    dropIfFails(url, l, l.file);
  }
  return l;
}
function dropIfFails(url: string, l: Load, part: Promise<unknown>) {
  part.catch(() => { if (loads.get(url) === l) loads.delete(url); });
}

/** Fetches a set's two sounds ahead, so that the first move's sound is not late. Decoding waits for the first sound. */
export function preload(set: MoveSound) {
  for (const kind of KINDS) load(MOVE_SOUNDS[set][kind].url);
}

/** A clip's sound, decoded once. */
function decoded(a: AudioContext, url: string): Promise<AudioBuffer> {
  const l = load(url);
  if (!l.sound) {
    l.sound = l.file.then(data => a.decodeAudioData(data));
    dropIfFails(url, l, l.sound);
  }
  return l.sound;
}

let latestCall = 0; // of playMove, and of dropWaiting
/** Drops a sound that has not started: the "Move sounds" switch went off. */
export const dropWaiting = () => { latestCall++; };

/** A move's sound at a volume from 0 to 1: the set's sound for a move, or for a move that removes the other player's
 *  edges or cells (`removal`). A later call drops a sound that has not started, so that the sounds of several moves do
 *  not start at once when a slow load ends. Nor do those of the moves before the visitor's first click or key (a
 *  Practice game that the page resumes on the bot's turn): until then the browser keeps the context suspended, and a
 *  resume's promise waits. The first call after it resumes the context, which settles the earlier promises too, and
 *  only that call's sound plays. */
export async function playMove(volume: number, set: MoveSound, removal = false) {
  const call = ++latestCall;
  const a = audio();
  if (!a) return;
  const running = a.state === "suspended" ? a.resume() : undefined;
  if (volume <= 0) return;
  for (const kind of KINDS) void decoded(a, MOVE_SOUNDS[set][kind].url); // the other sound too, ready for its move
  const clip = MOVE_SOUNDS[set][removal ? "removal" : "move"];
  try {
    const [sound] = await Promise.all([decoded(a, clip.url), running]);
    if (call !== latestCall) return;
    const src = a.createBufferSource();
    src.buffer = sound;
    src.playbackRate.value = clip.rate;
    const gain = a.createGain();
    gain.gain.value = volume;
    src.connect(gain).connect(a.destination);
    src.start();
  } catch {
    // this move is silent, and the next one tries the clip again (load)
  }
}
