# PR Automation

PR Automation is a local Node.js tool that drafts consistent pull request descriptions from your branch diff, links the right Jira ticket, gives you a preview to edit, and then creates or updates the GitHub PR through GitHub CLI.

The actual Node package lives in [`PR_Automation`](./PR_Automation).

## Why this exists

Writing PR descriptions by hand is slow and easy to make inconsistent. Important review context like the problem, root cause, solution, test coverage, and pending validation can be missed, which leads to review delays and extra back-and-forth.

This tool automates the boring part:

- Reads your branch diff.
- Resolves the Jira ticket from CLI input, environment config, branch name, or prompt.
- Sends the diff and template to Cisco Circuit AI.
- Writes a local preview file that you can edit before creating the PR.
- Creates a new PR or updates an existing open PR with GitHub CLI.

## Quick Start

```bash
cd PR_Automation
npm ci
npm run pr
```

For the full installation, Circuit credential setup, GitHub CLI authentication, and workflow details, see [`PR_Automation/README.md`](./PR_Automation/README.md).
