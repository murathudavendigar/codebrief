"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  DEFAULT_OUTPUTS,
  PRESET_IDS,
  loadProjectConfig,
  resolveOutputs,
  resolveRunOptions,
} = require("../src/config");
const {
  generateOutputContent,
  generateAssistantMarkdown,
} = require("../src/generator");
const { parseProviderModels, getDefaultModel } = require("../src/models");

let failed = 0;
let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    console.error("  ✖ " + name);
    console.error("    " + err.message);
  }
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "codebrief-"));
}

const analysis = {
  name: "demo",
  packageManager: "npm",
  stack: ["javascript", "Node.js"],
  extraRules: ["Always use npm"],
  conventions: ["src/ holds source"],
  auth: "JWT",
  database: "PostgreSQL",
  scripts: { test: "node test/test.js" },
  isMonorepo: false,
  packages: [],
  api: null,
  validation: null,
  bundler: null,
  linter: null,
  formatter: null,
};

// ── config ────────────────────────────────────────────────────
test("missing .codebrief.json returns empty object", () => {
  const dir = tmpDir();
  const result = loadProjectConfig(dir);
  assert.strictEqual(result.path, null);
  assert.deepStrictEqual(result.value, {});
});

test("valid .codebrief.json is loaded", () => {
  const dir = tmpDir();
  fs.writeFileSync(
    path.join(dir, ".codebrief.json"),
    JSON.stringify({ depth: 2, outputs: ["context", "claude"] }),
  );
  const result = loadProjectConfig(dir);
  assert.strictEqual(result.value.depth, 2);
  assert.deepStrictEqual(result.value.outputs, ["context", "claude"]);
});

test("invalid JSON throws", () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, ".codebrief.json"), "{ nope");
  assert.throws(() => loadProjectConfig(dir), /Invalid \.codebrief\.json/);
});

test("non-object JSON throws", () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, ".codebrief.json"), "[]");
  assert.throws(() => loadProjectConfig(dir), /root must be an object/);
});

test("default outputs are context + cursor", () => {
  assert.deepStrictEqual(DEFAULT_OUTPUTS, ["context", "cursor"]);
  const { ids, warnings } = resolveOutputs({ config: {} });
  assert.deepStrictEqual(ids, ["context", "cursor"]);
  assert.deepStrictEqual(warnings, []);
});

test("config outputs replace defaults and always include context", () => {
  const { ids } = resolveOutputs({
    config: { outputs: ["claude"] },
  });
  assert.deepStrictEqual(ids, ["context", "claude"]);
});

test("--for adds presets", () => {
  const { ids } = resolveOutputs({
    config: {},
    forValue: "claude,agents",
  });
  assert.ok(ids.includes("cursor"));
  assert.ok(ids.includes("claude"));
  assert.ok(ids.includes("agents"));
});

test("--for all adds every preset", () => {
  const { ids } = resolveOutputs({ config: {}, forValue: "all" });
  for (const id of PRESET_IDS) {
    assert.ok(ids.includes(id), "missing " + id);
  }
});

test("--no-cursor removes cursor after merge", () => {
  const { ids } = resolveOutputs({
    config: {},
    forValue: "claude",
    noCursor: true,
  });
  assert.ok(!ids.includes("cursor"));
  assert.ok(ids.includes("claude"));
});

test("--vscode adds vscode", () => {
  const { ids } = resolveOutputs({ config: {}, vscode: true });
  assert.ok(ids.includes("vscode"));
});

test("unknown ids warn and are skipped", () => {
  const { ids, warnings } = resolveOutputs({
    config: { outputs: ["context", "nope"] },
    forValue: "bogus",
  });
  assert.ok(!ids.includes("nope"));
  assert.ok(!ids.includes("bogus"));
  assert.ok(warnings.length >= 2);
});

test("customOutputs maps path and from, invalid from falls back to agents", () => {
  const { custom, warnings } = resolveOutputs({
    config: {
      customOutputs: [
        { path: ".rulerules", from: "agents" },
        { path: "NOTES.md", from: "context" },
        { foo: 1 },
      ],
    },
  });
  assert.strictEqual(custom.length, 2);
  assert.deepStrictEqual(custom[0], { path: ".rulerules", from: "agents" });
  assert.strictEqual(custom[1].from, "agents");
  assert.ok(warnings.some((w) => /invalid from/.test(w)));
  assert.ok(warnings.some((w) => /missing path/.test(w)));
});

