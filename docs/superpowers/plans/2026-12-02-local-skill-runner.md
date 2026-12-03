# Local Skill Runner Implementation Plan

## Goal

Make installed `skills.sh` packages usable from the agent workbench while
preserving immutable conversation snapshots. Skills that declare local
binaries run through a paired local runner with an explicit, declared
capability allowlist.

## Tasks

1. Parse and expose skill runtime requirements from OpenClaw metadata.
2. Add local runner persistence, pairing, heartbeat, jobs, and grants.
3. Add the `apps/local-runner` companion process.
4. Bind declared binary tools into the agent runtime.
5. Show runner readiness, unavailable skill reasons, and revision mismatch
   guidance in the web app.
6. Verify parser, repository, runtime, runner, API, and UI behavior.

## Constraints

- Preserve all existing uncommitted work.
- No generic shell tool.
- One active runner per user in v1.
- Old conversations keep their immutable snapshot; users create a new
  conversation to apply the latest agent revision.
- Approved binaries are trusted code and require explicit user consent.
