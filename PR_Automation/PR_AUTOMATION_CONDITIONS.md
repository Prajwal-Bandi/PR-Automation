# PR Automation Conditions (Node Flow)

This document describes the current behavior implemented in `scripts/auto-pr.js`.

## 1. Preconditions before PR actions

1. Working tree must be clean.
- If `git status --porcelain` has changes, the script stops.

2. Branch must be pushed to origin.
- If `git ls-remote --heads origin <branch>` fails, the script stops.

3. Required Circuit config must exist.
- `CIRCUIT_API_ENDPOINT` and `CIRCUIT_APP_KEY` are required.
- Auth requires either `CIRCUIT_API_KEY` or `CIRCUIT_OAUTH_BASIC`.

## 2. Jira ID resolution priority

Jira is resolved in this order:

1. CLI arg `--jira ABC-123`
2. `.env` value `JIRA_ID`
3. Branch name detection (case-insensitive), then normalized to uppercase
4. Interactive prompt (validated format `ABC-123`)

Examples:
- `lh-097-demo` becomes `LH-097`
- `feature/LH-104155-pr-demo` becomes `LH-104155`

## 3. PR description generation and normalization

1. The script generates PR body from Circuit using:
- Jira ID
- Diff from `origin/<base>...HEAD` (truncated by `head -n 3000`)

2. It writes preview output to:
- `PR_DESCRIPTION_PREVIEW.md`

3. It normalizes Jira URL in generated text:
- Replaces `.../browse/UNKNOWN` with `.../browse/<resolved-jira>`
- If Jira URL is missing, prepends the correct Jira URL

## 4. Confirmation and execution modes

After preview, behavior is:

1. Interactive mode (default):
- `c` => create/update PR via CLI
- `w` => open GitHub web PR flow
- `n` (default) => skip

2. Non-interactive flags:
- `--yes` or `AUTO_PR_CONFIRM=yes` skips confirmation prompt
- `--web` or `AUTO_PR_MODE=web` uses web flow

## 5. Existing PR handling per branch

Existing PR is detected using:
- `gh pr list --head <branch> --state all --json number,state,url`

Rules:

1. If state is `OPEN`:
- Update same PR body (`gh pr edit <number> --body-file ...`)
- This keeps one PR per active branch.

2. If state is `CLOSED`:
- Create a new PR for that branch.

3. If state is `MERGED`:
- Skip creating a new PR from the same branch.

## 6. Why old changes remain in updated PR description

When an existing PR is updated, description is regenerated from:
- `git diff origin/<base>...HEAD`

That diff includes all commits on the branch that are not merged into base yet, so previous unmerged changes continue to appear in the latest generated description until the PR is merged.
