// The address of Mistak's preview, or undefined for none. It has a file of its own, so that a spec that needs nothing
// else of Mistak's does not load the review's code (mistak-review.ts).
export const MISTAK = process.env.MISTAK_BASE_URL;
