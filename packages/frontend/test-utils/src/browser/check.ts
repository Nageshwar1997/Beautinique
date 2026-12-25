import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';

// The real browser check of a playground page (D-475): accessibility with axe in every theme
// (AC-FRONTEND-KIT-1, RT-27, DS-8.1), reflow at every screen width (RT-28), focus never hidden
// under a sticky or fixed bar (DS-8.3) and nothing left moving with reduced motion (DS-4.12).

export interface Viewport {
  width: number;
  height: number;
}

/** RULES RT-28 (D-473): 320 only has to reflow; the design starts at 350. */
export const VIEWPORTS: readonly Viewport[] = [
  { width: 320, height: 640 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

/** A phone and a desktop: axe and the focus walk give the same answer at the widths between. */
export const CHECK_VIEWPORTS: readonly Viewport[] = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];

export interface ThemeCase {
  name: string;
  theme: 'light' | 'dark';
  highContrast: boolean;
}

/** The four themes of `frontend-styles` (DS-3.1, DS-3.6), set on <html> as the app sets them. */
export const THEMES: readonly ThemeCase[] = [
  { name: 'light', theme: 'light', highContrast: false },
  { name: 'dark', theme: 'dark', highContrast: false },
  { name: 'light high contrast', theme: 'light', highContrast: true },
  { name: 'dark high contrast', theme: 'dark', highContrast: true },
];

/** WCAG 2.2 AA; axe leaves the 2.2 rules (such as `target-size`) out unless asked (D-425). */
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] as const;

const FAILING_IMPACTS: ReadonlySet<string> = new Set(['serious', 'critical']);

/** More focusable things than a playground page has; the walk stops when focus comes back. */
const MAX_TABS = 200;

export interface CheckOptions {
  /**
   * Waits after every load until the page shows what is to be checked. An app needs it: at its load
   * event it still starts, and a spinner has nothing wrong.
   * @default the page shows an `h1`
   */
  ready?: (page: Page) => Promise<void>;
}

/** How long a page may take to its `h1`. */
const SHOWS_WITHIN_MS = 10_000;

/** A page with no `h1` in time: nothing is wrong on an empty page, so that is the problem itself. */
class ShowsNothing extends Error {
  constructor() {
    super(`the page shows no h1 within ${String(SHOWS_WITHIN_MS / 1000)} seconds`);
  }
}

async function showsHeading(page: Page): Promise<void> {
  const heading = page.getByRole('heading', { level: 1 }).first();
  await heading.waitFor({ timeout: SHOWS_WITHIN_MS }).catch(() => {
    throw new ShowsNothing();
  });
}

/**
 * Checks one page and returns every problem as a sentence; an empty list means it passed. The page
 * is loaded again for each part, so the parts do not change each other's state. An error that a
 * script of the page threw meanwhile is a problem too.
 */
export async function checkPlayground(
  page: Page,
  path: string,
  options: CheckOptions = {},
): Promise<string[]> {
  const errors = new Set<string>();
  const onError = (error: Error) => {
    errors.add(`an error in the page: ${error.message}`);
  };
  page.on('pageerror', onError);
  try {
    const problems = await checkParts(page, path, options);
    return [...errors, ...problems];
  } catch (error) {
    if (!(error instanceof ShowsNothing)) throw error;
    return [...errors, error.message];
  } finally {
    page.off('pageerror', onError);
  }
}

async function checkParts(page: Page, path: string, options: CheckOptions): Promise<string[]> {
  const problems: string[] = [];
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  problems.push(...(await checkReflow(page, path, options)));
  for (const viewport of CHECK_VIEWPORTS) {
    problems.push(...(await checkFocus(page, path, viewport, options)));
  }
  // axe sees the page at rest: with reduced motion nothing is half faded in or on its way.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const viewport of CHECK_VIEWPORTS) {
    problems.push(...(await checkAxe(page, path, viewport, options)));
  }
  problems.push(...(await checkReducedMotion(page, path, options)));
  await page.emulateMedia({ reducedMotion: null });
  return problems;
}

async function load(
  page: Page,
  path: string,
  viewport: Viewport,
  { ready = showsHeading }: CheckOptions,
): Promise<void> {
  await page.setViewportSize(viewport);
  await page.goto(path);
  await ready(page);
  await settle(page);
}

// Fonts loaded and every animation with an end (a transition, an entrance) finished.
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const finite = document.getAnimations().filter((animation) => {
      const end = animation.effect?.getComputedTiming().endTime;
      return typeof end === 'number' && Number.isFinite(end);
    });
    await Promise.all(finite.map((animation) => animation.finished.catch(() => undefined)));
  });
}

async function checkReflow(page: Page, path: string, options: CheckOptions): Promise<string[]> {
  const problems: string[] = [];
  const [first] = VIEWPORTS;
  if (first) await load(page, path, first, options);
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    if (width > viewport.width) {
      problems.push(
        `reflow at ${String(viewport.width)} px: the page is ${String(width)} px wide and scrolls sideways`,
      );
      continue;
    }
    for (const cut of await page.evaluate(inspectCutOff)) {
      problems.push(`reflow at ${String(viewport.width)} px: ${cut}`);
    }
  }
  return problems;
}

/**
 * The text and controls that go past a side of the screen where nothing can scroll to them, each as
 * a sentence: a part of the page that clips (`overflow: hidden`) keeps the page as wide as the
 * screen, and what does not fit is lost. Runs in the page: `page.evaluate(inspectCutOff)`.
 */
