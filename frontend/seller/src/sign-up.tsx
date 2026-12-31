import { SIGN_UP_ROUTES, usePagesClient } from '@beautinique/frontend-auth-ui';
import { SignUpPage } from '@beautinique/frontend-auth-ui/sign-up';

import { APP, DATA_NOTICE_PATH } from './app.ts';

/** `/sign-up` (D-551 rule 2): a seller makes their own account, once their email is allowed. */
export function SellerSignUp() {
  const client = usePagesClient(SIGN_UP_ROUTES);
  return <SignUpPage app={APP} client={client} noticeHref={DATA_NOTICE_PATH} />;
}
