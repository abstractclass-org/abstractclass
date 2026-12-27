/** Words or numbers as a list in a sentence: "a", "a and b", "a, b and c". */
export const listText = (items: readonly (string | number)[]) =>
  (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
