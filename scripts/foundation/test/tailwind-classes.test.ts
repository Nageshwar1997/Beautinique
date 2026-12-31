import assert from 'node:assert/strict';

import { describe, test } from 'vitest';

import { ROOT } from '../src/constants/paths.ts';
import {
  classCheck,
  emptyClassProblems,
  frontendSources,
  gradientTextProblems,
  writtenClasses,
} from '../src/tailwind-classes.ts';

// The frontend's sources are parsed and every class goes through Tailwind: seconds, not 5 s.
describe('Tailwind classes of the frontend (DS-2.1)', { timeout: 60_000 }, () => {
  test('every class in the packages, their playgrounds and the apps makes CSS', async () => {
    assert.deepEqual(await emptyClassProblems(ROOT), []);
  });

  test('a class of the design system makes CSS; one of Tailwind it took away does not', async () => {
    const makesCss = await classCheck(ROOT);
    for (const name of ['max-w-dialog', 'max-w-144', 'data-hovered:shadow-md', 'py-section']) {
      assert.equal(makesCss(name), true, name);
    }
    for (const name of ['max-w-xl', 'shadow-inner', 'inset-shadow-xs', 'pt-section', 'max-w-xl']) {
      assert.equal(makesCss(name), false, name);
    }
  });

  test('nothing on the brand gradient takes its own text color away (DS-2.11)', () => {
    assert.deepEqual(gradientTextProblems(frontendSources(ROOT)), []);

    const marks = `
      const Mark = () => <i className="bg-brand-gradient text-xl shadow-brand/30" />;
      const Dark = () => <i className="bg-brand-gradient text-brand-foreground" />;
      const Hovered = () => <i className="bg-brand-gradient data-hovered:text-foreground/80" />;
      const Plain = () => <i className="bg-brand text-brand-foreground" />;
    `;
    assert.deepEqual(gradientTextProblems({ 'marks.tsx': marks }), [
      'marks.tsx:3: text-brand-foreground on the brand gradient',
      'marks.tsx:4: data-hovered:text-foreground/80 on the brand gradient',
    ]);
  });

  test('classes are found where they are written, with their line', () => {
    const box = `
      import { EDGE } from './edge.ts';
      const RING = 'ring-1';
      const WIDTHS = { sm: 'w-1', lg: 'w-2' };
      const styles = tv({
        base: ['flex', { on: 'grid' }],
        variants: { size: { sm: 'h-1' } },
        compoundVariants: [{ size: 'sm', class: 'p-1' }],
        defaultVariants: { size: 'sm' },
      });
      export const Box = ({ size, tone, className }) => (
        <Row
          title="Save it"
          bodyClassName={\`m-1 \${RING} text-\${tone} m-2\`}
          className={cn(size === 'sm' ? 'gap-1' : EDGE, tone && 'gap-2', WIDTHS[size], className)}
          mark={styles({ className: 'gap-3' })}
        />
      );
    `;
    const edge = `export const EDGE = 'border';\nexport const LABEL = 'Not a class';`;
    const written = writtenClasses({ 'box.tsx': box, 'edge.ts': edge });
    assert.deepEqual(written.map(({ name }) => name).sort(), [
      'border',
      'flex',
      'gap-1',
      'gap-2',
      'gap-3',
      'grid',
      'h-1',
      'm-1',
      'm-2',
      'p-1',
      'ring-1',
      'w-1',
      'w-2',
    ]);
    assert.deepEqual(
      written.find(({ name }) => name === 'border'),
      { name: 'border', file: 'edge.ts', line: 1 },
    );
    assert.equal(written.find(({ name }) => name === 'p-1')?.line, 8);
  });
});
