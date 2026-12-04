// subset-font ships no types; this is the part the font build uses (its README, version 2.9.0).
declare module 'subset-font' {
  interface SubsetFontOptions {
    targetFormat?: 'sfnt' | 'woff' | 'woff2';
    /** Name ids to keep beyond the subsetter's default few. */
    preserveNameIds?: readonly number[];
    /** Pin an axis to a value, or narrow it to a range. */
    variationAxes?: Readonly<
      Record<string, number | { min: number; max: number; default?: number }>
    >;
    noLayoutClosure?: boolean;
  }

  export default function subsetFont(
    font: Uint8Array,
    text: string,
    options?: SubsetFontOptions,
  ): Promise<Uint8Array>;
}
