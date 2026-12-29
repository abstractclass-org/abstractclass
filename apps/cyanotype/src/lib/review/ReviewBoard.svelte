<script lang="ts">
  // Blueprints' board in the review and on the Analysis board (design 33): the view's board (@abstractclass/review/
  // game.ts, BoardProps) as Cyanotype's board takes it (board/Board.svelte). Each move goes to the board with what
  // the board draws of it: a move played with what it did (the engine's describe_game), and a candidate or a line's
  // move that the rules have not played yet on its anchor hex, with no captures. The hands go in a panel over the board
  // on a computer, and under it in one column (keptPanel.svelte.ts), as on Practice, with the panel's place and size
  // kept in this browser. The area map's switch and legend take the strip along the field's foot. The moves of the turn
  // so far are marked together: the last move and an earlier one of its turn. In learning from mistakes, the game's turn
  // (`ghost`) draws faintly from the hands at its start (learnHints.ts), and the last hint's ring marks a hex or a
  // cell. The player's notes go to the board as they are: the view keeps them by position, and gives none while a
  // preview shows another position.
  import type { BoardProps } from "@abstractclass/review/game.ts";
  import Board, { type BoardCandidate, type BoardLabel } from "../board/Board.svelte";
  import { turnInHands, type HandHex, type Player } from "../board/position.ts";
  import { handsPlace, keptPanel } from "../board/keptPanel.svelte.ts";
  import { moveName, moves } from "../game/notation.ts";
  import { markedMoves, moveBefore, type Blueprints } from "./blueprints.ts";
  import { boardLine } from "./boardLine.ts";
  import { hexAtStart, turnAtStart } from "./learnHints.ts";

  let { position, last, earlier, candidates, pointed, line, wholeLine, marks, layers, input, inputOn, underLine, areaMap, areaOf,
        oncandidate, oncandidateclick, onpointat, mapControls, notes, onnotes, ghost, ring }: BoardProps<Blueprints> = $props();

  const hands = handsPlace();
  const panel = keptPanel();

  const boardCandidates = $derived(candidates.map((c): BoardCandidate =>
    ({ name: moveName(c.move), move: moveBefore(c.move, position.player, position.blueprints), rank: c.rank, note: c.note })));
  const boardLines = $derived(line ? boardLine(line, position.blueprints) : null);
  const wholeLines = $derived(wholeLine ? boardLine(wholeLine, position.blueprints) : null);
  // The moves of the turn so far before the last one, each edit where its cell is in the position's hands
  const before = $derived(turnInHands(earlier.map(m => m.drawn), last?.drawn ?? null, position.blueprints));
  // The quality labels of the turn just played, in its order, on its moves as they were played (the last move and the
  // earlier one of its turn), else where they stand in the position's hands.
  const turn = $derived([...earlier.map((m, k) => ({ edge: m.edge, drawn: before[k] })), ...(last ? [last] : [])]);
  const labels = $derived(!layers.marks ? [] : markedMoves(marks, turn).map(({ mark, on }): BoardLabel => ({
    move: on?.drawn ?? moveBefore(mark.move, last?.player ?? position.player, position.blueprints),
    label: mark.label, note: mark.note,
  })));
  /** The place in the position's own hand of a hex of the hand after the line's moves drawn: the player can begin a move
   *  there while the opponent's answer shows (Hedge School's design 35, item 3), and not while any other line does. */
  const startHex = (player: Player, at: HandHex) =>
    hexAtStart(at, position.blueprints[player], (line ?? []).flatMap(l => (l.step && l.player === player ? [l.move] : [])));
</script>

<Board {position} last={last?.drawn ?? null} earlier={before} candidates={boardCandidates}
       pointed={pointed && moveName(pointed)} line={boardLines} wholeLine={wholeLines}
       layers={{ candidates: layers.candidates }} {input} {inputOn} hands={hands.current} bind:place={panel.place} bind:size={panel.size}
       {labels} {areaMap} {areaOf} controls={mapControls} {notes} {onnotes}
       ghost={turnAtStart(underLine ?? ghost ?? [], position.player, position.blueprints)} {ring} startHex={underLine ? startHex : undefined}
       oncandidate={name => oncandidate(name ? moves.parseMove(name) : null)}
       oncandidateclick={name => oncandidateclick(moves.parseMove(name))}
       onhexat={at => onpointat(at && !at.hand ? at.hex : null)} />
