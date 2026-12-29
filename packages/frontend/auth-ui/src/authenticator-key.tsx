import { Link } from '@beautinique/frontend-components';
import { ExternalLinkIcon } from '@beautinique/frontend-icons';
import { QRCodeSVG } from 'qrcode.react';
import { useRef } from 'react';

import { CopyButton } from './copy-button.tsx';

// A new authenticator's key on the screen, in the setup and in the sign-up. The QR code's library
// comes only with their chunks.

export interface AuthenticatorKeyProps {
  /** The key in Base32, as identity made it. */
  secret: string;
  /** The `otpauth://` link that the QR code holds. */
  otpauthUri: string;
}

/** The key as people type it: groups of four, `ABCD EFGH …`. */
export function groupSecret(secret: string): string {
  return (secret.match(/.{1,4}/g) ?? []).join(' ');
}

/** The QR code, and the same key as text for whoever cannot scan it (WCAG 1.1.1). */
export function AuthenticatorKey({ secret, otpauthUri }: AuthenticatorKeyProps) {
  const key = useRef<HTMLElement>(null);
  return (
    <section aria-labelledby="authenticator-scan" className="flex flex-col gap-4">
      <h2 id="authenticator-scan" className="font-semibold">
        1. Add Beautinique to your authenticator app
      </h2>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        {/* A QR code needs dark on light in both themes, or some phones cannot read it. */}
        <div className="shrink-0 rounded-lg border border-border bg-surface p-3 text-foreground shadow-sm dark:bg-foreground dark:text-background">
          <QRCodeSVG
            value={otpauthUri}
            size={168}
            marginSize={0}
            bgColor="transparent"
            fgColor="currentColor"
            title="QR code of the key for your authenticator app. The key is also written next to it."
            role="img"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-3 text-sm">
          <p className="text-foreground-muted">
            Scan the code with your authenticator app. Or type this key in the app:
          </p>
          <code
            ref={key}
            aria-label={`Key: ${secret.split('').join(' ')}`}
            className="font-mono text-base font-medium tracking-wider wrap-anywhere select-all"
          >
            {groupSecret(secret)}
          </code>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={secret} label="Copy key" copiedLabel="Key copied" target={key} />
            {/* On a phone the app on the same phone opens the key itself. */}
            <Link
              href={otpauthUri}
              variant="standalone"
              className="hidden items-center gap-1 pointer-coarse:inline-flex"
            >
              Open in authenticator app <ExternalLinkIcon size={16} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
