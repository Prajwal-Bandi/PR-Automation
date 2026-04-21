/*
====================================================
Level 1 – AI PR Automation using Cisco Circuit
Production Optimized Version
====================================================

Features:
- Buffer overflow protection
- Diff size limiting
- Jira auto-detection + manual fallback
- Prevents execution with uncommitted changes
- Ensures branch is pushed
- Updates existing PR if found
- Creates new PR if not found
====================================================
*/

import { execSync } from "child_process";
import axios from "axios";
import dotenv from "dotenv";
import fs from "fs";
import os from "os";
import path from "path";
import readline from "readline";

dotenv.config();

/* ===============================
   Safe Shell Runner
================================ */

function usage() {
  return `
Usage:
  npm run pr -- [options]

Options:
  --jira ABC-123        Override Jira detection (skips prompt)
  --yes, --confirm      Skip confirmation prompt (proceed)
  --web                 After preview, open GitHub web PR form
  --help                Show help

Environment (.env):
  CIRCUIT_API_ENDPOINT, CIRCUIT_APP_KEY, (CIRCUIT_API_KEY or CIRCUIT_OAUTH_BASIC)
  Optional: JIRA_ID, AUTO_PR_CONFIRM=yes, AUTO_PR_MODE=web
`.trim();
}

function parseArgs(argv) {
  const args = { help: false, jira: null, confirm: false, mode: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--help" || a === "-h") args.help = true;
    else if (a === "--yes" || a === "--confirm" || a === "-y") args.confirm = true;
    else if (a === "--web") args.mode = "web";
    else if (a === "--jira") args.jira = (argv[i + 1] || "").trim(), (i += 1);
  }
  return args;
}

function requireEnv(name) {
  const value = (process.env[name] || "").trim();
  if (!value) throw new Error(`Missing ${name}. Set it in .env.`);
  return value;
}

function run(cmd) {
  return execSync(cmd, {
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 50, // 50MB buffer
  }).trim();
}

/* ===============================
   Git Utilities
================================ */

function getBranch() {
  return run("git branch --show-current");
}

function getBaseBranch() {
  return run(
    "git remote show origin | grep 'HEAD branch' | awk '{print $NF}'"
  );
}

function hasUncommittedChanges() {
  return run("git status --porcelain").length > 0;
}

function isBranchPushed(branch) {
  try {
    run(`git ls-remote --exit-code --heads origin ${branch}`);
    return true;
  } catch {
    return false;
  }
}

function getDiff(base) {
  run(`git fetch origin ${base}`);
  return run(
    `git diff origin/${base}...HEAD | head -n 3000`
  );
}

/* ===============================
   Jira Handling
================================ */

function askQuestion(query) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) =>
    rl.question(query, (answer) => {
      rl.close();
      resolve(answer);
    })
  );
}

async function resolveJira(branch) {
  const cliJira = (process.env.CLI_JIRA_ID || "").trim();
  if (cliJira) {
    const normalized = cliJira.toUpperCase();
    if (!/^[A-Z][A-Z0-9]+-\d+$/.test(normalized)) {
      throw new Error(
        `Invalid --jira value "${cliJira}". Expected format ABC-123.`
      );
    }
    console.log("Jira provided via CLI:", normalized);
    return normalized;
  }

  const envJira = (process.env.JIRA_ID || "").trim();
  if (envJira) {
    const normalized = envJira.toUpperCase();
    if (!/^[A-Z][A-Z0-9]+-\d+$/.test(normalized)) {
      throw new Error(
        `Invalid JIRA_ID env var "${envJira}". Expected format ABC-123.`
      );
    }
    console.log("Jira provided via env:", normalized);
    return normalized;
  }

  // Detect Jira key anywhere in the branch name (case-insensitive), e.g.:
  // - lh-097-demo -> LH-097
  // - feature/LH-104155-pr-demo -> LH-104155
  const match = branch.match(/([A-Za-z][A-Za-z0-9]+-\d+)/);

  if (match) {
    const normalized = match[0].toUpperCase();
    console.log("Jira detected:", normalized);
    return normalized;
  }

  console.log("No Jira ID found in branch.");

  let jira;

  while (true) {
    jira = (
      await askQuestion(
        "Enter Jira ID (format ABC-123, example LH-104155): "
      )
    )
      .trim()
      .toUpperCase();

    if (/^[A-Z][A-Z0-9]+-\d+$/.test(jira)) break;

    console.log("Invalid Jira format. Expected ABC-123 (example: LH-104155).");
  }

  return jira;
}

/* ===============================
   Circuit Auth (API Key or OAuth)
================================ */

function circuitTokenCacheFile() {
  const dir = path.join(os.homedir(), ".cache", "pr-automation-demo");
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    // If cache dir can't be created, fall back to OS tmp.
    return path.join(os.tmpdir(), "pr-automation-demo-circuit-token.json");
  }
  return path.join(dir, "circuit-token.json");
}

