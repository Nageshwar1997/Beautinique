// jsdom ships no types; this is the part the copy script uses (jsdom 31): a window with its
// standard DOMParser, which parses SVG as strict XML.
declare module 'jsdom' {
  export class JSDOM {
    constructor(html?: string);
    readonly window: { DOMParser: typeof DOMParser };
  }
}
