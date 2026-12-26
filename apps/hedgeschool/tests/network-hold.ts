// The engine's network while it loads (design 06, item 7): a test holds the network's files, reads the engine header
// while it says that the network loads, then lets the files go. tests/network-loading.spec.ts and the layout test's
// cases "layout of /openings" and "layout of a review" use it. The hold of one network's file (network-choice.ts,
// holdNetwork) is made from the same hold, holdFiles.
import type { Page, Route } from "@playwright/test";

/** The engine header's words while the network loads (NETWORK_LOADS in packages/review/src/ReviewView.svelte). */
export const NETWORK_WORDS = "Loading the engine's network…";

/** A network's file held until `release` runs. `asked` says whether the page asked for it. */
export type Held = { asked: () => boolean; release: () => void };
/** Holds each request for the file of a network (packages/engine/src/client.ts, checked) whose id matches `id`, a
 *  regular expression's text, until `release` runs. Then `then` answers the request. A later hold comes first: the
 *  route added last answers first. */
export async function holdFiles(page: Page, id: string, then: (route: Route) => Promise<void>): Promise<Held> {
  let release!: () => void, asked = false;
  const released = new Promise<void>(resolve => (release = resolve));
  await page.route(new RegExp(`/engine/${id}/model[^/]*$`), async route => {
    asked = true;
    await released;
    await then(route);
  });
  return { asked: () => asked, release };
}

/** Holds every network's file until the function that it gives runs. Each download then goes on, and one that cannot
 *  go on fails the test. */
export async function holdNetworks(page: Page) {
  return (await holdFiles(page, "[^/]+", route => route.continue())).release;
}

/** The engine header's line: the engine's switch, the position's search bar, the visits and the gear. It waits for the
 *  page to show the line, which can take long on a busy machine. */
export async function headerLine(page: Page) {
  const bar = page.getByRole("progressbar", { name: "This position's search" });
  await bar.waitFor({ timeout: 60_000 });
  return bar.locator("..");
}
