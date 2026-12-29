import { CreditsPage } from '@beautinique/frontend-app-shell';
import { IconCredits } from '@beautinique/frontend-icons/credits';

/** The Credits page of every staff app (DS-6.15), a chunk of its own: few open it. */
export function StaffCredits() {
  return (
    <CreditsPage>
      <IconCredits headingLevel={2} />
    </CreditsPage>
  );
}
