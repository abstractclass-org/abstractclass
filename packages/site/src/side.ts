// The players' colours as Tailwind classes, by player (0 Blue, 1 Red). Whole class names, so that Tailwind finds them.
// A fill has the side's rim inside it, a text on the page the side's ink, and a text on the fill the side's own (the
// tokens of site.css: Hedge School's and Cyanotype's are the side's colour, with white text and no rim).
export const SIDE_BG = ["bg-blue shadow-[inset_0_0_0_1px_var(--blue-edge)]",
                        "bg-red shadow-[inset_0_0_0_1px_var(--red-edge)]"] as const;
export const SIDE_TEXT = ["text-blue-ink", "text-red-ink"] as const;
export const SIDE_BORDER = ["border-blue-ink", "border-red-ink"] as const;
export const SIDE_ON = ["text-on-blue", "text-on-red"] as const;
