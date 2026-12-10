// The few parts of an S3 server's XML answers that media reads (a listing, an error's code). The
// answers are flat and known, so a tag's text is enough; no XML library.

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** A text of XML with its entities back as characters. */
export function xmlText(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]+);/g, (whole, name: string) => {
    if (!name.startsWith('#')) return ENTITIES[name] ?? whole;
    const point = name.startsWith('#x')
      ? Number.parseInt(name.slice(2), 16)
      : Number.parseInt(name.slice(1), 10);
    return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
}

/** The inside of each `<name>...</name>` in `xml`, as it is (entities not read). */
export function tagsOf(xml: string, name: string): string[] {
  return [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map(
    (match) => match[1] ?? '',
  );
}

/** The text of the first `<name>` in `xml`; `undefined` when it has none. */
export function tagOf(xml: string, name: string): string | undefined {
  const inside = tagsOf(xml, name)[0];
  return inside === undefined ? undefined : xmlText(inside);
}
