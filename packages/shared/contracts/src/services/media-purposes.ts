// The purposes of the files (D-495), in a file of their own: an owner service's contract file makes
// its purposes with `defineMediaPurpose` of media's, so media's cannot take them in itself.
import { catalogMediaPurposes } from './catalog.ts';
import type { MediaPurpose } from './media.ts';

/**
 * The purposes of the files, each joined by its owner module's PR (D-495): the documents of a
 * seller's application are the first (D-552 rule 8).
 */
export const MEDIA_PURPOSES: readonly MediaPurpose[] = Object.freeze([
  ...Object.values(catalogMediaPurposes),
]);
