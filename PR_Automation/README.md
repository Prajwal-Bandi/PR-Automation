# PR Automation

PR Automation is a local Node.js tool that generates clear pull request descriptions using Cisco Circuit AI and then creates or updates GitHub PRs with GitHub CLI.

It helps teams avoid slow, inconsistent PR descriptions by producing a standard description with the essentials reviewers need: problem, root cause, solution, UI message impact, completed testing, and pending testing.

## Architecture

See the full workflow diagram in [ARCHITECTURE.md](./ARCHITECTURE.md).

## What It Does

- Validates your local Git branch before creating a PR.
- Detects or prompts for the Jira ticket ID.
- Collects the branch diff against the default base branch.
- Sends the PR template, Jira link, and diff to Circuit AI.
- Saves a preview to `PR_DESCRIPTION_PREVIEW.md`.
- Lets you review and edit the generated description.
- Creates a new PR or updates an existing open PR.

## Prerequisites

Install these tools before running PR Automation:

| Tool | Required version | Verify |
| --- | --- | --- |
| Git | Any recent version | `git --version` |
| GitHub CLI | Any recent version | `gh --version` |
| Node.js | 18 or newer | `node --version` |
| npm | 9 or newer | `npm --version` |

If any verification command fails, install that tool first and then re-run the command.

## Install

From this folder:

```bash
npm ci
```

The main script is:

```text
scripts/auto-pr.js
```

The npm command is:

```bash
npm run pr
```

## GitHub CLI Setup

PR Automation uses GitHub CLI to create or update PRs.

Log in once:

```bash
gh auth login
```

Recommended login choices:

- Account host: `GitHub.com`
- Git protocol: `HTTPS`
- Authenticate Git with GitHub credentials: `Yes`
- Auth method: `Login with a web browser`

Then finish the browser flow:

1. Copy the one-time code shown in the terminal.
2. Open the GitHub login link.
3. Sign in.
4. Authorize GitHub CLI.

Verify login:

```bash
gh auth status
```

You should see that you are logged in as your GitHub username.

If authentication fails, retry:

```bash
gh auth logout
gh auth login
```

## Circuit API Setup

Open the Circuit API request page:

```text
https://ai-chat.cisco.com/bridgeit-platform/api/home
```

Submit the required request form fields for your Circuit app. After approval, the Circuit bot sends credentials in your Webex space.

Collect these values:

- Circuit Client ID
- Circuit Client Secret
- Circuit API Endpoint
- Circuit App Key

## Generate `CIRCUIT_OAUTH_BASIC`

Build the client pair in this exact format:

```text
CLIENT_ID:CLIENT_SECRET
```

Generate the Base64 value:

```bash
echo -n 'CLIENT_ID:CLIENT_SECRET' | base64
```

Save the output as `CIRCUIT_OAUTH_BASIC`.

Important details:

- Include the colon between client ID and client secret.
- Use `echo -n` so a newline is not added.
- Do not include quotes when saving the final value in `.env`.

## Configure `.env`

Copy the example file:

```bash
cp .env.example .env
```

Fill in:

```env
CIRCUIT_API_ENDPOINT=<your_circuit_api_endpoint>
CIRCUIT_APP_KEY=<your_circuit_app_key>
CIRCUIT_OAUTH_BASIC=<base64_clientId_colon_clientSecret>
```

You can also use a direct API key or access token instead of OAuth:

```env
CIRCUIT_API_KEY=<your_circuit_api_key_or_access_token>
```

OAuth is recommended if the direct token expires frequently.

Optional settings:

```env
JIRA_ID=ABC-123
AUTO_PR_CONFIRM=yes
AUTO_PR_MODE=web
```

## Test OAuth Token Generation

Run:

```bash
curl -X POST \
  https://id.cisco.com/oauth2/default/v1/token \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -H 'Authorization: Basic YOUR_NEW_BASE64' \
  -d 'grant_type=client_credentials'
```

The setup is correct if the response contains:

```json
{
  "access_token": "..."
}
```

If you receive `invalid_client`, check:

