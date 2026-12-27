/** The film's shape, from the page's address: wide (LinkedIn, YouTube) or `?tall` (Shorts, stories). */
export const TALL = new URLSearchParams(location.search).has('tall');
export const [WIDTH, HEIGHT] = TALL ? [1080, 1920] : [1920, 1080];
