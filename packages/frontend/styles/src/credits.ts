// The credit of every font the apps serve, for the Credits page (docs/DESIGN.md DS-6.15, D-436).
// Plain data: this package has no React; the shell's Credits page shows it.

export interface FontCredit {
  family: string;
  /** The first line of the font's OFL.txt, as it is. */
  copyright: string;
  /** The font's own project. */
  link: string;
  /** SPDX. */
  license: 'OFL-1.1';
  licenseUrl: string;
  /** What the build changed: OFL 1.1 lets a font be cut down, with no Reserved Font Name here. */
  changes: string;
}

const OFL_URL = 'https://openfontlicense.org/open-font-license-official-text/';

export const FONT_CREDITS: readonly FontCredit[] = [
  {
    family: 'Plus Jakarta Sans',
    copyright:
      'Copyright 2020 The Plus Jakarta Sans Project Authors (https://github.com/tokotype/PlusJakartaSans)',
    link: 'https://github.com/tokotype/PlusJakartaSans',
    license: 'OFL-1.1',
    licenseUrl: OFL_URL,
    changes: 'Cut to the Latin characters and the rupee sign, with weights 400 to 700.',
  },
  {
    family: 'Fraunces',
    copyright:
      'Copyright 2018 The Fraunces Project Authors (https://github.com/undercasetype/Fraunces)',
    link: 'https://github.com/undercasetype/Fraunces',
    license: 'OFL-1.1',
    licenseUrl: OFL_URL,
    changes:
      'Cut to the Latin characters and the rupee sign, with weights 400 to 700 and the soft and wonky styles off.',
  },
];
