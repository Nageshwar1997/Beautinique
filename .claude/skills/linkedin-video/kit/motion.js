// Time helpers. A scene is a function of time only, so the same second always gives the same frame.
export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const mix = (from, to, p) => from + (to - from) * p;

/** 0 before `start`, 1 after `start + length`, a soft start and stop between them. */
export const ease = (t, start, length) => {
  const p = clamp((t - start) / length);
  return p * p * p * (p * (p * 6 - 15) + 10);
};
/** Like `ease`, but quick at first and slow at the end: for things that arrive. */
export const arrive = (t, start, length) => 1 - (1 - clamp((t - start) / length)) ** 3;
/** 0, up to 1 in the middle, and back to 0: for a glow or a small press. */
export const pulse = (t, start, length) => Math.sin(Math.PI * clamp((t - start) / length)) ** 2;
