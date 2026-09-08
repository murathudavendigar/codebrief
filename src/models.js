"use strict";

const https = require("https");
const http = require("http");

const MODELS = {
  groq: {
    default: "llama-3.3-70b-versatile",
    available: [
      "meta-llama/llama-4-maverick-17b-128e-instruct",
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "compound-beta",
    ],
  },

  gemini: {
    default: "gemini-2.5-flash",
    available: [
      "gemini-2.5-pro",
      "gemini-2.5-flash",
      "gemini-2.0-flash",
      "gemini-2.0-flash-lite",
    ],
  },

  openai: {
    default: "gpt-4o",
    available: ["gpt-4o", "gpt-4o-mini", "o3", "o4-mini"],
  },

  anthropic: {
    default: "claude-sonnet-4-5",
    available: [
      "claude-opus-4-5",
      "claude-sonnet-4-5",
      "claude-haiku-4-5-20251001",
    ],
  },

  grok: {
    default: "grok-4-fast",
    available: ["grok-4", "grok-4-fast", "grok-3", "grok-3-mini"],
  },

  ollama: {
    default: "llama3.3",
    available: [
      "llama4",
      "llama3.3",
      "gemma3",
      "qwen3",
      "mistral",
      "codellama",
    ],
  },
};

function getDefaultModel(provider) {
  return MODELS[provider.toLowerCase()]?.default || null;
}

function getAvailableModels(provider) {
  return MODELS[provider.toLowerCase()]?.available || [];
}

function getAllProviders() {
  return Object.keys(MODELS);
}

const SKIP_MODEL_RE =
  /embedding|whisper|tts|dall-e|davinci|babbage|audio|transcribe|moderation|image|sora|realtime|tts-/i;

function isChatModelId(id) {
  return typeof id === "string" && id.length > 0 && !SKIP_MODEL_RE.test(id);
}

function parseProviderModels(provider, payload) {
  if (!payload || typeof payload !== "object") return [];
  const name = String(provider || "").toLowerCase();

  if (name === "gemini") {
    const models = Array.isArray(payload.models) ? payload.models : [];
    return models
      .map((m) => {
        const raw = m && (m.name || m.id);
        if (!raw) return null;
        return String(raw).replace(/^models\//, "");
      })
      .filter(isChatModelId);
  }

  if (name === "ollama") {
    const models = Array.isArray(payload.models) ? payload.models : [];
    return models
      .map((m) => (m && (m.name || m.model)) || null)
      .filter(isChatModelId);
  }

  const data = Array.isArray(payload.data) ? payload.data : [];
  return data.map((m) => m && m.id).filter(isChatModelId);
}

function httpGetJson({ protocol, hostname, port, path, headers, timeoutMs }) {
  const lib = protocol === "http" ? http : https;
  const ms = timeoutMs == null ? 10000 : timeoutMs;

  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        hostname,
        port,
        path,
        method: "GET",
        headers: headers || {},
      },
      (res) => {
        let raw = "";
        res.on("data", (c) => (raw += c));
        res.on("end", () => {
          if (res.statusCode >= 400) {
            reject(new Error(`API error ${res.statusCode}: ${raw.slice(0, 200)}`));
            return;
          }
          try {
            resolve(JSON.parse(raw));
          } catch {
            reject(new Error("Invalid JSON from API: " + raw.slice(0, 200)));
          }
        });
      },
    );
    req.setTimeout(ms, () => {
      req.destroy();
      reject(new Error("Request timed out"));
    });
    req.on("error", reject);
    req.end();
  });
}

function providerFetchSpec(provider, env) {
  const name = String(provider || "").toLowerCase();
  const e = env || process.env;

  if (name === "groq") {
    if (!e.GROQ_API_KEY) return { error: "GROQ_API_KEY is not set" };
    return {
      protocol: "https",
      hostname: "api.groq.com",
      path: "/openai/v1/models",
      headers: { Authorization: `Bearer ${e.GROQ_API_KEY}` },
    };
  }
  if (name === "openai") {
    if (!e.OPENAI_API_KEY) return { error: "OPENAI_API_KEY is not set" };
    return {
      protocol: "https",
      hostname: "api.openai.com",
      path: "/v1/models",
      headers: { Authorization: `Bearer ${e.OPENAI_API_KEY}` },
    };
  }
  if (name === "grok") {
    if (!e.XAI_API_KEY) return { error: "XAI_API_KEY is not set" };
    return {
      protocol: "https",
      hostname: "api.x.ai",
      path: "/v1/models",
      headers: { Authorization: `Bearer ${e.XAI_API_KEY}` },
    };
  }
  if (name === "anthropic") {
    if (!e.ANTHROPIC_API_KEY) return { error: "ANTHROPIC_API_KEY is not set" };
    return {
      protocol: "https",
      hostname: "api.anthropic.com",
      path: "/v1/models",
      headers: {
        "x-api-key": e.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
    };
  }
  if (name === "gemini") {
    if (!e.GEMINI_API_KEY) return { error: "GEMINI_API_KEY is not set" };
    return {
      protocol: "https",
      hostname: "generativelanguage.googleapis.com",
      path: `/v1beta/models?key=${encodeURIComponent(e.GEMINI_API_KEY)}`,
      headers: {},
    };
  }
  if (name === "ollama") {
    return {
      protocol: "http",
      hostname: "127.0.0.1",
      port: 11434,
      path: "/api/tags",
      headers: {},
    };
  }
  return { error: `Unknown provider "${provider}"` };
}

async function fetchLiveModels(provider, env) {
  const staticModels = getAvailableModels(provider);
  const spec = providerFetchSpec(provider, env);
  if (spec.error) {
    return { source: "static", models: staticModels, error: spec.error };
  }

  try {
    const payload = await httpGetJson(spec);
    const live = parseProviderModels(provider, payload);
    if (live.length === 0) {
      return {
        source: "static",
        models: staticModels,
        error: "Live list was empty",
      };
    }
    return { source: "live", models: live };
  } catch (err) {
    return {
      source: "static",
      models: staticModels,
      error: err.message,
    };
  }
}

module.exports = {
  MODELS,
  getDefaultModel,
  getAvailableModels,
  getAllProviders,
  parseProviderModels,
  fetchLiveModels,
};