test("CLI flags override config for run options", () => {
  const run = resolveRunOptions({
    config: {
      depth: 2,
      ai: { enabled: true, provider: "openai", model: "gpt-4o" },
    },
    flags: {
      depth: "5",
      ai: false,
      provider: "groq",
      model: "llama-3.1-8b-instant",
      output: "/tmp/out",
    },
  });
  assert.strictEqual(run.depth, 5);
  assert.strictEqual(run.ai, true);
  assert.strictEqual(run.provider, "groq");
  assert.strictEqual(run.model, "llama-3.1-8b-instant");
  assert.strictEqual(run.outputDir, "/tmp/out");
});

test("ai object without enabled does not turn AI on", () => {
  const run = resolveRunOptions({
    config: { ai: { provider: "gemini" } },
    flags: { ai: false },
  });
  assert.strictEqual(run.ai, false);
  assert.strictEqual(run.provider, "gemini");
});

test('"ai": true enables AI', () => {
  const run = resolveRunOptions({
    config: { ai: true },
    flags: {},
  });
  assert.strictEqual(run.ai, true);
});

// ── generator ─────────────────────────────────────────────────
test("cursor output has frontmatter", () => {
  const md = generateOutputContent("cursor", {
    analysis,
    fileTree: [],
    preserved: null,
  });
  assert.ok(md.startsWith("---"));
  assert.ok(md.includes("alwaysApply: true"));
  assert.ok(md.includes("Read CONTEXT.md"));
});

test("assistant markdown includes stack, pointer, and preserved notes", () => {
  const md = generateAssistantMarkdown(
    analysis,
    {
      architectureNotes: "- Auth lives in src/auth.js",
      neverDo: "- Never add npm deps",
    },
    { heading: "Claude Code instructions" },
  );
  assert.ok(md.includes("javascript"));
  assert.ok(md.includes("Read CONTEXT.md"));
  assert.ok(md.includes("Auth lives in src/auth.js"));
  assert.ok(md.includes("Never add npm deps"));
  assert.ok(!md.includes("📁"));
});

test("claude preset has no file tree and no cursor frontmatter", () => {
  const md = generateOutputContent("claude", {
    analysis,
    fileTree: [{ type: "file", name: "index.js", depth: 0 }],
    preserved: null,
  });
  assert.ok(md.includes("Claude Code instructions"));
  assert.ok(!md.startsWith("---"));
  assert.ok(!md.includes("index.js"));
});

test("unknown output id returns null", () => {
  assert.strictEqual(
    generateOutputContent("nope", { analysis, fileTree: [], preserved: null }),
    null,
  );
});

// ── models ────────────────────────────────────────────────────
test("parse OpenAI-style payload and skip embeddings", () => {
  const ids = parseProviderModels("openai", {
    data: [
      { id: "gpt-4o" },
      { id: "text-embedding-3-large" },
      { id: "whisper-1" },
      { id: "o3" },
    ],
  });
  assert.deepStrictEqual(ids, ["gpt-4o", "o3"]);
});

test("parse Gemini payload and strip models/ prefix", () => {
  const ids = parseProviderModels("gemini", {
    models: [{ name: "models/gemini-2.5-flash" }, { name: "models/gemini-2.5-pro" }],
  });
  assert.deepStrictEqual(ids, ["gemini-2.5-flash", "gemini-2.5-pro"]);
});

test("parse Ollama tags payload", () => {
  const ids = parseProviderModels("ollama", {
    models: [{ name: "llama3.3:latest" }, { name: "mistral" }],
  });
  assert.deepStrictEqual(ids, ["llama3.3:latest", "mistral"]);
});

test("groq default still comes from static catalog", () => {
  assert.strictEqual(getDefaultModel("groq"), "llama-3.3-70b-versatile");
});

test("empty or invalid payload returns []", () => {
  assert.deepStrictEqual(parseProviderModels("openai", null), []);
  assert.deepStrictEqual(parseProviderModels("openai", {}), []);
});

console.log(`\n  ${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);
