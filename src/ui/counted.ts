/** A number and what it counts, such as "1 node" or "2,000 nodes". */
export const counted = (n: number, word: string): string =>
  `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`
