import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { dirname, extname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { failedSourceFeedFailures, sourceManifestFailures } from "./source-status-contract.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2] || "gate0";
const modes = new Set(["gate0", "specs", "quick", "full"]);
if (!modes.has(mode)) throw new Error(`Unknown verification mode: ${mode}`);
const publicationWorkflow = process.env.GOVINTEL_PUBLICATION_WORKFLOW === "1";

const failures = [];
const required = [
  ".git",
  ".gitignore",
  ".env.example",
  "README.md",
  "package.json",
  "requirements.txt",
  "collect.py",
  "online_collect.py",
  "intel_v2/checkpoint_code_binding.py",
  "tests/test_checkpoint_code_binding.py",
  "tests/test_news_list_runtime_binding_integration.py",
  "scripts/candidate-runtime-canary.py",
  "scripts/verify-candidate-observation-window.py",
  "scripts/verify-publication-bundle.py",
  ".github/workflows/pages.yml",
  ".github/workflows/publication-alert-drill.yml",
  "scripts/publication-alert.py",
  "scripts/publication-alert-drill-health.py",
  "SUBMISSION.md",
  "docs/DEMO_SCRIPT.md",
  "docs/SUBMISSION_CHECKLIST.md",
  "docs/KIRO_USAGE.md",
  "migrations/0001_ingestion_core.sql",
  "migrations/0002_source_snapshots.sql",
  "migrations/0003_detail_recheck.sql",
  "migrations/0004_detail_recheck_budget.sql",
  "apps/web/scripts/migrate.mjs",
  "apps/web/next.config.mjs",
  "apps/web/public/data/source-status.json",
  "apps/web/public/data/system-health.json",
  "apps/web/public/data/source-policy.json",
  "apps/web/public/data/retention-policy-binding.json",
  "apps/web/public/data/public-event-demo.json",
  "apps/web/components/PublicEventFusionDemo.js",
  "apps/web/scripts/sync-source-policy.mjs",
  "apps/web/public/data/intelligence-feed.json",
  "intel_v2/handoff.py",
  "intel_v2/review.py",
  "intel_v2/located_facts.py",
  "intel_v2/query_domain.py",
  "intel_v2/public_brief.py",
  "intel_v2/detail_recheck.py",
  "intel_v2/detail_recheck_budget.py",
  "intel_v2/detail_recheck_http.py",
  "intel_v2/discovery_adapter.py",
  "intel_v2/discovery_projection.py",
  "scripts/discovery-signals.py",
  "apps/web/public/data/discovery-signals.json",
  "intel_v2/role_profiles.py",
  "scripts/handoff-state.py",
  "scripts/review-inbox.py",
  "scripts/located-facts.py",
  "docs/govintel/official-document-rules.v1.json",
  "docs/govintel/source-policy.approved.json",
  "docs/govintel/issue-48-official-document-replay.md",
  "docs/govintel/role-profiles.v1.json",
  "docs/govintel/official-document-receipt.v1.json",
  "scripts/discovery-adapter.py",
  "scripts/verify-v2-publication.py",
  "state/v2-handoff-state.json",
  "state/review-inbox.json",
  "state/feedback.json",
  "scripts/query-gateway.py",
  "scripts/query-gateway-stdio.py",
  "scripts/answer-gate-runner.mjs",
  "apps/web/lib/answer-evidence-gate.js",
  "apps/web/tests/answer-evidence-gate.test.mjs",
  "apps/web/tests/answer-gate-runner.test.mjs",
  "apps/web/lib/controlled-answer-client.js",
  "apps/web/tests/controlled-answer-client.test.mjs",
  "scripts/verify-current-checkout.py",
  "scripts/retention-policy.py",
  "scripts/source-governance.py",
  "intel_v2/freshness_policy.py",
  "tests/test_source_governance.py",
  "tests/governed_policy_fixture.py",
  "tests/test_source_governance_integration.py",
  "tests/fixtures/source-policy/publication-metadata-v3.json",
  "workers/query-gateway/src/public-brief.js",
  "scripts/schema_drift.py",
  "scripts/npa-source-inventory.py",
  "scripts/feedback.py",
  "scripts/verify-source-policy-integration.py",
  "scripts/replay-commute-reopen.py",
  "intel_v2/commute_replay.py",
  "eval/gold/v6/commute-reopen-v1/manifest.json",
  "eval/gold/v6/commute-reopen-v1/session.json",
  "eval/gold/v6/commute-reopen-v1/cases.jsonl",
  "eval/gold/v6/commute-reopen-v1/annotations.json",
  "eval/gold/v6/commute-reopen-v1/cost-ledger.json",
  "tests/test_commute_reopen_replay.py",
  "intel_v2/npa_source_adapters.py",
  "intel_v2/npa_news.py",
  "tests/test_npa_news.py",
  "scripts/npa-news-candidate.py",
  "intel_v2/feedback.py",
  "scripts/detail-recheck-budget.py",
  "docs/govintel/npa-source-inventory.v1.json",
  "docs/govintel/issue-28-npa-source-matrix.md",
  "docs/govintel/issue-37-feedback-loop.md",
  "scripts/migration_replay.py",
  "docs/govintel/retention-rights-policy.v1.json",
  "docs/govintel/issue-14-cross-agency-collectors.md",
  "tests/test_query_gateway.py",
  "tests/test_query_domain.py",
  "tests/test_query_gateway_domain.py",
  "tests/test_query_gateway_stdio.py",
  "tests/test_review_inbox.py",
  "tests/test_located_facts.py",
  "tests/test_detail_recheck.py",
  "tests/test_detail_recheck_database.py",
  "tests/test_discovery_adapter.py",
  "tests/test_role_profiles.py",
  "tests/test_v2_publication_contract.py",
  "tests/test_publication_state_branch.py",
  "tests/test_publication_propagation.py",
  "scripts/verify-display-cap-runtime.py",
  "scripts/record-subtest-evidence.py",
  "tests/test_publication_outcome.py",
  "tests/test_publication_alert.py",
  "scripts/e2e-browser.mjs",
  "tests/test_retention_policy.py",
  "tests/test_schema_drift.py",
  "tests/test_npa_source_inventory.py",
  "tests/test_feedback.py",
  "tests/test_source_policy_integration.py",
  "tests/fixtures/npa/batch1.json",
  "tests/test_migration_replay.py",
  "apps/web/public/data/schema-drift.json",
  "tests/fixtures/located-facts/official-news.html",
  "tests/fixtures/located-facts/official-data.json",
  "intel_v2/live_meeting.py",
  "scripts/live-meeting.py",
  "tests/test_live_meeting.py",
  "tests/test_live_meeting_scenarios.py",
  "tests/fixtures/live-meeting",
  "docs/govintel/issue-13-live-meeting.md",
  "tests/fixtures/discovery/dashboard-feed.v1.json",
  "tests/fixtures/discovery/official-matches.json",
  "apps/web/app/api/health.json/route.js",
  "apps/web/app/api/status.json/route.js",
  "evaluation/ingestion-record.schema.json",
  "evaluation/ingestion-record.example.json",
  "tests/test_source_ingestion.py",
  "tests/test_source_transport_recovery.py",
  "tests/test_official_source_dates.py",
  "tests/test_collection_slot_dates.py",
  "tests/test_date_metadata_projection.py",
  ".kiro/steering/product.md",
  ".kiro/steering/tech.md",
  ".kiro/steering/structure.md",
  ".kiro/steering/evidence-and-safety.md",
  ".kiro/hooks/check-on-save.json",
  ".kiro/hooks/spec-ready-gate.json",
  ".kiro/hooks/task-verification.json",
];
const specNames = [
  "source-ingestion-and-provenance",
  "five-minute-homepage",
  "council-prep-and-evidence",
  "live-intelligence-feed",
];
for (const spec of specNames) {
  for (const artifact of ["requirements.md", "design.md", "tasks.md"]) {
    required.push(`.kiro/specs/${spec}/${artifact}`);
  }
}

for (const path of required) {
  if (!existsSync(resolve(root, path))) failures.push(`missing:${path}`);
}

async function read(path) {
  return readFile(resolve(root, path), "utf8");
}

if (!failures.length) {
  const packageJson = JSON.parse(await read("package.json"));
  if (!packageJson.private) failures.push("package.json must remain private");

  for (const hookFile of ["check-on-save.json", "spec-ready-gate.json", "task-verification.json"]) {
    const hook = JSON.parse(await read(`.kiro/hooks/${hookFile}`));
    if (hook.version !== "v1" || !Array.isArray(hook.hooks) || !hook.hooks.length) {
      failures.push(`invalid-hook-schema:${hookFile}`);
      continue;
    }
    for (const item of hook.hooks) {
      if (!/^[A-Z][A-Za-z]+$/.test(item.trigger || "")) failures.push(`invalid-trigger:${hookFile}`);
      if (item.action?.type !== "command" || !item.action.command) failures.push(`invalid-action:${hookFile}`);
    }
  }

  const readme = await read("README.md");
  for (const heading of ["## Setup", "## Run", "## Verification", "## Kiro workflow", "## Costs and third parties", "## Limitations", "## License and data rights"]) {
    if (!readme.includes(heading)) failures.push(`README missing ${heading}`);
  }

  const workflow = await read(".github/workflows/pages.yml");
  if ((workflow.match(/^\s*- cron:/gm) || []).length !== 2) failures.push("pages:expected-two-schedules");
  for (const token of ["30 22 * * *", "30 10 * * *", "actions/configure-pages@v6", "actions/deploy-pages@v5", "--demo-output apps/web/public/data/source-status.json"]) {
    if (!workflow.includes(token)) failures.push(`pages:missing-${token}`);
  }
  for (const token of [
    "scripts/publication-state-branch.py restore",
    "scripts/publication-state-branch.py persist",
    "scripts/publication-state-branch.py acknowledge",
    "--branch publication-state",
    "LEGACY_BOOTSTRAP: ${{ steps.restore_state.outputs.legacy_bootstrap }}",
    '|| "$LEGACY_BOOTSTRAP" == "true"',
    'GOVINTEL_PUBLICATION_WORKFLOW: "1"',
  ]) {
    if (!workflow.includes(token)) failures.push(`pages:missing-protected-state-lifecycle-${token}`);
  }
  if (/\bgit\s+push\b[^\n]*(?:\bmain\b|refs\/heads\/main)/i.test(workflow)) {
    failures.push("pages:direct-main-push-forbidden");
  }

  const status = JSON.parse(await read("apps/web/public/data/source-status.json"));
  const sourcePolicy = JSON.parse(await read("apps/web/public/data/source-policy.json"));
  const systemHealth = JSON.parse(await read("apps/web/public/data/system-health.json"));
  const schemaDrift = JSON.parse(await read("apps/web/public/data/schema-drift.json"));
  if (systemHealth.schema_version !== 1 ||
      !["HEALTHY", "DEGRADED", "STALE", "PARTIAL", "BLOCKED", "UNKNOWN"].includes(systemHealth.overall) ||
      !systemHealth.lanes || typeof systemHealth.lanes !== "object" || !Array.isArray(systemHealth.stages)) {
    failures.push("system-health:invalid-machine-readable-receipt");
  }
  if (schemaDrift.schema_version !== 1 ||
      !["HEALTHY", "DEGRADED", "BLOCKED", "UNKNOWN"].includes(schemaDrift.overall) ||
      !Array.isArray(schemaDrift.sources) || !Array.isArray(schemaDrift.review_inbox)) {
    failures.push("schema-drift:invalid-machine-readable-receipt");
  }
  const activeSourceIds = new Set(sourcePolicy.active_source_ids || []);
  const statusSourceIds = new Set((status.sources || []).map(source => source?.source_id));
  const failedSourceIds = new Set((status.sources || [])
    .filter(source => source?.source_health === "FAILED")
    .map(source => source.source_id));
  if (status.mode !== "COMPETITION_DEMO") failures.push("demo-status:invalid-mode");
  if (activeSourceIds.size === 0 || statusSourceIds.size !== activeSourceIds.size ||
      [...activeSourceIds].some(sourceId => !statusSourceIds.has(sourceId))) {
    failures.push("demo-status:source-coverage-does-not-match-policy");
  }
  if (!(Date.parse(status.next_update_at) > Date.parse(status.generated_at))) failures.push("demo-status:next-update-not-future");
  for (const source of status.sources || []) {
    if (!/^https:\/\//.test(source.source_url || "")) failures.push(`demo-status:${source.source_id}:invalid-url`);
    failures.push(...sourceManifestFailures(source));
    if (!Array.isArray(source.intelligence_gaps)) failures.push(`demo-status:${source.source_id}:invalid-gaps`);
  }

  const feed = JSON.parse(await read("apps/web/public/data/intelligence-feed.json"));
  if (feed.schema_version !== 1) failures.push("feed:invalid-schema-version");
  if (!Array.isArray(feed.items)) failures.push("feed:items-not-array");
  if (!feed.generated_at) failures.push("feed:missing-generated-at");
  if (!feed.source_summary) failures.push("feed:missing-source-summary");
  for (const item of feed.items || []) {
    if (!item.stable_id) failures.push(`feed:item-missing-stable-id`);
    if (!/^https:\/\//.test(item.official_url || "")) failures.push(`feed:${item.stable_id || "unknown"}:invalid-url`);
    if (item.freshness_status === "VERY_STALE" && item.eligibility === "HOME_CANDIDATE") {
      failures.push(`feed:${item.stable_id}:stale-marked-eligible`);
    }
    if (item.freshness_status === "NO_DATA" && item.eligibility === "HOME_CANDIDATE") {
      failures.push(`feed:${item.stable_id}:nodata-marked-eligible`);
    }
    if (item.change_type === "UNCHANGED" && item.eligibility === "HOME_CANDIDATE") {
      failures.push(`feed:${item.stable_id}:unchanged-marked-eligible`);
    }
    if (item.window_completeness === "PARTIAL" && item.eligibility === "HOME_CANDIDATE") {
      failures.push(`feed:${item.stable_id}:partial-marked-eligible`);
    }
    failures.push(...failedSourceFeedFailures(item, failedSourceIds));
  }
}

function run(program, args, label, capture = false) {
  const result = spawnSync(program, args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PYTHONUTF8: "1" },
    stdio: capture ? "pipe" : "inherit",
  });
  if (result.error || result.status !== 0) failures.push(`${label}:exit=${result.status ?? "spawn-error"}`);
  return result;
}

function runNpm(args, label) {
  if (process.platform === "win32") {
    return run(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `npm ${args.join(" ")}`], label);
  }
  return run("npm", args, label);
}

