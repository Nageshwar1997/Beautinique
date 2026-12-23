// The smoke of a restored backup, in the `tools` container beside the restored gateway
// (infra/restore.compose.yaml, D-543); `npm run backup:restore` runs it. Never against live.
//   --services logs,audit   --pincode 110001   --states 7,9
import { parseArgs } from 'node:util';

import { smoke, SMOKE_APP } from '../src/backup/smoke.ts';

const need = (key: string): string => {
  const value = process.env[key];
  if (value === undefined || value === '') throw new Error(`${key} is missing`);
  return value;
};
const { values } = parseArgs({
  options: {
    services: { type: 'string', default: '' },
    pincode: { type: 'string', default: '' },
    states: { type: 'string', default: '' },
  },
});
const list = (text: string): string[] => text.split(',').filter(Boolean);

try {
  await smoke(
    {
      gateway: need('MEMORY_GATEWAY'),
      app: SMOKE_APP,
      appOrigin: need('MEMORY_APP_ORIGIN'),
      edgeSecret: need('MEMORY_EDGE_SECRET'),
      appVersion: need('MEMORY_APP_VERSION'),
      clientIp: need('MEMORY_CLIENT_IP'),
    },
    {
      services: list(values.services),
      pincode: { pincode: values.pincode, states: list(values.states).map(Number) },
    },
  );
  console.log('The smoke passed.');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
