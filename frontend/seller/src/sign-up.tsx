import { SignUpPage } from '@beautinique/frontend-auth-ui/sign-up';

import { APP, DATA_NOTICE_PATH } from './app.ts';
import { useSellerClient } from './seller.tsx';

/** `/sign-up` (D-551 rule 2): a seller makes their own account, once their email is allowed. */
export function SellerSignUp() {
  return <SignUpPage app={APP} client={useSellerClient()} noticeHref={DATA_NOTICE_PATH} />;
}
