# Contributing

Everyone — maintainers and AI agents — follows the same flow. No shortcuts.

## The rule

**Never push to the default branch directly.** Every change goes through a pull request.

## Setup (once per clone)

Run `sh setup.sh` — it activates the pre-push guard so accidental pushes to the default branch are blocked.

## The flow

1. `git fetch origin && git remote set-head origin -a`
2. `git switch -c feat/<short-name> origin/HEAD` (or use `fix/<short-name>`)
3. Make the change; run/preview it locally.
4. `git push -u origin HEAD`
5. Open a pull request (the template lists the checks).
6. Merge once it's ready — review any conflicts first; do not overwrite someone else's work.
7. Delete the branch after merge.

## Not allowed

- Pushing to the default branch (the pre-push hook blocks it).
- Force-pushing or deleting the default branch.
- Auto-syncing this repo through any bulk script. Changes are deliberate PRs only.
