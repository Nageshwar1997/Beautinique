import type { AllowlistKind } from '@beautinique/shared-contracts';

import { mailboxKeyOf, partsOf } from './email.ts';

/**
 * An allowlist entry (D-133, SR-092): `exact` lets in only that email; `aliases` lets in the email
 * and every `+` alias of it on the same whole domain. `aliases` is only for the owner's base emails,
 * from the laptop's command; a tester's entry is always `exact` (D-405, D-488).
 */
export interface AllowlistRule {
  emailNorm: string;
  kind: AllowlistKind;
}

/**
 * The `emailNorm`s an entry that lets the email in can have: the email itself, and for an alias
 * its base (its mailbox key). The store looks up only these, by its unique index.
 */
export function allowlistKeysOf(emailNorm: string): string[] {
  const base = mailboxKeyOf(emailNorm);
  return base === emailNorm ? [emailNorm] : [emailNorm, base];
}

/** Whether one entry lets the email in (SR-092). Both are `emailNorm`s. */
export function entryAllows(rule: AllowlistRule, emailNorm: string): boolean {
  if (rule.emailNorm === emailNorm) return true;
  if (rule.kind !== 'aliases') return false;
  const base = partsOf(rule.emailNorm);
  const asked = partsOf(emailNorm);
  return asked.domain === base.domain && asked.local.startsWith(`${base.local}+`);
}

/** Whether any of the entries lets the email in: the one rule of every way in (SR-018). */
export function rulesAllow(rules: readonly AllowlistRule[], emailNorm: string): boolean {
  return rules.some((rule) => entryAllows(rule, emailNorm));
}