const git = run("git", ["rev-parse", "--is-inside-work-tree"], "git-root", true);
if (git.status === 0 && git.stdout.trim() !== "true") failures.push("git-root:not-inside-work-tree");
const ignoredKiro = spawnSync("git", ["check-ignore", "-q", ".kiro/steering/product.md"], { cwd: root, stdio: "ignore" });
if (ignoredKiro.status === 0) failures.push(".kiro must not be ignored");
else if (ignoredKiro.status !== 1) failures.push(`kiro-ignore-probe:exit=${ignoredKiro.status ?? "spawn-error"}`);

const excludedDirs = new Set([".git", ".next", ".gstack", "node_modules", "__pycache__", "graphify-out", ".pytest_cache", "out", "output", "runtime-evidence"]);
const textExtensions = new Set([".css", ".env", ".html", ".js", ".json", ".md", ".mjs", ".py", ".sql", ".toml", ".txt", ".yaml", ".yml"]);
const secretPatterns = [
  /-----BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----/,
  /AKIA[0-9A-Z]{16}/,
  /AIza[0-9A-Za-z_-]{35}/,
  /github_pat_[0-9A-Za-z_]{20,}/,
  /ghp_[0-9A-Za-z]{30,}/,
  /(?:^|[^A-Za-z0-9])(?:sk-|gsk_)[0-9A-Za-z_-]{20,}/,
];

