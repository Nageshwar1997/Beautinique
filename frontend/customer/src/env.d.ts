// What `vite.config.ts` writes into the build (`define`).

/** The app's version, from its `package.json`, sent as `X-App-Version`. */
declare const __BQ_APP_VERSION__: string;

/** The gateway's `/wake`: Render's live, the laptop's in `npm run dev` and the E2E (SR-089). */
declare const __BQ_WAKE_URL__: string;