export function inspectCutOff(): string[] {
  const screen = document.documentElement.clientWidth;
  const goesPast = (rect: DOMRect) =>
    rect.width > 1 && rect.height > 1 && (rect.left < -1 || rect.right > screen + 1);
  // Not seen by anyone, in a box that scrolls, or cut on purpose: an ellipsis, and the box of 1 px
  // of a text for screen readers.
  const isMeant = (element: Element) => {
    if (element.closest('[aria-hidden="true"], [inert]') !== null) return true;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return true;
    for (let box: Element | null = element; box !== null; box = box.parentElement) {
      const { overflowX, textOverflow } = getComputedStyle(box);
      if (box === document.body || overflowX === 'visible') continue;
      if (textOverflow === 'ellipsis' || box.clientWidth <= 1) return true;
      if (overflowX !== 'hidden' && overflowX !== 'clip' && box.scrollWidth > box.clientWidth) {
        return true;
      }
    }
    return false;
  };
  const cut: string[] = [];
  for (const element of document.body.querySelectorAll('*')) {
    // Text by its lines, not its box: a word that does not fit goes past the box it is in.
    const rects = [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim() !== '')
      .flatMap((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return [...range.getClientRects()];
      });
    if (element.matches('a, button, input, select, textarea, img, [tabindex="0"]')) {
      rects.unshift(element.getBoundingClientRect());
    }
    const lost = rects.find(goesPast);
    if (lost === undefined || isMeant(element)) continue;
    const name = (element.getAttribute('aria-label') ?? element.textContent).trim().slice(0, 40);
    cut.push(
      `<${element.tagName.toLowerCase()}> "${name}" is cut off, it goes from ${String(Math.round(lost.left))} to ${String(Math.round(lost.right))} px`,
    );
  }
  return cut;
}

interface FocusStep {
  key: string;
  label: string;
  hidden: boolean;
}

async function checkFocus(
  page: Page,
  path: string,
  viewport: Viewport,
  options: CheckOptions,
): Promise<string[]> {
  await load(page, path, viewport, options);
  const problems: string[] = [];
  const seen = new Set<string>();
  for (let step = 0; step < MAX_TABS; step += 1) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(inspectFocus);
    if (focus === null || seen.has(focus.key)) break;
    seen.add(focus.key);
    if (focus.hidden) {
      problems.push(
        `focus at ${String(viewport.width)} px: ${focus.label} is hidden under a sticky or fixed element`,
      );
    }
  }
  return problems;
}

// Runs in the page. Hidden (WCAG 2.4.11) means a sticky or fixed box covers the focused element
// whole and is on top of it at its centre.
function inspectFocus(): FocusStep | null {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement) || element === document.body) return null;
  // A number per element, so the walk knows when focus has come round to one it has seen.
  const state = window as unknown as { focusIds?: Map<Element, number> };
  state.focusIds ??= new Map();
  if (!state.focusIds.has(element)) state.focusIds.set(element, state.focusIds.size + 1);
  const rect = element.getBoundingClientRect();
  const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const hidden = [...document.body.querySelectorAll('*')].some((box) => {
    if (box === element || box.contains(element) || element.contains(box)) return false;
    const position = getComputedStyle(box).position;
    if (position !== 'fixed' && position !== 'sticky') return false;
    const cover = box.getBoundingClientRect();
    const covers =
      cover.width > 0 &&
      cover.height > 0 &&
      cover.left <= rect.left &&
      cover.right >= rect.right &&
      cover.top <= rect.top &&
      cover.bottom >= rect.bottom;
    return covers && top !== null && box.contains(top);
  });
  const name = (element.getAttribute('aria-label') ?? element.textContent).trim();
  return {
    key: String(state.focusIds.get(element)),
    label: `<${element.tagName.toLowerCase()}>${name ? ` "${name.slice(0, 40)}"` : ''}`,
    hidden,
  };
}

async function checkAxe(
  page: Page,
  path: string,
  viewport: Viewport,
  options: CheckOptions,
): Promise<string[]> {
  await load(page, path, viewport, options);
  const problems: string[] = [];
  for (const themeCase of THEMES) {
    await page.evaluate(({ theme, highContrast }) => {
      const root = document.documentElement;
      root.setAttribute('data-theme', theme);
      if (highContrast) root.setAttribute('data-contrast', 'more');
      else root.removeAttribute('data-contrast');
    }, themeCase);
    await settle(page);
    const results = await new AxeBuilder({ page }).withTags([...AXE_TAGS]).analyze();
    for (const violation of results.violations) {
      if (!FAILING_IMPACTS.has(violation.impact ?? '')) continue;
      const targets = violation.nodes
        .slice(0, 3)
        .map((node) => node.target.join(' '))
        .join(', ');
      problems.push(
        `axe at ${String(viewport.width)} px, ${themeCase.name}: ${violation.id} (${String(violation.impact)}) on ${targets}`,
      );
    }
  }
  return problems;
}

async function checkReducedMotion(
  page: Page,
  path: string,
  { ready = showsHeading }: CheckOptions,
): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(path);
  await ready(page);
  const running = await page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return document
      .getAnimations()
      .filter((animation) => {
        if (animation.playState !== 'running') return false;
        const timing = animation.effect?.getComputedTiming();
        return timing !== undefined && Number(timing.activeDuration) > 0;
      })
      .map((animation) => {
        const target = (animation.effect as KeyframeEffect | null)?.target;
        const name =
          animation instanceof CSSAnimation ? animation.animationName : animation.constructor.name;
        return `${name} on <${target?.tagName.toLowerCase() ?? 'unknown'}>`;
      });
  });
  return running.map((name) => `reduced motion: ${name} still moves`);
}
