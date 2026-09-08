# Config, assistant outputs, and live models Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `.codebrief.json`, extra assistant output files via `--for`/config, and live `--models` listing with a static fallback.

**Architecture:** New `src/config.js` loads and merges settings. `src/generator.js` gains a short assistant-markdown helper and preset path table. `src/models.js` parses provider model payloads and optionally GETs live lists. `src/index.js` writes `CONTEXT.md` (and optional AI) first, then all other outputs.

**Tech Stack:** Node.js 16+, CommonJS, native `fs` / `path` / `https` / `http` only. No new npm dependencies.

## Global Constraints

- Zero npm dependencies (`package.json` `dependencies` stays empty).
- CLI argument parsing stays `hasFlag()` / `getFlagValue()` in `src/index.js`.
- Secrets stay in `~/.codebrief`, `.env`, `.env.local` — never `.codebrief.json`.
- Default outputs remain `CONTEXT.md` + `.cursor/rules/project.mdc`.
- `--ai` defaults stay pinned in `src/models.js`; live listing does not change the default model.
- ANSI colors stay on the existing `c` object — no chalk.

## File map

- Create: `src/config.js` — `loadProjectConfig`, `resolveRunOptions`, `resolveOutputs`, `PRESET_IDS`, `DEFAULT_OUTPUTS`
- Create: `test/test.js` — node assert tests, no network
- Modify: `src/generator.js` — `OUTPUT_PRESETS`, `generateAssistantMarkdown`, `generateOutputContent`, preserved notes on cursor/vscode
- Modify: `src/models.js` — `parseProviderModels`, `fetchLiveModels`
- Modify: `src/index.js` — config merge, `--for`, write-after-AI pipeline, help
- Modify: `README.md` — config, `--for`, live models

---

### Task 1: Config loader and output resolver

**Files:**
- Create: `src/config.js`
- Test: `test/test.js`

**Interfaces:**
- Consumes: `fs`, `path`
- Produces:
  - `DEFAULT_OUTPUTS = ["context", "cursor"]`
  - `PRESET_IDS = ["context","cursor","vscode","claude","agents","gemini","windsurf","cline"]`
  - `loadProjectConfig(cwd) → { path, value }`
  - `resolveOutputs({ config, forValue, noCursor, vscode }) → { ids, custom, warnings }`
  - `resolveRunOptions({ config, flags }) → { depth, ai, provider, model, outputDir }`

- [x] Implement `src/config.js` and tests for missing/valid/invalid JSON and output merge
- [x] `npm test` passes this slice

---

### Task 2: Assistant templates and generate-by-id

**Files:**
- Modify: `src/generator.js`

**Interfaces:**
- Consumes: `analysis`, `fileTree`, `preserved` (`parseExistingContext` shape)
- Produces:
  - `OUTPUT_PRESETS` map of id → `{ relativePath, title, tool }`
  - `generateAssistantMarkdown(analysis, preserved, { heading }) → string`
  - `generateOutputContent(id, { analysis, fileTree, preserved }) → string`
  - `generateCursorRule(analysis, preserved)` and `generateVSCodeInstructions(analysis, preserved)` include notes when present

---

### Task 3: Live model parsers and fetch

**Files:**
- Modify: `src/models.js`

**Interfaces:**
- Produces:
  - `parseProviderModels(provider, payload) → string[]`
  - `fetchLiveModels(provider, env) → Promise<{ source: "live"|"static", models: string[], error?: string }>`

Static `MODELS` and `getDefaultModel` stay the `--ai` source of truth.

---

### Task 4: CLI pipeline, help, README

**Files:**
- Modify: `src/index.js`
- Modify: `README.md`

Write `CONTEXT.md` → optional `--ai` → parse notes → write remaining outputs (mkdir recursive). `--models` tries live then falls back.

---

### Task 5: Full test run and docs check

- [x] `npm test`
- [x] `node src/index.js --help` shows `--for`
- [x] Default run still creates only CONTEXT.md + cursor rules
