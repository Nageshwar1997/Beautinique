import { workspaceTestConfig } from '../../../configs/vitest/workspace.ts';
import { INTEGRATION_REQUIRED } from './test/utils/mongo.ts';

// The whole package is a kernel part (docs/RULES.md RT-21), so it must reach 90% branch coverage.
// Most of it runs only against the real engines, and the integration tests always run (an engine
// that does not answer fails them), so the limit always holds; only BQ_SKIP_INTEGRATION=1 on a
// laptop skips them, and then the limit is only reported (QA S3-05, D-501).
if (!INTEGRATION_REQUIRED) {
  console.warn('BQ_SKIP_INTEGRATION=1: the 90% branch limit of backend-events is only reported.');
}

export default workspaceTestConfig({ area: INTEGRATION_REQUIRED ? 'kernel' : 'standard' });
