"use strict";

const { execFileSync } = require("child_process");

function git(rootDir, args) {
  return execFileSync("git", args, {
    cwd: rootDir,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 5000,
  }).trim();
}

/**
 * Read basic repository state. Returns null when rootDir is not a git
 * repository (or git is not installed), so callers can simply skip it.
 */
function getGitInfo(rootDir) {
  try {
    if (git(rootDir, ["rev-parse", "--is-inside-work-tree"]) !== "true") {
      return null;
    }
  } catch {
    return null;
  }

  const info = {
    branch: null,
    lastCommit: null,
    dirty: false,
    changedFiles: 0,
  };

  try {
    info.branch =
      git(rootDir, ["branch", "--show-current"]) ||
      `detached@${git(rootDir, ["rev-parse", "--short", "HEAD"])}`;
  } catch {
    /* no commits yet */
  }

  try {
    const [hash, author, date, subject] = git(rootDir, [
      "log",
      "-1",
      "--format=%h%x1f%an%x1f%as%x1f%s",
    ]).split("\x1f");
    if (hash) info.lastCommit = { hash, author, date, subject };
  } catch {
    /* repository without commits */
  }

  try {
    const status = git(rootDir, ["status", "--porcelain"]);
    info.changedFiles = status ? status.split("\n").length : 0;
    info.dirty = info.changedFiles > 0;
  } catch {
    /* ignore */
  }

  return info;
}

function formatGitSection(info) {
  if (!info) return "";
  const lines = [];
  if (info.branch) lines.push(`- Branch: \`${info.branch}\``);
  if (info.lastCommit) {
    const c = info.lastCommit;
    lines.push(`- Last commit: \`${c.hash}\` ${c.subject} (${c.author}, ${c.date})`);
  }
  lines.push(
    info.dirty
      ? `- Working tree: dirty (${info.changedFiles} changed file${info.changedFiles === 1 ? "" : "s"})`
      : "- Working tree: clean",
  );
  return `\n## 🌿 Git Snapshot\n${lines.join("\n")}\n`;
}

module.exports = { getGitInfo, formatGitSection };
