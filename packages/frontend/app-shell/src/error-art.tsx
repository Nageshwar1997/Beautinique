import { cn, useReducedMotionWish } from '@beautinique/frontend-components';
import { m, type Transition } from 'motion/react';
import type { CSSProperties } from 'react';

// The art of the full-page states (not found, an error, the wake screen), all decorative and hidden
// from screen readers: a big code whose zeros are powder compacts, soft powder clouds and specks
// behind it (D-511). It is drawn with CSS shapes, not SVG (icons alone are SVG, CR-26), and every
// colour is a theme token, so it follows light, dark and high contrast. It moves on its own only as
// decoration, with `transform` and `opacity`; with reduced motion it stands still (DS-4.12).

/** An endless, gentle loop. */
const loop = (duration: number, delay = 0): Transition => ({
  duration,
  delay,
  repeat: Infinity,
  ease: 'easeInOut',
});

// A compact is drawn on a 200-unit square, its centre at 0; the pan inside is 144 units across.
// These turn the drawing's units into the CSS percentages of the box they sit in.
const PAN = 72;
const inCompact = (unit: number) => `${String((unit + 100) / 2)}%`;
const inPan = (unit: number) => `${String(((unit + PAN) / (PAN * 2)) * 100)}%`;
const panSize = (unit: number) => `${String((unit / (PAN * 2)) * 100)}%`;

/** A circle of the pan, centred, `radius` units. */
const panRing = (radius: number): CSSProperties => ({
  width: panSize(radius * 2),
  height: panSize(radius * 2),
  left: inPan(-radius),
  top: inPan(-radius),
});

/** Loose powder left in the empty pan, as [x, y, radius]. */
const LOOSE = [
  [-18, 30, 2.6],
  [-4, 42, 1.8],
  [-34, 14, 1.6],
  [6, 24, 1.2],
  [-26, 46, 1.4],
] as const;
/** Cracks through the pressed powder, as lines of [x, y] points from one spot near the middle. */
const CRACKS = [
  [
    [6, -4],
    [24, -22],
    [30, -44],
    [46, -52],
  ],
  [
    [6, -4],
    [-16, 6],
    [-36, -4],
    [-62, 10],
  ],
  [
    [6, -4],
    [12, 20],
    [30, 34],
    [48, 46],
  ],
  [
    [-16, 6],
    [-22, 30],
    [-40, 44],
  ],
] as const;
/** The piece that broke off at the lower right, as [x, y] points. */
const CHUNK = [
  [30, 34],
  [48, 46],
  [58, 30],
  [44, 22],
] as const;
/** Crumbs fallen from it: [x, y, radius, delay in seconds]. */
const CRUMBS = [
  [76, 64, 7, 0.45],
  [96, 82, 5, 0.6],
  [62, 90, 5.5, 0.7],
  [108, 100, 3.5, 0.82],
  [84, 108, 4, 0.9],
  [120, 112, 2.5, 0.98],
] as const;
/** A four-point star. */
const STAR = 'polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%)';

const METAL =
  'bg-[linear-gradient(135deg,rgb(var(--surface-rgb))_0%,rgb(var(--border-strong-rgb))_45%,rgb(var(--surface-muted-rgb))_60%,rgb(var(--border-strong-rgb))_100%)]';
/** Light from the top left, on powder and on bare metal alike. */
const GLARE = 'bg-[radial-gradient(80%_80%_at_32%_28%,rgb(var(--white-rgb)/0.6),transparent_55%)]';
/** The pan's edge in shade. */
const WELL = 'bg-[radial-gradient(closest-side,transparent_80%,rgb(var(--black-rgb)/0.28))]';

/** One straight piece of a crack, from (x1, y1) to (x2, y2) in pan units, `thick` units wide. */
function segment(
  [x1, y1]: readonly [number, number],
  [x2, y2]: readonly [number, number],
  thick: number,
  shift = 0,
): CSSProperties {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  return {
    left: inPan(x1 + shift),
    top: `calc(${inPan(y1 + shift)} - ${panSize(thick / 2)})`,
    width: panSize(length),
    height: panSize(thick),
    transformOrigin: `0 ${panSize(thick / 2)}`,
    transform: `rotate(${String(angle)}deg)`,
  };
}

/** Every straight piece of the cracks. */
const CRACK_PIECES = CRACKS.flatMap((line) =>
  line.slice(1).map((end, index) => [line[index] ?? end, end] as const),
);

/** The chunk's points as a `clip-path` on the pan. */
const CHUNK_HOLE = `polygon(${CHUNK.map(([x, y]) => `${inPan(x)} ${inPan(y)}`).join(', ')})`;

export interface CompactProps {
  /** A cracked compact spilling powder (an error), or an empty one (not found, waking). */
  cracked: boolean;
  className?: string;
}

