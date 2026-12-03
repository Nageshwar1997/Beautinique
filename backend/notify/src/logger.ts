/** What the service logs with: its logger from `@beautinique/backend-logger`. No code or address is ever given to it. */
export interface NotifyLogger {
  error(fields: Readonly<Record<string, unknown>>, message: string): void;
  warn(fields: Readonly<Record<string, unknown>>, message: string): void;
  info(fields: Readonly<Record<string, unknown>>, message: string): void;
}
