// The board's layers (Board.svelte), apart from the component, so that the review's display settings
// (review/display.ts) load in Node too.
export interface BoardLayers { regions: boolean; protected: boolean; candidates: boolean; marks: boolean; coordinates: boolean }
export const DEFAULT_LAYERS: BoardLayers = { regions: true, protected: true, candidates: true, marks: true, coordinates: true };
