"use strict";

const REFERENCE_WINDOW = 128000;
const LARGE_THRESHOLD = 8000;

/**
 * Rough token estimate. English prose and code average about 4 characters
 * per token; this is intentionally simple and has no dependencies.
 */
function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(String(text).length / 4);
}

function formatTokenSummary(tokens) {
  const n = tokens.toLocaleString("en-US");
  const pct = ((tokens / REFERENCE_WINDOW) * 100).toFixed(1);
  const base = `~${n} tokens (${pct}% of a 128k context window)`;
  return tokens > LARGE_THRESHOLD
    ? `${base}. Large for an always-on file; consider trimming.`
    : base;
}

module.exports = { estimateTokens, formatTokenSummary };