async function scanSecrets(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && excludedDirs.has(entry.name)) continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      await scanSecrets(path);
      continue;
    }
    if (!textExtensions.has(extname(entry.name).toLowerCase()) && ![".env", ".env.example"].includes(entry.name)) continue;
    if ((await stat(path)).size > 2_000_000) continue;
    const content = await readFile(path, "utf8");
    if (secretPatterns.some((pattern) => pattern.test(content))) failures.push(`secret-pattern:${relative(root, path)}`);
  }
}
await scanSecrets(root);

if (["specs", "quick", "full"].includes(mode) && !failures.length) {
  for (const spec of specNames) {
    const base = `.kiro/specs/${spec}`;
    const requirements = await read(`${base}/requirements.md`);
    const design = await read(`${base}/design.md`);
    const tasks = await read(`${base}/tasks.md`);
    if (!requirements.includes("THE SYSTEM SHALL")) failures.push(`${spec}:missing-EARS-requirement`);
    for (const contract of ["Deterministic checks", "Generator", "Verifier", "Failure states", "Retry limit", "Acceptance command"]) {
      if (!design.includes(contract)) failures.push(`${spec}:missing-${contract}`);
    }
    if (!tasks.includes("Acceptance:")) failures.push(`${spec}:missing-task-acceptance`);
  }
}

