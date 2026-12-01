// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { CopyError } from '../src/copy/errors.ts';
import { sanitizeBody } from '../src/copy/sanitize.ts';

const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.5"';

describe('sanitizeBody', () => {
  it('keeps the shapes of a clean icon, its attributes in order', () => {
    const nodes = sanitizeBody(
      'solar:close-linear',
      `<g ${STROKE} stroke-linecap="round"><path d="M19 5L5 19"/><circle cx="12" cy="12" r="10"/></g>`,
    );
    expect(nodes).toEqual([
      {
        name: 'g',
        attributes: [
          ['fill', 'none'],
          ['stroke', 'currentColor'],
          ['stroke-width', '1.5'],
          ['stroke-linecap', 'round'],
        ],
        children: [
          { name: 'path', attributes: [['d', 'M19 5L5 19']], children: [] },
          {
            name: 'circle',
            attributes: [
              ['cx', '12'],
              ['cy', '12'],
              ['r', '10'],
            ],
            children: [],
          },
        ],
      },
    ]);
  });

  it("draws a set's own stroke width at 1.5 px (Lucide's 2 px, DS-7.1)", () => {
    const [path] = sanitizeBody(
      'lucide:x',
      '<path fill="none" stroke="currentColor" stroke-width="2" d="M18 6L6 18"/>',
      { strokeWidthFrom: '2' },
    );
    expect(path?.attributes).toContainEqual(['stroke-width', '1.5']);
  });

  it('keeps the other allowed shapes and values', () => {
    const nodes = sanitizeBody(
      'test:shapes',
      `<g ${STROKE} stroke-linejoin="bevel" fill-rule="evenodd" clip-rule="nonzero" opacity=".5" transform="translate(1 2) rotate(45)">` +
        '<ellipse cx="1" cy="2" rx="3" ry="4"/><rect x="1" y="1" width="4" height="4" rx="1"/>' +
        '<line x1="0" y1="0" x2="1e1" y2="-2"/><polyline points="1,2 3,4"/><polygon points="0 0 1 1 2 0"/></g>',
    );
    expect(nodes[0]?.children.map((node) => node.name)).toEqual([
      'ellipse',
      'rect',
      'line',
      'polyline',
      'polygon',
    ]);
  });

  // AC-FRONTEND-KIT-4: anything that could run code or reach outside the page stops the copy.
  const refused: [string, string, RegExp][] = [
    ['a script element', '<script>alert(1)</script>', /<script> is not allowed/],
    [
      'a foreignObject',
      '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>',
      /<foreignObject> is not allowed/,
    ],
    ['a style element', '<style>path{fill:red}</style>', /<style> is not allowed/],
    [
      'an event handler',
      '<path onload="alert(1)" d="M0 0"/>',
      /<path onload="alert\(1\)">: this attribute is not allowed/,
    ],
    [
      'a style attribute',
      '<path style="fill:red" d="M0 0"/>',
      /<path style="fill:red">: this attribute is not allowed/,
    ],
    ['a link', '<a href="https://example.com"><path d="M0 0"/></a>', /<a> is not allowed/],
    [
      'an outside image',
      '<image href="https://example.com/x.png" width="24" height="24"/>',
      /<image> is not allowed/,
    ],
    [
      'a use of an outside file',
      '<use href="https://example.com/s.svg#x"/>',
      /<use> is not allowed/,
    ],
    [
      'an xlink:href',
      '<path xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#x" d="M0 0"/>',
      /<path xmlns:xlink="http:\/\/www.w3.org\/1999\/xlink">: this attribute is not allowed/,
    ],
    [
      'an animation that rewrites a link',
      '<path d="M0 0"><set attributeName="href" to="javascript:alert(1)"/></path>',
      /<set> is not allowed/,
    ],
    [
      'an outside paint',
      '<path fill="url(https://example.com/p.svg#g)" d="M0 0"/>',
      /<path fill="url\(https:.*">: this value is not allowed/,
    ],
    [
      'a paint of its own color',
      '<path fill="#ff0000" d="M0 0"/>',
      /<path fill="#ff0000">: this value is not allowed/,
    ],
    [
      'script in path data',
      '<path d="javascript:alert(1)"/>',
      /<path d="javascript:alert\(1\)">: this value is not allowed/,
    ],
    [
      'an id that could be linked to',
      '<path id="x" d="M0 0"/>',
      /<path id="x">: this attribute is not allowed/,
    ],
    [
      'a stroke of another width',
      '<path stroke-width="3" d="M0 0"/>',
      /<path stroke-width="3">: every icon draws with a 1\.5 px stroke/,
    ],
    ['text', 'hello<path d="M0 0"/>', /holds only shapes; found #text "hello"/],
    ['a comment', '<!-- x --><path d="M0 0"/>', /holds only shapes; found #comment/],
    ['a CDATA section', '<![CDATA[x]]><path d="M0 0"/>', /holds only shapes; found #cdata-section/],
    [
      'an element of another namespace',
      '<h:path xmlns:h="urn:x" d="M0 0"/>',
      /<h:path> is not allowed/,
    ],
    ['broken XML', '<path d="M0 0">', /not well-formed XML/],
    ['a way out of the wrapper', '</svg><script>alert(1)</script><svg>', /not well-formed XML/],
    ['nothing to draw', '  ', /draws nothing/],
  ];

  it.each(refused)('refuses %s', (_, body, reason) => {
    expect(() => sanitizeBody('test:bad', body)).toThrow(CopyError);
    expect(() => sanitizeBody('test:bad', body)).toThrow(reason);
    expect(() => sanitizeBody('test:bad', body)).toThrow(/^test:bad: /);
  });
});
