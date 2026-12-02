// Auto-escape for the emails' HTML (SR-073): every value put in a template is escaped, and only
// markup that the template itself writes, or a fragment it built with `html`, goes in as it is.

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const SPECIAL = /[&<>"']/g;

/** A piece of HTML that is safe as it is: the template's own markup, its values escaped. */
export class SafeHtml {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
  toString(): string {
    return this.text;
  }
}

export type HtmlValue = string | number | SafeHtml | readonly SafeHtml[];

/** The text with `&`, `<`, `>`, `"` and `'` as entities. */
export function escapeHtml(text: string): string {
  return text.replace(SPECIAL, (character) => ESCAPES[character] ?? character);
}

function piece(value: HtmlValue): string {
  if (value instanceof SafeHtml) return value.text;
  if (typeof value === 'number') return escapeHtml(String(value));
  if (typeof value === 'string') return escapeHtml(value);
  return value.map((part) => part.text).join('');
}

/** A tagged template: the literal parts as written, every value escaped (a `SafeHtml` as it is). */
export function html(parts: TemplateStringsArray, ...values: readonly HtmlValue[]): SafeHtml {
  let text = parts[0] ?? '';
  values.forEach((value, index) => {
    text += piece(value) + (parts[index + 1] ?? '');
  });
  return new SafeHtml(text);
}