function findPython() {
  for (const candidate of process.platform === "win32" ? ["python", "py"] : ["python3", "python"]) {
    const args = candidate === "py" ? ["-3", "--version"] : ["--version"];
    if (spawnSync(candidate, args, { stdio: "ignore" }).status === 0) return { command: candidate, prefix: candidate === "py" ? ["-3"] : [] };
  }
  return null;
}

if (["quick", "full"].includes(mode) && !failures.length) {
  const python = findPython();
  if (!python) failures.push("python:not-found");
  if (publicationWorkflow) {
    console.log("VERIFY_NOTE current-checkout runtime skipped for the generated Pages publication workspace");
  }
  runNpm(["--prefix", "apps/web", "test"], "web-tests");
  if (python) {
    const checks = [
      ["contract-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "evaluation", "-p", "test_source_value_contract.py", "-v"]],
      ["ingestion-contract-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_source_ingestion.py", "-v"]],
      ["system-health-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_system_health.py", "-v"]],
      ["schema-drift-self-check", ["-X", "utf8", "scripts/schema_drift.py", "--self-check"]],
      ["schema-drift-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_schema_drift.py", "-v"]],
      ["npa-source-inventory-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_npa_source_inventory.py", "-v"]],
      ["news-list-parser-page-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_news_list_parser_page.py", "-v"]],
      ["news-list-checkpoint-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_news_list_checkpoint.py", "-v"]],
      ["checkpoint-code-binding-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_checkpoint_code_binding.py", "-v"]],
      ["news-list-runtime-binding-integration-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_news_list_runtime_binding_integration.py", "-v"]],
      ["source-scope-contract-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_source_scope_contracts.py", "-v"]],
      ["s019-meeting-metadata-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_s019_meeting_metadata.py", "-v"]],
      ["reference-csv-audit-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_reference_csv_audit.py", "-v"]],
      ["reference-json-collection-audit-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_reference_json_collection_audit.py", "-v"]],
      ["reference-resource-validator-review-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_reference_resource_validator_review.py", "-v"]],
      ["npa-news-candidate-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_npa_news.py", "-v"]],
      ["npa-source-inventory-self-check", ["-X", "utf8", "scripts/npa-source-inventory.py", "--self-check"]],
      ["feedback-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_feedback.py", "-v"]],
      ["feedback-self-check", ["-X", "utf8", "scripts/feedback.py", "self-check"]],
      ["detail-recheck-budget-self-check", ["-X", "utf8", "scripts/detail-recheck-budget.py", "--self-check"]],
      ["source-policy-integration-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_source_policy_integration.py", "-v"]],
      ["source-governance-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_source_governance.py", "-v"]],
      ["source-governance-integration-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_source_governance_integration.py", "-v"]],
      ["source-policy-replay-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_source_policy_replay.py", "-v"]],
      ["source-policy-integration-self-check", ["-X", "utf8", "scripts/verify-source-policy-integration.py", "--self-check"]],
      ["migration-replay-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_migration_replay.py", "-v"]],
      ["migration-replay-self-check", ["-X", "utf8", "scripts/migration_replay.py", "self-check"]],
      ["system-health-receipt", ["-X", "utf8", "scripts/system-health.py", "--output", "apps/web/public/data/system-health.json"]],
      ["query-gateway-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_query_gateway.py", "-v"]],
      ["query-generation-fallback-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_query_generation_fallback.py", "-v"]],
      ["release-verification-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_release_verification.py", "-v"]],
      ["query-domain-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_query_domain.py", "-v"]],
      ["query-gateway-domain-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_query_gateway_domain.py", "-v"]],
      ["query-gateway-stdio-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_query_gateway_stdio.py", "-v"]],
      ["handoff-state-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_handoff_state.py", "-v"]],
      ["handoff-state-self-check", ["-X", "utf8", "scripts/handoff-state.py", "self-check"]],
      ["review-inbox-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_review_inbox.py", "-v"]],
      ["review-inbox-self-check", ["-X", "utf8", "scripts/review-inbox.py", "self-check"]],
      ["located-facts-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_located_facts.py", "-v"]],
      ["located-facts-self-check", ["-X", "utf8", "scripts/located-facts.py", "self-check"]],
      ["detail-recheck-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_detail_recheck.py", "-v"]],
      ["detail-recheck-database-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_detail_recheck_database.py", "-v"]],
      ["discovery-adapter-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_discovery_adapter.py", "-v"]],
      ["discovery-adapter-self-check", ["-X", "utf8", "scripts/discovery-adapter.py", "self-check"]],
      ["discovery-projection-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_discovery_projection.py", "-v"]],
      ["discovery-signals-self-check", ["-X", "utf8", "scripts/discovery-signals.py", "self-check"]],
      ["role-profile-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_role_profiles.py", "-v"]],
      ["v2-publication-contract-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_v2_publication_contract.py", "-v"]],
      ["publication-state-branch-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_publication_state_branch.py", "-v"]],
      ["publication-propagation-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_publication_propagation.py", "-v"]],
      ["publication-outcome-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_publication_outcome.py", "-v"]],
      ["publication-data-receipt-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_publication_data_receipt.py", "-v"]],
      ["publication-evidence-producer-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_publication_evidence_producer.py", "-v"]],
      ["national-sync-scheduling-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_national_sync_scheduling.py", "-v"]],
      ["national-zero-rows-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_national_zero_rows.py", "-v"]],
      ["national-khh-catalog-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_national_khh_catalog*.py", "-v"]],
      ["national-cons-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_national_cons*.py", "-v"]],
      ["national-tao-catalog-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_national_tao_catalog*.py", "-v"]],
      ["national-tao-qa-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_national_tao_qa*.py", "-v"]],
      ["national-sync-tao-qa-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_national_sync_tao_qa.py", "-v"]],
      ["publication-alert-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_publication_alert.py", "-v"]],
      ...(publicationWorkflow ? [] : [["current-checkout-tests", ["-X", "utf8", "scripts/verify-current-checkout.py", "--mode", "core"]]]),
      ["retention-policy-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_retention_policy.py", "-v"]],
      ["work-rights-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_work_rights.py", "-v"]],
      ["retention-policy-self-check", ["-X", "utf8", "scripts/retention-policy.py", "--self-check"]],
      ["news-list-collector-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_news_list_collector.py", "-v"]],
      ["news-list-budget-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_news_list_budget.py", "-v"]],
      ["news-list-terminal-page-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_news_list_terminal_page.py", "-v"]],
      ["live-canary-transport-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_live_canary_transport.py", "-v"]],
      ["live-meeting-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_live_meeting*.py", "-v"]],
      ["live-meeting-self-check", ["-X", "utf8", "scripts/live-meeting.py", "self-check"]],
      ["source-transport-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_source_transport.py", "-v"]],
      ["source-transport-recovery-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_source_transport_recovery.py", "-v"]],
      ["official-source-dates-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_official_source_dates.py", "-v"]],
      ["collection-slot-dates-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_collection_slot_dates.py", "-v"]],
      ["date-metadata-projection-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_date_metadata_projection.py", "-v"]],
      ["candidate-canary-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_candidate_runtime_canary.py", "-v"]],
      ["candidate-observation-window-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_candidate_observation_window.py", "-v"]],
      ["free-model-synthetic-offline-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_free_model_synthetic.py", "-v"]],
      ["capacity-plan-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_capacity_plan.py", "-v"]],
      ["candidate-publication-wiring-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_candidate_publication_wiring.py", "-v"]],
      ["publication-bundle-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_publication_bundle.py", "-v"]],
      ["v2-publication-check", ["-X", "utf8", "scripts/verify-v2-publication.py"]],
      ["publication-bundle-check", ["-X", "utf8", "scripts/verify-publication-bundle.py"]],
      ["audit-self-check", ["-X", "utf8", "build-seven-day-source-audit.py", "--self-check"]],
      ["canary-self-check", ["-X", "utf8", "canary-s026-s029.py", "--self-check"]],
      ["s028-165-self-check", ["-X", "utf8", "canary-s028-165.py", "--self-check"]],
      ["inventory-self-check", ["-X", "utf8", "inventory-ey-questions.py", "--self-check"]],
      ["asr-self-check", ["-X", "utf8", "groq-asr-canary.py", "--self-check"]],
      ["cer-self-check", ["-X", "utf8", "evaluation/evaluate-asr-cer.py", "--self-check"]],
      ["online-collector-self-check", ["-X", "utf8", "online_collect.py", "--self-check"]],
      ["commute-reopen-replay-tests", ["-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-p", "test_commute_reopen_replay.py", "-v"]],
      ["commute-reopen-replay-self-check", ["-X", "utf8", "scripts/replay-commute-reopen.py", "--self-check"]],
      ["candidate-observation-window-self-check", ["-X", "utf8", "scripts/verify-candidate-observation-window.py", "--self-check"]],
    ];
    for (const [label, args] of checks) run(python.command, [...python.prefix, ...args], label);
  }
  run("node", ["apps/web/scripts/migrate.mjs", "--self-check"], "migration-self-check");
  if (mode === "full") runNpm(["--prefix", "apps/web", "run", "build"], "web-build");
}

if (failures.length) {
  for (const failure of failures) console.error(`VERIFY_FAIL ${failure}`);
  process.exit(1);
}
console.log(`VERIFY_OK mode=${mode} required=${required.length} specs=${specNames.length} secrets=0`);