/** A powder compact seen from above: a case in the brand gradient, then an empty or a cracked pan. */
export function Compact({ cracked, className }: CompactProps) {
  const still = useReducedMotionWish();
  // the empty compact floats; the cracked one jolts once, as it breaks
  const motion = still
    ? {}
    : cracked
      ? {
          animate: { rotate: [0, -7, 5, -2, 0] },
          transition: { duration: 0.6, delay: 0.25, ease: 'easeOut' } satisfies Transition,
        }
      : { animate: { y: ['0em', '-0.05em', '0em'] }, transition: loop(4) };
  const fall = (delay: number) =>
    still
      ? {}
      : {
          initial: { opacity: 0, y: '-0.12em' },
          animate: { opacity: 1, y: '0em' },
          transition: { duration: 0.45, delay, ease: 'easeIn' } satisfies Transition,
        };
  return (
    <m.span
      aria-hidden="true"
      data-compact={cracked ? 'cracked' : 'empty'}
      className={cn(
        'relative mx-[0.04em] inline-block size-[0.74em] shrink-0 drop-shadow-[0_0.06em_0.08em_rgb(var(--brand-rgb)/0.35)]',
        className,
      )}
      {...motion}
    >
      {/* the case, its glossy rim and the step down to the pan */}
      <span className="absolute inset-[2%] rounded-full bg-brand-gradient" />
      <span className="absolute inset-[4%] -rotate-[18deg] rounded-full border-[0.0185em] border-transparent [border-top-color:rgb(var(--white-rgb)/0.45)]" />
      <span className="absolute inset-[9%] rounded-full bg-overlay/20" />
      <span className="absolute inset-[14%] overflow-hidden rounded-full">
        {cracked ? (
          <>
            <span className="absolute inset-0 bg-accent" />
            <span
              className="absolute rounded-full border [border-color:rgb(var(--white-rgb)/0.2)]"
              style={panRing(56)}
            />
            {/* the hole the chunk left: bare metal */}
            <span className={`absolute inset-0 ${METAL}`} style={{ clipPath: CHUNK_HOLE }} />
            {CRACK_PIECES.map(([from, to]) => (
              <span
                key={`${String(from)}-${String(to)}`}
                className="absolute rounded-full bg-overlay/45"
                style={segment(from, to, 3.5)}
              />
            ))}
            {CRACK_PIECES.map(([from, to]) => (
              <span
                key={`${String(from)}-${String(to)}-lit`}
                className="absolute rounded-full [background-color:rgb(var(--white-rgb)/0.4)]"
                style={segment(from, to, 1, -1.2)}
              />
            ))}
          </>
        ) : (
          <>
            {/* bare metal, brushed rings, and the powder left along the lower left */}
            <span className={`absolute inset-0 ${METAL}`} />
            {[60, 46, 32, 18].map((radius) => (
              <span
                key={radius}
                className="absolute rounded-full border [border-color:rgb(var(--white-rgb)/0.15)]"
                style={panRing(radius)}
              />
            ))}
            <span className="absolute inset-0 bg-accent [mask-image:radial-gradient(44.4%_44.4%_at_55.6%_44.4%,transparent_99%,black_100%)]" />
            {LOOSE.map(([x, y, radius]) => (
              <span
                key={`${String(x)}-${String(y)}`}
                className="absolute rounded-full bg-accent"
                style={{
                  left: inPan(x - radius),
                  top: inPan(y - radius),
                  width: panSize(radius * 2),
                  height: panSize(radius * 2),
                }}
              />
            ))}
          </>
        )}
        <span className={`absolute inset-0 ${GLARE}`} />
        <span className={`absolute inset-0 ${WELL}`} />
      </span>
      {cracked ? (
        <>
          {/* the chunk, fallen and turned, then the crumbs after it */}
          <m.span
            className="absolute"
            style={{ left: '82%', top: '76%', width: '14%', height: '12%' }}
            {...fall(0.3)}
          >
            <span
              className="absolute inset-0 rotate-[18deg] bg-accent"
              style={{
                transformOrigin: '50% 66.7%',
                clipPath: 'polygon(0 50%, 64.3% 100%, 100% 33.3%, 50% 0)',
              }}
            />
          </m.span>
          {CRUMBS.map(([x, y, radius, delay]) => (
            <m.span
              key={`${String(x)}-${String(y)}`}
              className="absolute rounded-full bg-accent"
              style={{
                left: inCompact(x - radius),
                top: inCompact(y - radius),
                width: `${String(radius)}%`,
                height: `${String(radius)}%`,
              }}
              {...fall(delay)}
            />
          ))}
        </>
      ) : (
        <>
          <Sparkle x={26} y={-28} size={28} delay={0} still={still} />
          <Sparkle x={-6} y={-48} size={14} delay={1.2} still={still} />
        </>
      )}
    </m.span>
  );
}

