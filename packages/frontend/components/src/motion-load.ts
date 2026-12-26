// Every `m` component is drawn in its first state (`opacity: 0`) and waits there for motion's
// features, which come in a chunk of their own (D-498). Refused or slow, that chunk would leave a
// sign-in form, a page or a dialog unseen, though it is there and takes the focus. So the chunk is
// asked for again, and meanwhile `<html data-motion-late>` shows what waits: the rule is in
// `frontend-styles` (theme.css), and a sheet's, whose way in has no opacity, is its own class.

/** How often the chunk is asked for in all, and how long after a failure. */
const TRIES = 6;
const AGAIN_MS = 2_000;
/** How long the page waits for its first animation before it is shown without one. */
const LATE_MS = 1_000;
/** The features have come: the longest way in is over by then, a long list's last row too. */
const SETTLE_MS = 1_500;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Motion's features from `ask`, with the page marked while they are late. */
export async function loadMotion<T>(ask: () => Promise<T>): Promise<T> {
  const page = document.documentElement.dataset;
  const mark = () => {
    page.motionLate = '';
  };
  const late = setTimeout(mark, LATE_MS);
  for (let tries = 1; ; tries += 1) {
    try {
      const features = await ask();
      clearTimeout(late);
      if (page.motionLate !== undefined) {
        setTimeout(() => {
          delete page.motionLate;
        }, SETTLE_MS);
      }
      return features;
    } catch (error) {
      mark();
      if (tries === TRIES) throw error;
      await wait(AGAIN_MS);
    }
  }
}
