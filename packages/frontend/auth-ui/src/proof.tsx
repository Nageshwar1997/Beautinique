import { Button } from '@beautinique/frontend-components';

/** What proves the person has their authenticator (D-200): its code, or one recovery code. */
export type ProofKind = 'code' | 'recoveryCode';

/** The hint under a code the server turned down. */
export const PROOF_HINTS: Readonly<Record<ProofKind, string>> = Object.freeze({
  code: 'Check that the time on your phone is right, then try the newest code.',
  recoveryCode: 'Each recovery code works once. Check it, or try another one.',
});

export interface ProofSwitchProps {
  kind: ProofKind;
  onChange: (kind: ProofKind) => void;
}

/** "Use a recovery code" and back (D-504 rule 4). */
export function ProofSwitch({ kind, onChange }: ProofSwitchProps) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onPress={() => {
        onChange(kind === 'code' ? 'recoveryCode' : 'code');
      }}
    >
      {kind === 'code' ? 'Use a recovery code' : 'Use the authenticator app'}
    </Button>
  );
}
