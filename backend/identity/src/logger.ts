/** What the service logs with: its logger from `@beautinique/backend-logger`. No password, code or email is ever given to it. */
export interface IdentityLogger {
  error(fields: Readonly<Record<string, unknown>>, message: string): void;
  warn(fields: Readonly<Record<string, unknown>>, message: string): void;
  info(fields: Readonly<Record<string, unknown>>, message: string): void;
}
