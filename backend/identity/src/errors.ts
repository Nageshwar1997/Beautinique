import { AppError } from '@beautinique/backend-server-kit';
import { identityErrors } from '@beautinique/shared-contracts';

// The answers of the authenticator's steps (D-491). A 400, never a 401: a signed-in step-up with a
// wrong code keeps its session, and the app's client refreshes on a 401.

export const CODE_WRONG_MESSAGE = 'The code is not right.';
export const CHALLENGE_EXPIRED_MESSAGE = 'This step has run out of time or tries. Start again.';
export const SETUP_INVALID_MESSAGE = 'This setup code no longer works. Ask for a new one.';
export const ALLOWLIST_SELF_MESSAGE = 'This entry lets you in. Removing it would lock you out.';
export const ALREADY_ALLOWLISTED_MESSAGE = 'This email is on the allowlist already.';
export const SIGNED_OUT_ELSEWHERE_MESSAGE =
  'You were signed out from another device. If that was not you, reset your password.';

export const codeWrong = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_CODE_WRONG,
    code: 'IDENTITY_CODE_WRONG',
    message: CODE_WRONG_MESSAGE,
  });

export const challengeExpired = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_CHALLENGE_EXPIRED,
    code: 'IDENTITY_CHALLENGE_EXPIRED',
    message: CHALLENGE_EXPIRED_MESSAGE,
  });

/** The only entry that lets the signed-in account in (D-521): removing it would lock it out. */
export const allowlistSelf = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_ALLOWLIST_SELF,
    code: 'IDENTITY_ALLOWLIST_SELF',
    message: ALLOWLIST_SELF_MESSAGE,
  });

/** An email the allowlist has already (D-521): adding it again changes nothing. */
export const alreadyAllowlisted = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_ALREADY_ALLOWLISTED,
    code: 'IDENTITY_ALREADY_ALLOWLISTED',
    message: ALREADY_ALLOWLISTED_MESSAGE,
  });

/** A refresh of a session that another device's "My devices" signed out (D-535 rule 3). */
export const signedOutElsewhere = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_SIGNED_OUT_ELSEWHERE,
    code: 'IDENTITY_SIGNED_OUT_ELSEWHERE',
    message: SIGNED_OUT_ELSEWHERE_MESSAGE,
  });

export const POLICY_CHANGED_MESSAGE =
  'This text has a new version. Read it again and agree to that one.';

/** The text was agreed to in a version that is not the one of now (D-552). */
export const policyChanged = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_POLICY_CHANGED,
    code: 'IDENTITY_POLICY_CHANGED',
    message: POLICY_CHANGED_MESSAGE,
  });

export const setupInvalid = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_SETUP_INVALID,
    code: 'IDENTITY_SETUP_INVALID',
    message: SETUP_INVALID_MESSAGE,
  });

export const NO_ROLE_HERE_MESSAGE = 'This account has no role in this app.';
export const INVITE_NOT_ALLOWLISTED_MESSAGE =
  'This email is not on the allowlist. Add it on the Access page first.';
/** The same, for a State Admin or a Super Admin: the allowlist is Master's alone (D-547 rule 2). */
export const ASK_MASTER_ALLOWLIST_MESSAGE =
  'This email is not on the allowlist. Ask the Master to add it.';
/** An account or an invite that is not in the sender's own area: it says no more of it than this. */
export const STAFF_ELSEWHERE_MESSAGE =
  'This email is in use outside your area. Ask the Master about it.';
export const STAFF_EXISTS_MESSAGE =
  'This email has a staff account already. Give that account the place from the staff list.';
export const INVITE_EXISTS_MESSAGE =
  'This email has an invite already. Send it again, or cancel it first.';
export const PLACE_NOT_FOUND_MESSAGE = 'There is no such place now. Choose it again.';
export const PLACE_ASKED_MESSAGE = 'Choose the place.';
export const PLACE_NOT_ASKED_MESSAGE = 'This role is for all of India, so it has no place.';
export const GRANT_EXISTS_MESSAGE = 'This account has its role in this place already.';
export const NATIONAL_GRANT_EXISTS_MESSAGE = 'This account has its role already.';
export const SUB_ROLE_EXISTS_MESSAGE = 'There is a role with this name already. Choose another.';
export const SUB_ROLE_NOT_ALLOWED_MESSAGE = 'A sub-role of this kind may not do one of these.';
export const SUB_ROLE_NOT_FOUND_MESSAGE = 'There is no such role now. Choose it again.';
export const SUB_ROLE_DELETED_MESSAGE =
  'The role of this account was deleted, so it gets no other place. Invite the person on another email.';
export const SUB_ROLE_CHANGED_MESSAGE =
  'Someone changed this role after you opened it, so nothing was saved.';
export const SUB_ROLE_IN_USE_MESSAGE =
  'Someone has this role now, or an invite to it waits. Take the role away from each, and cancel its invites.';

/** The password and the code were right, and no role of the account opens the app (D-545 rule 5). */
export const noRoleHere = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_NO_ROLE_HERE,
    code: 'IDENTITY_NO_ROLE_HERE',
    message: NO_ROLE_HERE_MESSAGE,
  });

// An error of one field of the form: it says so there, and at the top (D-504).
const ofField = (code: keyof typeof identityErrors, path: string, message: string): AppError =>
  new AppError({
    status: identityErrors[code],
    code,
    message,
    details: { issues: [{ path, message }] },
  });

