import { useMotionPreset } from '@beautinique/frontend-components';
import { m } from 'motion/react';
import type { ReactNode } from 'react';

/** A part of a page that comes up as the page appears, each `order` a moment after the last. */
export function RiseIn({
  order = 0,
  className,
  children,
}: {
  order?: number;
  className?: string;
  children: ReactNode;
}) {
  const preset = useMotionPreset();
  return (
    <m.div
      {...(className === undefined ? {} : { className })}
      initial={{ opacity: 0, y: preset.rise * 2 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { ...preset.enter, delay: order * preset.stagger * 2 },
      }}
    >
      {children}
    </m.div>
  );
}
