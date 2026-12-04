// A new VAPID key pair for web push (OT-21, D-482 rule 7): `npm run vapid:keys -w
// @beautinique/service-notify`. It only prints the pair in this terminal: nothing is written.
import { generateVapidKeys } from '../src/push/webpush.ts';

const keys = generateVapidKeys();
console.log(`NOTIFY_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`NOTIFY_VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('');
console.log(
  'The private key is a secret: only in the private .env.production and in Render (sync: false), never in git or a chat.',
);
console.log(
  'Live and the laptop each have their own pair. A new live pair turns off every alert device: each subscribes again.',
);
