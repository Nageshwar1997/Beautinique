# AUDIT_CHECKPOINT

State of the Senior QA audit (3 cycles). This branch (`audit/state`) is never merged. The repository is
public: security findings are described neutrally here (id, area, file, severity, status).

- **Audit base:** `0696edb4257e84376b2fa1765212fb95771e19c6` (`origin/prerelease`, 2026-12-23)
- **Current cycle:** 1
- **Last completed step:** setup (VM, install, build, containers, static checks on the base)
- **Next step:** cycle 1, step 1: reviewer of half A, then reviewer of half B (one agent at a time)
- **Usage:** the percentage is not readable in this session; 1 agent at a time, checkpoint after each.
  Reset time shown by the platform: 2026-12-23 14:00 UTC
- **Branches:** `audit/integration` (at the base), `audit/state`

## VM notes (needed again on a new VM; nothing of this is in the repository)

- Node 24.24.0 from `/opt/node24`, npm 12.2.3 installed there; symlinks in `/root/.local/bin`.
- `dockerd` started by hand with a runtime wrapper: the VM has no CAP_SYS_RESOURCE (nofile limit 20000,
  the compose file asks 64000) and no IPv6 (Garage listens on `[::]`). The wrapper lowers the limit and
  makes Garage listen on `0.0.0.0`.
- Playwright's CDN is blocked by the network rules. The preinstalled Chromium 159 (r1243) stands in for
  the pinned 160 (r1259) through a symlink in `/opt/pw-browsers`.
- Commits: owner identity through `GIT_AUTHOR_*` and `GIT_COMMITTER_*`; git config unchanged.

## Findings

None yet.

## Checks run

| Commit   | Check                                                             | Result |
| -------- | ----------------------------------------------------------------- | ------ |
| 0696edb4 | build, typecheck, lint, format:check, docs:check, apps:budget     | Passed |

## Questions for the owner

None yet.
