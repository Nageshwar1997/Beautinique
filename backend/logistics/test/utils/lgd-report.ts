// A made-up LGD report for the tests (D-528 rule 1): its look, never its data.

/** A report as LGD's downloads have it: a layout table round the data table. */
export function reportHtml(title: string, rows: readonly (readonly string[])[]): string {
  const row = (cells: readonly string[], tag: 'td' | 'th') =>
    `<tr class="style_7" valign="top">\n${cells
      .map(
        (cell) =>
          `<${tag} class="style_8" style=" overflow:hidden;">\n<div style=" text-align:center;">${cell}</div>\n</${tag}>`,
      )
      .join('\n')}\n</tr>`;
  const [header = [], ...data] = rows;
  return [
    '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01//EN">',
    '<html><head><style type="text/css">.style_8 { border: 1px solid black;}</style></head>',
    '<body><table cellpadding="0"><col></col><tr>\n<td></td>\n</tr><tr><td valign="top">',
    `<div><center><h1>Local Government Directory</h1></center></div><div><center><h2>${title}</h2></center></div>`,
    '<table class="style_2" id="__bookmark_1"><col style=" width: 0.781in;"></col>',
    row(header, 'th'),
    ...data.map((cells) => row(cells, 'td')),
    '</table></td></tr></table></body></html>',
  ].join('\n');
}
