/** What a code is for: identity says it, and the email says it in words (SR-012). */
export const CODE_PURPOSES = ['signIn', 'signUp', 'passwordReset', 'stepUp', 'invite'] as const;
export type CodePurpose = (typeof CODE_PURPOSES)[number];
