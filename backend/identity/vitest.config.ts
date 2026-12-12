import { workspaceTestConfig } from '../../configs/vitest/workspace.ts';

// The grants and the system roles decide every actor's permissions (RULES RT-21 b, RT-23): 85%
// branch coverage, and the pull request's mutation job takes their changed lines
// (scripts/mutation's CRITICAL_PLACES; QA S3-04, D-501).
export default workspaceTestConfig({ critical: ['src/grants.ts'] });
