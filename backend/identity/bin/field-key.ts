// A new key for IDENTITY_FIELD_KEYS (OT-24, D-491): `npm run field:key -w
// @beautinique/service-identity`, or `-- k2` for the next key's id. It only prints the key in this
// terminal: nothing is written.
import { newKeyText } from '@beautinique/backend-crypto';

const id = process.argv[2] ?? 'k1';
console.log(`IDENTITY_FIELD_KEYS=${newKeyText(id)}`);
console.log('');
console.log(
  'The key is a secret: only in the private .env.production and in Render (sync: false), never in git or a chat.',
);
console.log(
  'Live and the laptop each have their own key. A new key goes first, the old ones stay after it, comma separated.',
);
