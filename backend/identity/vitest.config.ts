import { workspaceTestConfig } from '../../configs/vitest/workspace.ts';

// The grants and the system roles decide every actor's permissions, and the staff's code gives and
// takes them away (RULES RT-21 b, RT-23): 85% branch coverage, and the pull request's mutation job
// takes their changed lines (scripts/mutation's CRITICAL_PLACES; D-501).
export default workspaceTestConfig({
  critical: [
    'src/grants.ts',
    'src/staff.ts',
    'src/staff-places.ts',
    'src/invites.ts',
    'src/sub-roles.ts',
    'src/store-staff.ts',
  ],
});
