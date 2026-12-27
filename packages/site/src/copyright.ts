// The copyright line of every site: its code, text and design. Each site shows it in its footer and on its notices
// page. This file holds it once, and each site's own module re-exports it. The holder's name stands in this line
// alone: the hooks' check of private words allows exactly this line in this file, so keep its form, and keep the
// comments free of the name.
export const SITE_COPYRIGHT = "© 2026 Yshan";

/** The holder's name alone, with no sign and no year: the author that the sites' userscripts name. */
export const COPYRIGHT_HOLDER = SITE_COPYRIGHT.replace(/^© \d+ /, "");
