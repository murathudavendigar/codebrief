"use strict";

const fs = require("fs");
const path = require("path");

const DEFAULT_OUTPUTS = ["context", "cursor"];

const PRESET_IDS = [
  "context",
  "cursor",
  "vscode",
  "claude",
  "agents",
  "gemini",
  "windsurf",
  "cline",
];

const PRESET_SET = new Set(PRESET_IDS);

function loadProjectConfig(cwd) {
  const configPath = path.join(cwd, ".codebrief.json");
  if (!fs.existsSync(configPath)) {
    return { path: null, value: {} };
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  } catch (err) {
    throw new Error(`Invalid .codebrief.json: ${err.message}`);
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid .codebrief.json: root must be an object");
  }

  return { path: configPath, value: parsed };
}

function parseForValue(value) {
  if (!value || typeof value !== "string") return { ids: [], all: false };
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return { ids: [], all: false };
  if (trimmed === "all") return { ids: [], all: true };
  return {
    ids: trimmed
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    all: false,
  };
}

function isAiEnabled(config) {
  if (config.ai === true) return true;
  if (config.ai && typeof config.ai === "object" && config.ai.enabled === true)
    return true;
  return false;
}

function resolveRunOptions({ config, flags }) {
  const cfg = config || {};
  const aiObj = cfg.ai && typeof cfg.ai === "object" ? cfg.ai : {};

  const depthRaw = flags.depth != null ? flags.depth : cfg.depth;
  const depth = parseInt(depthRaw != null ? depthRaw : 4, 10);

  return {
    depth: Number.isFinite(depth) && depth > 0 ? depth : 4,
    ai: Boolean(flags.ai) || isAiEnabled(cfg),
    provider:
      flags.provider || aiObj.provider || cfg.provider || "groq",
    model:
      flags.model != null
        ? flags.model
        : aiObj.model != null
          ? aiObj.model
          : cfg.model != null
            ? cfg.model
            : null,
    outputDir: flags.output || cfg.output || process.cwd(),
  };
}

function resolveOutputs({ config, forValue, noCursor, vscode }) {
  const cfg = config || {};
  const warnings = [];
  const known = PRESET_SET;

  let ids = [];
  if (Array.isArray(cfg.outputs) && cfg.outputs.length > 0) {
    for (const raw of cfg.outputs) {
      const id = String(raw).toLowerCase();
      if (!known.has(id)) {
        warnings.push(`Unknown output "${raw}" in .codebrief.json — skipped`);
        continue;
      }
      if (!ids.includes(id)) ids.push(id);
    }
  } else {
    ids = DEFAULT_OUTPUTS.slice();
  }

  if (!ids.includes("context")) ids.unshift("context");

  const extra = parseForValue(forValue);
  if (extra.all) {
    for (const id of PRESET_IDS) {
      if (!ids.includes(id)) ids.push(id);
    }
  } else {
    for (const id of extra.ids) {
      if (!known.has(id)) {
        warnings.push(`Unknown output "${id}" in --for — skipped`);
        continue;
      }
      if (!ids.includes(id)) ids.push(id);
    }
  }

  if (vscode && !ids.includes("vscode")) ids.push("vscode");
  if (noCursor) ids = ids.filter((id) => id !== "cursor");

  const custom = [];
  if (Array.isArray(cfg.customOutputs)) {
    for (const item of cfg.customOutputs) {
      if (!item || typeof item !== "object" || !item.path) {
        warnings.push("customOutputs entry missing path — skipped");
        continue;
      }
      let from = String(item.from || "agents").toLowerCase();
      if (!known.has(from) || from === "context") {
        warnings.push(
          `customOutputs "${item.path}" has invalid from "${item.from}" — using agents`,
        );
        from = "agents";
      }
      custom.push({ path: String(item.path), from });
    }
  }

  return { ids, custom, warnings };
}

module.exports = {
  DEFAULT_OUTPUTS,
  PRESET_IDS,
  loadProjectConfig,
  parseForValue,
  resolveRunOptions,
  resolveOutputs,
};