/** A star of light on the empty pan, `size` units across, centred at (x, y). */
function Sparkle({
  x,
  y,
  size,
  delay,
  still,
}: {
  x: number;
  y: number;
  size: number;
  delay: number;
  still: boolean;
}) {
  return (
    <span
      className="absolute"
      style={{
        left: inCompact(x - size / 2),
        top: inCompact(y - size / 2),
        width: `${String(size / 2)}%`,
        height: `${String(size / 2)}%`,
      }}
    >
      <m.span
        className="absolute inset-0 [background-color:rgb(var(--white-rgb))]"
        style={{ clipPath: STAR }}
        {...(still
          ? {}
          : {
              animate: { scale: [0.5, 1, 0.5], opacity: [0.35, 1, 0.35] },
              transition: loop(2.4, delay),
            })}
      />
    </span>
  );
}

export interface ErrorCodeProps {
  /** A short ASCII code, such as "404" or "Oops". */
  code: string;
  cracked: boolean;
  className?: string;
}

/** The big code: each 0 or O is a compact (empty, or cracked for errors); the rest stays text. */
export function ErrorCode({ code, cracked, className }: ErrorCodeProps) {
  const still = useReducedMotionWish();
  return (
    <m.div
      aria-hidden="true"
      data-error-code={code}
      className={cn(
        'flex items-center justify-center font-display text-[clamp(6rem,24vw,13rem)] leading-none font-semibold tracking-tight',
        className,
      )}
      {...(still
        ? {}
        : {
            initial: { opacity: 0, scale: 0.9 },
            animate: { opacity: 1, scale: 1 },
            transition: { duration: 0.5, ease: [0, 0, 0, 1] },
          })}
    >
      {/* codes are short ASCII, so one character per glyph */}
      {Array.from(code, (character, index) =>
        character === '0' || character === 'O' ? (
          <Compact key={`${String(index)}-compact`} cracked={cracked} />
        ) : (
          <span key={`${String(index)}-${character}`} className="px-[0.02em] text-brand-gradient">
            {character}
          </span>
        ),
      )}
    </m.div>
  );
}

/** Specks of powder as [x %, y %, size in rem, colour]. */
const SPECKS: readonly (readonly [number, number, number, 0 | 1 | 2])[] = [
  [6, 20, 0.35, 0],
  [14, 73, 0.5, 1],
  [21, 13, 0.3, 2],
  [27, 87, 0.4, 0],
  [33, 30, 0.25, 1],
  [9, 50, 0.3, 2],
  [40, 10, 0.45, 0],
  [46, 93, 0.3, 2],
  [58, 7, 0.35, 1],
  [63, 83, 0.5, 0],
  [70, 23, 0.3, 2],
  [76, 67, 0.4, 1],
  [83, 13, 0.5, 0],
  [88, 47, 0.3, 2],
  [94, 83, 0.4, 1],
  [97, 27, 0.25, 0],
  [52, 57, 0.22, 2],
  [18, 40, 0.22, 0],
  [80, 90, 0.25, 2],
  [3, 90, 0.35, 1],
];
const SPECK_COLOURS = ['bg-brand', 'bg-secondary', 'bg-accent'] as const;

/** The three clouds: where each sits, and when its drift starts. */
const CLOUDS = [
  { place: '-top-24 -left-20 size-80 bg-brand/20', delay: 0 },
  { place: 'top-1/4 -right-24 size-96 bg-secondary/15', delay: 2 },
  { place: '-bottom-28 left-1/4 size-80 bg-accent/20', delay: 3.6 },
];

/**
 * Soft powder clouds in the brand colours and specks that twinkle. Put it first in a `relative
 * isolate` box, with the content after it in a `relative` box, so the content sits on top.
 */
export function PowderBackdrop() {
  const still = useReducedMotionWish();
  return (
    <div
      aria-hidden="true"
      data-powder-backdrop=""
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {CLOUDS.map(({ place, delay }) => (
        <m.div
          key={place}
          className={`absolute rounded-full blur-3xl ${place}`}
          {...(still
            ? {}
            : {
                animate: { x: [0, 32, -12, 0], y: [0, -24, 16, 0], scale: [1, 1.08, 0.96, 1] },
                transition: loop(18, delay),
              })}
        />
      ))}
      {SPECKS.map(([x, y, size, colour], index) => (
        <m.span
          key={`${String(x)}-${String(y)}`}
          className={`absolute rounded-full ${SPECK_COLOURS[colour]}`}
          style={{
            left: `${String(x)}%`,
            top: `${String(y)}%`,
            width: `${String(size)}rem`,
            height: `${String(size)}rem`,
          }}
          {...(still
            ? {}
            : {
                animate: { opacity: [0.25, 1, 0.25] },
                transition: loop(3.2, (index % 4) * 0.8),
              })}
        />
      ))}
    </div>
  );
}
