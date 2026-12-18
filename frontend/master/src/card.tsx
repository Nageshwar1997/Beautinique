import { cn, useMotionPreset } from '@beautinique/frontend-components';
import { m } from 'motion/react';
import type { ReactNode } from 'react';

/** A card of a page, rising in after the one before it (the Access and Settings pages). */
export function Card({
  id,
  title,
  index,
  aside,
  className,
  children,
}: {
  id: string;
  title: string;
  index: number;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const preset = useMotionPreset();
  return (
    <m.section
      aria-labelledby={id}
      initial={{ opacity: 0, y: preset.rise }}
      animate={{ opacity: 1, y: 0, transition: { ...preset.enter, delay: index * preset.stagger } }}
      className={cn(
        'flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 shadow-sm sm:p-6',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="text-lg font-semibold">
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </m.section>
  );
}