function readCachedCircuitToken() {
  try {
    const raw = fs.readFileSync(circuitTokenCacheFile(), "utf8");
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.accessToken === "string" &&
      typeof parsed.expiresAtMs === "number"
    ) {
      return parsed;
    }
  } catch {
    // Ignore cache read errors.
  }
  return null;
}

function writeCachedCircuitToken(accessToken, expiresAtMs) {
  try {
    fs.writeFileSync(
      circuitTokenCacheFile(),
      JSON.stringify({ accessToken, expiresAtMs }),
      "utf8"
    );
  } catch {
    // Best-effort cache only.
  }
}

async function fetchCircuitOAuthToken() {
  const basic = (process.env.CIRCUIT_OAUTH_BASIC || "").trim();
  if (!basic) {
    throw new Error(
      "Missing Circuit credentials. Set CIRCUIT_API_KEY or CIRCUIT_OAUTH_BASIC in .env."
    );
  }

  const url = "https://id.cisco.com/oauth2/default/v1/token";
  const body = new URLSearchParams({ grant_type: "client_credentials" });

  if (
    process.env.HTTPS_PROXY ||
    process.env.HTTP_PROXY ||
    process.env.ALL_PROXY ||
    process.env.https_proxy ||
    process.env.http_proxy ||
    process.env.all_proxy
  ) {
    process.env.NO_PROXY = `${process.env.NO_PROXY || ""},id.cisco.com`;
    process.env.no_proxy = `${process.env.no_proxy || ""},id.cisco.com`;
  }

  const response = await axios.post(url, body.toString(), {
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${basic}`,
    },
    timeout: 20000,
    validateStatus: () => true,
  });

  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `OAuth token request failed (${response.status}): ${
        typeof response.data === "string"
          ? response.data
          : JSON.stringify(response.data)
      }`
    );
  }

  const accessToken = response.data?.access_token;
  const expiresInSec = Number(response.data?.expires_in || 3600);
  if (!accessToken) {
    throw new Error(
      `OAuth token response missing access_token: ${JSON.stringify(response.data)}`
    );
  }

  const expiresAtMs = Date.now() + Math.max(0, expiresInSec - 60) * 1000; // refresh 60s early
  writeCachedCircuitToken(accessToken, expiresAtMs);
  return accessToken;
}

async function resolveCircuitApiKey() {
  const staticKey = (process.env.CIRCUIT_API_KEY || "").trim();
  if (staticKey) return staticKey;

  const cached = readCachedCircuitToken();
  if (cached && Date.now() < cached.expiresAtMs) {
    return cached.accessToken;
  }

  return fetchCircuitOAuthToken();
}

/* ===============================
   PR Handling
================================ */

function getExistingPR(branch) {
  try {
    const raw = run(
      `gh pr list --head ${branch} --state all --json number,state,url --jq '.[0]'`
    );
    if (!raw || raw === "null") return null;
    const pr = JSON.parse(raw);
    if (!pr?.number || !pr?.state) return null;
    return pr;
  } catch {
    return null;
  }
}

function createPR(title, body, base, branch) {
  const tempFile = "PR_DESCRIPTION.md";

  fs.writeFileSync(tempFile, body);

  const result = run(`
gh pr create \
  --title "${title}" \
  --body-file ${tempFile} \
  --base ${base} \
  --head ${branch}
  `);

  fs.unlinkSync(tempFile);

  return result;
}

function updatePR(prNumber, body) {
  const tempFile = "PR_DESCRIPTION.md";

  fs.writeFileSync(tempFile, body);

  const result = run(`
gh pr edit ${prNumber} \
  --body-file ${tempFile}
  `);

  fs.unlinkSync(tempFile);

  return result;
}

/* ===============================
   AI Generator (Circuit)
================================ */

async function generateDescription(jira, diff) {
  const apiKey = await resolveCircuitApiKey();

  requireEnv("CIRCUIT_API_ENDPOINT");
  requireEnv("CIRCUIT_APP_KEY");

  const prompt = `
You are a senior software engineer generating a Pull Request description.

Follow template EXACTLY.
Do not add extra sections.
Return only formatted PR description.

Template:

https://jira-eng-rtp3.cisco.com/jira/browse/${jira}

## Description

### Problem:
Describe the user problem.

### RootCause:
Describe technical root cause.

### Solution:
Explain how PR resolves issue.

### UI messages
Are there UI messages added in this review? YES/NO/NA
If yes, is it reviewed by doc team? YES/NA/It is a small change to existing message

### Testing done:
- List completed tests

### Pending tests:
- List pending tests

Use this git diff:

${diff}
`;

  const response = await axios.post(
    process.env.CIRCUIT_API_ENDPOINT,
    {
      user: JSON.stringify({
        appkey: process.env.CIRCUIT_APP_KEY,
      }),
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
    },
    {
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "api-key": apiKey,
      },
      timeout: 20000,
    }
  );

  return response.data.choices[0].message.content;
}

function normalizePrBody(description, jira) {
  const jiraUrl = `https://jira-eng-rtp3.cisco.com/jira/browse/${jira}`;

  let body = (description || "").trim();

  // If the model echoed UNKNOWN, replace it with the resolved Jira key.
  body = body.replace(
    /https:\/\/jira-eng-rtp3\.cisco\.com\/jira\/browse\/UNKNOWN\b/gi,
    jiraUrl
  );

  // If no Jira URL is present at all, prepend it to keep the PR body consistent.
  if (!/https:\/\/jira-eng-rtp3\.cisco\.com\/jira\/browse\/[A-Za-z0-9-]+\b/.test(body)) {
    body = `${jiraUrl}\n\n${body}`;
  }

  return body;
}

function resolveFinalPrBody(previewFile, fallbackDescription) {
  try {
    const edited = fs.readFileSync(previewFile, "utf8").trim();
    if (edited) {
      return edited;
    }
  } catch {
    // If preview file cannot be read, fall back to generated description.
  }
  return fallbackDescription;
}

/* ===============================
   Main Execution
================================ */

async function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
      console.log(usage());
      return;
    }

    if (args.jira) process.env.CLI_JIRA_ID = args.jira;
    if (args.confirm) process.env.AUTO_PR_CONFIRM = "yes";
    if (args.mode === "web") process.env.AUTO_PR_MODE = "web";

    console.log("Starting AI PR Automation...");

    const branch = getBranch();
    const base = getBaseBranch();

    console.log("Branch:", branch);
    console.log("Base:", base);

    if (hasUncommittedChanges()) {
      console.log(
        "Uncommitted changes detected. Please commit first."
      );
      return;
    }

    if (!isBranchPushed(branch)) {
      console.log(
        `Branch not pushed. Run: git push origin ${branch}`
      );
      return;
    }

    const jira = await resolveJira(branch);
    console.log("Jira:", jira);

    console.log("Collecting git diff...");
    const diff = getDiff(base);

    if (!diff) {
      console.log("No changes detected.");
      return;
    }

    console.log("Generating AI PR description...");
    const rawDescription = await generateDescription(
      jira,
      diff
    );
    const description = normalizePrBody(rawDescription, jira);

    const previewFile = "PR_DESCRIPTION_PREVIEW.md";
    fs.writeFileSync(previewFile, description);

    console.log("\n================ PR DESCRIPTION (Preview) ================\n");
    console.log(description);
    console.log("\n==========================================================\n");
    console.log(`Saved preview to: ${previewFile}`);

    const autoConfirm =
      (process.env.AUTO_PR_CONFIRM || "").trim().toLowerCase() ===
      "yes";
    const autoMode = (process.env.AUTO_PR_MODE || "").trim().toLowerCase();

    const existingPR = getExistingPR(branch);

    if (!autoConfirm) {
      const answer = (
        await askQuestion(
          "Proceed with: [c] CLI create/update, [w] open web form, [n] skip? (n): "
        )
      )
        .trim()
        .toLowerCase();

      if (!answer || answer === "n" || answer === "no") {
        console.log(
          "PR creation skipped. Review the preview and re-run when ready."
        );
        return;
      }

      if (answer === "w" || answer === "web") {
        if (existingPR?.state === "OPEN") {
          console.log(
            `PR already exists (#${existingPR.number}). Opening it in the browser (paste preview from ${previewFile} if you want to update).`
          );
          run(`gh pr view ${existingPR.number} --web`);
          return;
        }

        console.log(
          "Opening GitHub PR creation page with title/body pre-filled..."
        );
        run(
          `gh pr create --web --title "${jira}: ${branch}" --body-file ${previewFile} --base ${base} --head ${branch}`
        );
        return;
      }

      if (answer !== "c" && answer !== "cli" && answer !== "y" && answer !== "yes") {
        console.log("Unknown choice. Skipping PR creation.");
        return;
      }
    } else if (autoMode === "web") {
      if (existingPR?.state === "OPEN") {
        run(`gh pr view ${existingPR.number} --web`);
      } else {
        run(
          `gh pr create --web --title "${jira}: ${branch}" --body-file ${previewFile} --base ${base} --head ${branch}`
        );
      }
      return;
    }

    // Re-read preview file so any manual edits are applied to the final PR body.
    const finalDescription = resolveFinalPrBody(previewFile, description);

    if (existingPR?.state === "MERGED") {
      console.log(
        `PR already merged (#${existingPR.number}). Not creating a new PR from the same branch.`
      );
      console.log(existingPR.url || "");
      return;
    }

    if (existingPR?.state === "OPEN") {
      console.log(`Updating PR #${existingPR.number}...`);
      const result = updatePR(existingPR.number, finalDescription);
      console.log("PR Updated!");
      console.log(result);
    } else {
      if (existingPR?.state === "CLOSED") {
        console.log(
          `Previous PR is closed (#${existingPR.number}). Creating a new PR...`
        );
      }
      console.log("Creating new PR...");
      const result = createPR(
        `${jira}: ${branch}`,
        finalDescription,
        base,
        branch
      );
      console.log("PR Created!");
      console.log(result);
    }
  } catch (error) {
    console.error("Error:");
    console.error(
      error.response?.data || error.message
    );
  }
}

main();
