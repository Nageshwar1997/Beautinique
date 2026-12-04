/** Why the copy script refused an icon or a set; the message names the icon and the reason. */
export class CopyError extends Error {
  override readonly name = 'CopyError';
}
