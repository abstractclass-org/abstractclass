// Not in the early access (design 33, "Decision", item 11): its address leads home, as Hedge School's engine lab does.
import { redirect } from "@sveltejs/kit";
import { EARLY_ACCESS } from "@abstractclass/site/edition.ts";

export const load = () => {
  if (EARLY_ACCESS) redirect(307, "/");
};
