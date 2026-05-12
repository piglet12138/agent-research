#!/usr/bin/env node
// =============================================================
// A 组 Baseline Runner
// 单轮 API 调用，无工具，纯模型对话能力
// =============================================================

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function loadEnv(filePath) {
  try {
    const text = await fs.readFile(filePath, "utf8");
    const env = {};
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq < 0) continue;
      env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
    return env;
  } catch { return {}; }
}

const dotenv = await loadEnv(path.join(root, ".env"));
const get = (key) => process.env[key] || dotenv[key] || "";

const baseUrl = get("ANTHROPIC_BASE_URL") || "https://api.anthropic.com/v1";
const apiKey = get("ANTHROPIC_API_KEY");
const model = get("MODEL") || "claude-sonnet-4-6";
const apiEndpoint = `${baseUrl.replace(/\/v1\/?$/, "")}/v1/messages`;

if (!apiKey) { console.error("Error: ANTHROPIC_API_KEY required"); process.exit(1); }

const systemPrompt = `You are a helpful assistant. Answer the user's question directly.
Think step by step. Give a final answer when done.
When you have the final answer, output it on a separate line starting with exactly "FINAL ANSWER: " followed by the answer.`;

async function run(userInput) {
  const resp = await fetch(apiEndpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2024-10-22",
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      temperature: 0.7,
      system: systemPrompt,
      messages: [{ role: "user", content: userInput }],
      // 无 tools — 纯对话
    }),
  });

  if (!resp.ok) {
    const err = await resp.text().catch(() => "");
    return { result: `API Error ${resp.status}: ${err.slice(0, 200)}`, input_tokens: 0, output_tokens: 0 };
  }

  const data = await resp.json();
  const text = data.content?.map(b => b.text || "").join("") || "";
  return {
    result: text,
    input_tokens: data.usage?.input_tokens || 0,
    output_tokens: data.usage?.output_tokens || 0,
  };
}

// CLI
const args = process.argv.slice(2);
let prompt = "", taskFile = "";
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--task" && args[i + 1]) { taskFile = args[++i]; continue; }
  if (args[i] === "--prompt" && args[i + 1]) { prompt = args[++i]; continue; }
}

if (taskFile) {
  const task = JSON.parse(await fs.readFile(taskFile, "utf8"));
  prompt = task.input;
  process.stderr.write(`[Baseline A] ${task.id}\n`);
} else if (!prompt) {
  console.error("Usage: node baseline_runner.mjs --task tasks/xxx.json | --prompt \"...\"");
  process.exit(1);
}

const start = Date.now();
const output = await run(prompt);
const duration = Math.round((Date.now() - start) / 1000);

console.log(JSON.stringify({ ...output, duration_seconds: duration, model, tool_trace: [] }));