- Base64 was generated from `client_id:client_secret`.
- The `:` separator is present.
- `echo -n` was used.
- The header is exactly `Authorization: Basic <base64>`.

## Run PR Automation

Before running the tool:

1. Commit your changes.
2. Push your feature branch to origin.
3. Confirm your working tree is clean.

Then run:

```bash
npm run pr
```

Common options:

```bash
npm run pr -- --help
npm run pr -- --jira ABC-123
npm run pr -- --yes
npm run pr -- --web
```

## Workflow

1. Developer commits code and pushes the feature branch.
2. Developer runs `npm run pr`.
3. Script validates the local state:
   - Checks the current branch name.
   - Checks the branch exists on `origin`.
   - Checks the working tree has no uncommitted changes.
4. Script resolves the base branch from `origin` HEAD, usually `main`.
5. Script resolves Jira ID:
   - Uses `--jira ABC-123` when provided.
   - Uses `JIRA_ID` from `.env` when provided.
   - Detects a Jira key from the branch name.
   - Prompts for a Jira key if none is found.
6. Script fetches the base branch and collects `git diff origin/<base>...HEAD`.
7. Script authenticates with Circuit:
   - Uses `CIRCUIT_API_KEY` directly, or
   - Uses `CIRCUIT_OAUTH_BASIC` to request an OAuth access token.
8. Script sends the PR template, Jira link, and git diff to Circuit AI.
9. Script writes the generated preview to `PR_DESCRIPTION_PREVIEW.md`.
10. Developer reviews and edits the preview if needed.
11. Developer chooses an action:
   - `c`: create or update PR through GitHub CLI.
   - `w`: open the GitHub web PR form.
   - `n`: skip PR creation.
12. Script prints the PR URL.

## Jira Detection

Jira is resolved in this priority order:

1. CLI argument: `npm run pr -- --jira ABC-123`
2. Environment value: `JIRA_ID=ABC-123`
3. Branch name detection, case-insensitive
4. Interactive prompt

Examples:

| Branch name | Jira ID |
| --- | --- |
| `feature/ABC-123-login-fix` | `ABC-123` |
| `abc-123-login-fix` | `ABC-123` |
| `bugfix/LH-104155-pr-demo` | `LH-104155` |

## Generated PR Template

The generated PR description follows this structure:

```md
https://jira-eng-rtp3.cisco.com/jira/browse/ABC-123

## Description

### Problem:
What problem is seen by the user or customer.

### RootCause:
Why the issue is happening.

### Solution:
How the PR addresses the issue.

### UI messages
Are there UI messages added in this review? YES/NO/NA
If yes, is it reviewed by doc team? YES/NA/It is a small change to existing message

### Testing done:
- Completed validation.

### Pending tests:
- Remaining validation, if any.
```

## Existing PR Behavior

If an open PR already exists for the current branch, the script updates that PR body instead of creating a duplicate.

If a previous PR from the branch is closed, the script creates a new PR.

If a previous PR from the branch is already merged, the script does not create another PR from the same branch.

## Generated Files

These files are generated locally and ignored by Git:

- `PR_DESCRIPTION_PREVIEW.md`
- `PR_DESCRIPTION.md`
- `diff.txt`
- `diff_stat.txt`
- `diff_limited.txt`
- `request.json`
- `prompt.txt`

## Troubleshooting

### `Uncommitted changes detected`

Commit or stash your local changes before running:

```bash
git status
git add .
git commit -m "your message"
```

### `Branch not pushed`

Push your current branch:

```bash
git push origin <branch-name>
```

### `gh auth status` is not logged in

Run:

```bash
gh auth login
```

### `invalid_client` from Cisco OAuth

Regenerate `CIRCUIT_OAUTH_BASIC`:

```bash
echo -n 'CLIENT_ID:CLIENT_SECRET' | base64
```

Then update `.env` and test again.

### No Jira ID detected

Use a branch name that includes a Jira key, or pass one manually:

```bash
npm run pr -- --jira ABC-123
```

## Useful Commands

```bash
npm ci
npm run pr -- --help
npm run pr
npm run pr -- --jira ABC-123
npm run pr -- --web
gh auth status
git status
```
