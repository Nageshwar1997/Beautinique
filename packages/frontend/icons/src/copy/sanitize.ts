import { JSDOM } from 'jsdom';

import { CopyError } from './errors.ts';

// An icon's SVG is read as strict XML and checked against an allowlist (DESIGN DS-7.1,
// AC-FRONTEND-KIT-4): only the shapes that draw, only the attributes that shape them, and values
// that cannot run code or reach outside the page. Anything else stops the copy, so a new kind of
// trick (a new element, an event handler, a link, `url(...)`) is refused without having been
// foreseen. The component is made from the checked tree, never from the SVG's text.

const SVG_NS = 'http://www.w3.org/2000/svg';
/** The one stroke width of every icon, Solar's linear style (DS-7.1). */
export const STROKE_WIDTH = '1.5';

export const ALLOWED_ELEMENTS = new Set([
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
]);

const NUMBER = /^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/;
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZzEe\d\s.,+-]+$/;
const POINTS = /^[\d\s.,+eE-]+$/;
const TRANSFORM = /^\s*((matrix|translate|scale|rotate|skewX|skewY)\([\d\s.,+eE-]+\)\s*)+$/;
const PAINT = /^(none|currentColor)$/;

/** Each allowed attribute and the values it may take. */
const ALLOWED_ATTRIBUTES = new Map<string, RegExp>([
  ['d', PATH_DATA],
  ['cx', NUMBER],
  ['cy', NUMBER],
  ['r', NUMBER],
  ['rx', NUMBER],
  ['ry', NUMBER],
  ['x', NUMBER],
  ['y', NUMBER],
  ['x1', NUMBER],
  ['y1', NUMBER],
  ['x2', NUMBER],
  ['y2', NUMBER],
  ['width', NUMBER],
  ['height', NUMBER],
  ['points', POINTS],
  ['transform', TRANSFORM],
  ['fill', PAINT],
  ['stroke', PAINT],
  ['stroke-width', NUMBER],
  ['stroke-linecap', /^(butt|round|square)$/],
  ['stroke-linejoin', /^(miter|round|bevel)$/],
  ['stroke-miterlimit', NUMBER],
  ['fill-rule', /^(nonzero|evenodd)$/],
  ['clip-rule', /^(nonzero|evenodd)$/],
  ['opacity', NUMBER],
  ['fill-opacity', NUMBER],
  ['stroke-opacity', NUMBER],
]);

/** One checked element of an icon's drawing. */
export interface SvgNode {
  name: string;
  /** In the source's order, so the copy reads like the source. */
  attributes: [name: string, value: string][];
  children: SvgNode[];
}

export interface SanitizeOptions {
  /** The stroke width the set draws with, made 1.5 px here (Lucide's 2 px, DS-7.1). */
  strokeWidthFrom?: string;
}

let parser: DOMParser | undefined;

function parse(body: string): Document {
  parser ??= new new JSDOM().window.DOMParser();
  return parser.parseFromString(`<svg xmlns="${SVG_NS}">${body}</svg>`, 'image/svg+xml');
}

function checkAttribute(
  icon: string,
  element: Element,
  attribute: Attr,
  options: SanitizeOptions,
): [string, string] {
  const where = `<${element.localName} ${attribute.name}="${attribute.value}">`;
  const rule = attribute.namespaceURI === null ? ALLOWED_ATTRIBUTES.get(attribute.name) : undefined;
  if (rule === undefined) {
    throw new CopyError(`${icon}: ${where}: this attribute is not allowed in an icon.`);
  }
  if (!rule.test(attribute.value)) {
    throw new CopyError(`${icon}: ${where}: this value is not allowed in an icon.`);
  }
  if (attribute.name !== 'stroke-width') return [attribute.name, attribute.value];
  const width = attribute.value === options.strokeWidthFrom ? STROKE_WIDTH : attribute.value;
  if (width !== STROKE_WIDTH) {
    throw new CopyError(
      `${icon}: ${where}: every icon draws with a ${STROKE_WIDTH} px stroke (DESIGN DS-7.1).`,
    );
  }
  return [attribute.name, width];
}

function checkElement(icon: string, element: Element, options: SanitizeOptions): SvgNode {
  if (element.namespaceURI !== SVG_NS || !ALLOWED_ELEMENTS.has(element.localName)) {
    throw new CopyError(`${icon}: the element <${element.tagName}> is not allowed in an icon.`);
  }
  return {
    name: element.localName,
    attributes: Array.from(element.attributes, (attribute) =>
      checkAttribute(icon, element, attribute, options),
    ),
    children: checkChildren(icon, element, options),
  };
}

function checkChildren(icon: string, parent: Element, options: SanitizeOptions): SvgNode[] {
  const nodes: SvgNode[] = [];
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === child.ELEMENT_NODE) {
      nodes.push(checkElement(icon, child as Element, options));
    } else if (child.nodeType !== child.TEXT_NODE || (child.textContent ?? '').trim() !== '') {
      throw new CopyError(
        `${icon}: an icon holds only shapes; found ${child.nodeName} "${(child.textContent ?? '').trim()}".`,
      );
    }
  }
  return nodes;
}

/**
 * Reads an icon's SVG body (the inside of its `<svg>`, as Iconify keeps it) and returns its checked
 * shapes, or throws a CopyError that names the icon and what was refused.
 */
export function sanitizeBody(icon: string, body: string, options: SanitizeOptions = {}): SvgNode[] {
  const root = parse(body).documentElement;
  if (root.namespaceURI !== SVG_NS || root.localName !== 'svg') {
    throw new CopyError(`${icon}: the SVG is not well-formed XML.`);
  }
  const nodes = checkChildren(icon, root, options);
  if (nodes.length === 0) throw new CopyError(`${icon}: the SVG draws nothing.`);
  return nodes;
}
