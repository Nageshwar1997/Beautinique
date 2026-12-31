/**
 * The states whose code in a GSTIN is not their LGD code: Andhra Pradesh kept its number in LGD when
 * GST gave it a new one, and Ladakh and Dadra and Nagar Haveli and Daman and Diu got others.
 */
const GST_CODE_OF: ReadonlyMap<number, string> = new Map([
  [28, '37'],
  [37, '38'],
  [38, '26'],
]);

/** The first two digits of a GSTIN of the state (by its LGD code). */
export const gstStateCodeOf = (stateCode: number): string =>
  GST_CODE_OF.get(stateCode) ?? String(stateCode).padStart(2, '0');