export const inviteNotAllowlisted = (toMaster: boolean): AppError =>
  ofField(
    'IDENTITY_INVITE_NOT_ALLOWLISTED',
    'email',
    toMaster ? INVITE_NOT_ALLOWLISTED_MESSAGE : ASK_MASTER_ALLOWLIST_MESSAGE,
  );
export const staffElsewhere = (): AppError =>
  ofField('IDENTITY_STAFF_EXISTS', 'email', STAFF_ELSEWHERE_MESSAGE);
export const staffExists = (): AppError =>
  ofField('IDENTITY_STAFF_EXISTS', 'email', STAFF_EXISTS_MESSAGE);
export const inviteExists = (): AppError =>
  ofField('IDENTITY_INVITE_EXISTS', 'email', INVITE_EXISTS_MESSAGE);
export const placeNotFound = (): AppError =>
  ofField('IDENTITY_PLACE_NOT_FOUND', 'placeCode', PLACE_NOT_FOUND_MESSAGE);
/** The account has its role there; one for all of India has no place to say it at (D-553 rule 1). */
export const grantExists = (inPlace: boolean): AppError =>
  inPlace
    ? ofField('IDENTITY_GRANT_EXISTS', 'placeCode', GRANT_EXISTS_MESSAGE)
    : new AppError({
        status: identityErrors.IDENTITY_GRANT_EXISTS,
        code: 'IDENTITY_GRANT_EXISTS',
        message: NATIONAL_GRANT_EXISTS_MESSAGE,
      });
/** The name of a role of the system, or of another sub-role (D-546). */
export const subRoleExists = (): AppError =>
  ofField('IDENTITY_SUB_ROLE_EXISTS', 'name', SUB_ROLE_EXISTS_MESSAGE);
/** An invite to a sub-role that is not there, or no longer. */
export const subRoleNotFound = (): AppError =>
  ofField('IDENTITY_SUB_ROLE_NOT_FOUND', 'role', SUB_ROLE_NOT_FOUND_MESSAGE);

/** One more place for an account whose sub-role was deleted: its role is that one for good (D-017). */
export const subRoleDeleted = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_SUB_ROLE_NOT_FOUND,
    code: 'IDENTITY_SUB_ROLE_NOT_FOUND',
    message: SUB_ROLE_DELETED_MESSAGE,
  });

/** Nobody is put out by a sub-role's deletion (D-546 rule 4). */
export const subRoleInUse = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_SUB_ROLE_IN_USE,
    code: 'IDENTITY_SUB_ROLE_IN_USE',
    message: SUB_ROLE_IN_USE_MESSAGE,
  });

/** The form was opened before someone else's change: a `CONFLICT` that says of what. */
export const subRoleChanged = (): AppError =>
  new AppError({ status: 409, code: 'CONFLICT', message: SUB_ROLE_CHANGED_MESSAGE });

/** An invite's code in another app than its role's (SR-025): it says which app takes it. */
export const inviteOtherApp = (appName: string): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_INVITE_OTHER_APP,
    code: 'IDENTITY_INVITE_OTHER_APP',
    message: `This invite is for the ${appName} app. Open that app and use the code there.`,
  });

// The answers of a store's own Staff page (D-554), and of the sign-in of its people.

export const NOT_INVITABLE_MESSAGE = 'This email cannot be invited. Use another email.';
/** The allowlist is the platform's: a seller asks for a tester to be let in (D-133). */
export const STORE_ALLOWLIST_MESSAGE =
  'This is a demo store, and this email is not on its list of testers. Ask Beautinique to add it.';
export const ROLE_ENDED_MESSAGE = 'This role has ended. Give a role again from the list.';
export const PROOF_NEEDED_MESSAGE =
  'This account signs in with an authenticator app. Enter its code, or one recovery code.';
export const AUTHENTICATOR_EXISTS_MESSAGE = 'Your account has an authenticator already.';
export const PASSWORD_WRONG_MESSAGE = 'The password is not right.';
export const ADULT_ASKED_MESSAGE = 'An account is only for a person of 18 or older.';

/** An email that has a Seller account, or another store's invite: never which (D-554 rule 3). */
export const notInvitable = (): AppError =>
  ofField('IDENTITY_EMAIL_NOT_INVITABLE', 'email', NOT_INVITABLE_MESSAGE);
/** A person of the store whose role is over: there is nothing to change until one is given again. */
export const roleEnded = (): AppError =>
  new AppError({ status: 404, code: 'NOT_FOUND', message: ROLE_ENDED_MESSAGE });
export const storeNotAllowlisted = (): AppError =>
  ofField('IDENTITY_INVITE_NOT_ALLOWLISTED', 'email', STORE_ALLOWLIST_MESSAGE);

/** The store has all the people it may have, with the invites that wait (D-554 rule 5). */
export const storeFull = (people: number): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_STORE_FULL,
    code: 'IDENTITY_STORE_FULL',
    message: `Your store has ${String(people)} people already, with the invites that wait. Take someone away, or cancel an invite, first.`,
  });
export const storeInvitesUsedUp = (invites: number): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_STORE_INVITES_USED_UP,
    code: 'IDENTITY_STORE_INVITES_USED_UP',
    message: `Your store has sent its ${String(invites)} invites of today. Send the next one tomorrow.`,
  });

export const authenticatorExists = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_AUTHENTICATOR_EXISTS,
    code: 'IDENTITY_AUTHENTICATOR_EXISTS',
    message: AUTHENTICATOR_EXISTS_MESSAGE,
  });
