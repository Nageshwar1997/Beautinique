const COUNT = new Intl.NumberFormat('en-IN');

/**
 * "1,23,456": how the pages of the staff write a count (docs/RULES.md CR-30). A file of its own, so
 * that a page which only counts does not load the forms of the areas.
 */
export const formatCount = (count: number): string => COUNT.format(count);

/** "Once" or "1,234 times". */
export function times(count: number): string {
  return count === 1 ? 'Once' : `${formatCount(count)} times`;
}
