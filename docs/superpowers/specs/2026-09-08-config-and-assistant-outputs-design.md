# Phase 1: Config, assistant outputs, and live models

Date: 2026-09-08  
Status: approved

## Problem

codebrief only writes `CONTEXT.md`, Cursor rules, and optional Copilot instructions. New coding assistants (Claude Code, Gemini CLI, Windsurf, Cline, and the cross-tool `AGENTS.md` convention) need their own files. Model catalogs in `src/models.js` go stale as providers ship new models. Users have no project-level way to persist flags.

## Goals

- Persist project defaults in `.codebrief.json` (settings only; secrets stay in env files).
- Ship built-in output presets for current assistants; let config add a custom file that reuses a preset template.
- Keep today's default behavior: `CONTEXT.md` + `.cursor/rules/project.mdc` unless the user opts into more.
- List models live from the provider API on `--models`, falling back to `src/models.js`.
- Zero npm dependencies. CLI flags always override config.

## Non-goals (later phases)

- Watch mode, git hooks, CI.
- Deeper stack/API/git analysis.
- Incremental `--ai`, custom prompts, token-budget flags.
- Auto-switching `--ai` to the newest model (defaults stay pinned in `src/models.js`).

## Config file

Path: `.codebrief.json` in `process.cwd()` only (no parent walk). Standard JSON, no comments.

```json
{
  "depth": 4,
  "ai": { "enabled": false, "provider": "groq", "model": null },
  "outputs": ["context", "cursor", "claude", "agents"],
  "customOutputs": [{ "path": ".rulerules", "from": "agents" }]
}
```

Rules:

- Missing file → empty config, current defaults.
- Invalid JSON → exit 1 with `Invalid .codebrief.json: …`.
- `"ai": true` or `"ai": { "enabled": true }` turns AI enhancement on without `--ai`.
- `"ai": { "provider", "model" }` without `enabled` only supplies defaults when `--ai` is passed.
- `outputs` is an array of preset ids. If omitted or empty, use `["context", "cursor"]`.
- `context` is always generated even if omitted from the array.
- Unknown preset ids in `outputs` or `--for` are warned and skipped.
- `customOutputs[].from` must be a preset id other than `context`. Invalid or missing `from` falls back to `agents`. Entries without `path` are skipped with a warning.

CLI wins over config for `depth`, `provider`, `model`, `--ai`, `--output`, `--no-cursor`, `--vscode`, `--for`.

## Built-in presets

| id | Relative path | Default |
|---|---|---|
| `context` | `CONTEXT.md` | always |
| `cursor` | `.cursor/rules/project.mdc` | on |
| `vscode` | `.github/copilot-instructions.md` | off (`--vscode` or config) |
| `claude` | `CLAUDE.md` | off |
| `agents` | `AGENTS.md` | off |
| `gemini` | `GEMINI.md` | off |
| `windsurf` | `.windsurf/rules/project.md` | off |
| `cline` | `.clinerules` | off |

`--for claude,agents` adds those ids to the resolved set. `--for all` adds every preset. `--no-cursor` removes `cursor` after merge. `--vscode` adds `vscode`.

## File contents

`CONTEXT.md` remains the full source of truth (existing generator + optional `--ai`).

All other presets are short: stack, package manager, auth/db when known, conventions, extra rules, Architecture Notes and Never Do when present in `CONTEXT.md`, and a pointer to `CONTEXT.md`. Do not copy the file tree into assistant files.

Cursor keeps YAML frontmatter (`alwaysApply: true`). Copilot keeps its current heading style. Claude / Agents / Gemini / Windsurf / Cline share one assistant-markdown helper with a tool-specific title.

## Pipeline

One scan, one analyze, many writes:

1. Load config, merge flags.
2. Scan and analyze.
3. Write `CONTEXT.md` (honor `--update` preservation).
4. If AI mode: enhance `CONTEXT.md` in place (existing behavior, including key-missing fallback).
5. Parse Architecture Notes / Never Do from the written `CONTEXT.md`.
6. Write every other resolved output (and custom outputs) using analysis + those notes.

Assistant files are therefore written after `--ai`, so they pick up enhanced notes. Cursor and Copilot files follow the same order (a behavior fix vs writing them before AI).

## Live models

`codebrief --models [--provider <name>]` stays the early-exit command.

- No `--provider`: print available provider names (unchanged).
- With `--provider`: try a GET to that provider's models API when a key is available (Ollama needs no key). Timeout 10s.
- Success: print live ids. Tag `(default)` when the static default from `src/models.js` appears in the live list.
- Failure, missing key, timeout, or unknown shape: warn one line and print the static `src/models.js` list.

`--ai` still uses `getDefaultModel()` unless `--model` or config sets a model. Live listing never changes the default by itself. Unrecognized `--model` still warns and proceeds.

Provider endpoints (native `https` / `http`):

- groq: `GET api.groq.com/openai/v1/models` Bearer `GROQ_API_KEY`
- openai: `GET api.openai.com/v1/models` Bearer `OPENAI_API_KEY`
- grok: `GET api.x.ai/v1/models` Bearer `XAI_API_KEY`
- anthropic: `GET api.anthropic.com/v1/models` `x-api-key` + `anthropic-version: 2023-06-01`
- gemini: `GET generativelanguage.googleapis.com/v1beta/models?key=GEMINI_API_KEY`
- ollama: `GET 127.0.0.1:11434/api/tags` (http)

Parse helpers must be unit-testable without a network. OpenAI-style lists skip embedding / whisper / tts / image / audio / moderation ids. Gemini strips a `models/` prefix.

## CLI additions

```
--for <ids>    Comma-separated preset ids, or "all"
```

Existing flags keep working. Help text and README document `.codebrief.json`, `--for`, presets, and live `--models`.

## Errors

- Invalid JSON config: fatal.
- Unknown output id: warning, continue.
- Model fetch failure: warning, static fallback, exit 0.
- Write failures: existing `main().catch` exit 1.
- Nested output paths: `fs.mkdirSync(..., { recursive: true })`.

## Testing

`npm test` (`node test/test.js`), no extra deps, no network:

- Config missing / valid / invalid JSON.
- Output merge: defaults, config, `--for`, `--for all`, `--no-cursor`, `--vscode`, unknown ids, customOutputs.
- Assistant markdown contains stack and a CONTEXT.md pointer; cursor still has frontmatter.
- Model payload parsers for OpenAI-style, Gemini, Ollama.

## Files

| File | Role |
|---|---|
| `src/config.js` | Load JSON; resolve outputs and run options |
| `src/generator.js` | Assistant templates; shared short-doc helper |
| `src/models.js` | Live fetch + payload parsers; keep static defaults |
| `src/index.js` | `--for`, config merge, write-after-AI pipeline |
| `test/test.js` | Tests |
| `README.md` | User docs |
