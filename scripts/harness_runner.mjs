#!/usr/bin/env node
// =============================================================
// B 组 Headless Runner
// 从 lite-claude-ui 提取的核心 agentic loop，去掉 Web UI 依赖
// 用法: node scripts/harness_runner.mjs --task tasks/xxx.json
//       node scripts/harness_runner.mjs --prompt "你的问题"
// =============================================================

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// ---------------------------------------------------------------------------
// Load .env
// ---------------------------------------------------------------------------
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
const model = get("MODEL") || "claude-sonnet-4-20250514";
const apiEndpoint = `${baseUrl.replace(/\/v1\/?$/, "")}/v1/messages`;

const serperApiKey = get("SERPER_API_KEY");
const tavilyApiKey = get("TAVILY_API_KEY");
const braveApiKey = get("BRAVE_SEARCH_API_KEY");
const googleCseApiKey = get("GOOGLE_CSE_API_KEY");
const googleCseCx = get("GOOGLE_CSE_CX");

if (!apiKey) {
  console.error("Error: ANTHROPIC_API_KEY is required in .env");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// System prompt (from lite-claude-ui server.mjs lines 83-146)
// ---------------------------------------------------------------------------
const agenticSystemPrompt = [
  "你是一个极其聪明、有深度的 AI 助手。默认用中文。不做身份声明。",
  "回答风格：深度优先，充分展开，结构清晰，不用空洞收尾语。",
  "",
  "## 工具使用策略（严格遵守）",
  "",
  "核心原则：**搜后深读，读完再搜**。宁可少搜几次读透内容，也不要广撒网浅尝辄止。",
  "",
  "搜索流程：",
  "1. 每轮最多调用 1-2 次 web_search（不同角度），不要一次搜 3 个以上",
  "2. 搜索结果中包含了自动抓取的页面全文 —— 认真阅读这些全文内容",
  "3. 如果全文信息不够，用 fetch_url 抓取其他感兴趣的搜索结果 URL",
  "4. 充分消化当前信息后，再决定是否需要换角度搜索",
  "5. 信息足够时立即开始回答，不要为了全面而过度搜索",
  "",
  "工具说明：",
  "- web_search：搜索互联网，返回摘要+自动抓取的全文。用精确关键词，不要整句搜索。",
  "- fetch_url：读取指定 URL 全文。用于深入阅读搜索结果或用户给的链接。",
  "- run_code：执行 JavaScript/Python 代码。用于计算、数据处理、验证。",
  "",
  "## 回答格式",
  "完成任务后，在回答的最后一行以 FINAL ANSWER: 开头给出最终答案。",
  "如果答案是一个具体的数值或事实，只在 FINAL ANSWER: 后写这个值，不加多余修饰。",
].join("\n");

// ---------------------------------------------------------------------------
// Tool definitions (benchmark 只保留 web_search, fetch_url, run_code)
// ---------------------------------------------------------------------------
const tools = [
  {
    name: "web_search",
    description: "Search the web for current information. Use specific keywords, not full sentences.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "The search query" } },
      required: ["query"],
    },
  },
  {
    name: "fetch_url",
    description: "Fetch and extract text content from a URL.",
    input_schema: {
      type: "object",
      properties: { url: { type: "string", description: "The URL to fetch" } },
      required: ["url"],
    },
  },
  {
    name: "run_code",
    description: "Execute JavaScript or Python code for calculations or data processing.",
    input_schema: {
      type: "object",
      properties: {
        language: { type: "string", enum: ["javascript", "python"] },
        code: { type: "string", description: "The code to execute" },
      },
      required: ["language", "code"],
    },
  },
];

// ---------------------------------------------------------------------------
// Search engines (extracted from server.mjs)
// ---------------------------------------------------------------------------
function stripTags(html) {
  return (html || "").replace(/<[^>]+>/g, " ").replace(/\s{2,}/g, " ").trim();
}

function extractTextFromHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<nav[\s\S]*?<\/nav>/gi, "")
    .replace(/<footer[\s\S]*?<\/footer>/gi, "")
    .replace(/<header[\s\S]*?<\/header>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

async function serperSearch(query) {
  if (!serperApiKey) return [];
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const hasChinese = /[\u4e00-\u9fff]/.test(query);
    const resp = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": serperApiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ q: query, num: 10, ...(hasChinese ? { gl: "cn", hl: "zh-cn" } : {}) }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!resp.ok) return [];
    const data = await resp.json();
    const organic = (data.organic || []).slice(0, 8).map(item => ({
      title: item.title || "", url: item.link || "",
      description: (item.snippet || "").slice(0, 800), age: item.date || "",
    }));
    const kg = data.knowledgeGraph;
    if (kg?.description) {
      organic.unshift({
        title: kg.title || query, url: kg.website || "",
        description: `${kg.description} ${kg.attributes ? Object.entries(kg.attributes).map(([k,v]) => `${k}: ${v}`).join("; ") : ""}`.slice(0, 800),
        age: "",
      });
    }
    return organic;
  } catch { return []; }
}

async function tavilySearch(query) {
  if (!tavilyApiKey) return [];
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const resp = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: tavilyApiKey, query, search_depth: "basic", max_results: 8, include_answer: true }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!resp.ok) return [];
    const data = await resp.json();
    const results = (data.results || []).map(item => ({
      title: item.title || "", url: item.url || "",
      description: (item.content || "").slice(0, 800), age: "",
    }));
    if (data.answer) results.unshift({ title: "AI 摘要", url: "", description: data.answer.slice(0, 1000), age: "" });
    return results;
  } catch { return []; }
}

async function googleCseSearch(query) {
  if (!googleCseApiKey || !googleCseCx) return [];
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const hasChinese = /[\u4e00-\u9fff]/.test(query);
    const url = new URL("https://www.googleapis.com/customsearch/v1");
    url.searchParams.set("key", googleCseApiKey);
    url.searchParams.set("cx", googleCseCx);
    url.searchParams.set("q", query);
    url.searchParams.set("num", "8");
    if (hasChinese) url.searchParams.set("lr", "lang_zh-CN|lang_zh-TW");
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!resp.ok) return [];
    const data = await resp.json();
    return (data.items || []).map(item => ({
      title: item.title || "", url: item.link || "",
      description: (item.snippet || "").replace(/\n/g, " ").slice(0, 800), age: "",
    }));
  } catch { return []; }
}

async function duckDuckGoSearch(query) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const resp = await fetch(url, {
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!resp.ok) return [];
    const html = await resp.text();
    const results = [];
    const linkRegex = /<a[^>]+class="result__a"[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs;
    const snippetRegex = /<a[^>]+class="result__snippet"[^>]*>(.*?)<\/a>/gs;
    const links = [...html.matchAll(linkRegex)];
    const snippets = [...html.matchAll(snippetRegex)];
    for (let i = 0; i < Math.min(links.length, 8); i++) {
      let actualUrl = links[i][1];
      try {
        const decoded = decodeURIComponent(actualUrl);
        const uddgMatch = decoded.match(/uddg=([^&]+)/);
        if (uddgMatch) actualUrl = decodeURIComponent(uddgMatch[1]);
      } catch {}
      if (!actualUrl.startsWith("http")) continue;
      if (actualUrl.includes("duckduckgo.com/y.js")) continue;
      results.push({
        title: stripTags(links[i][2]).trim(), url: actualUrl,
        description: snippets[i] ? stripTags(snippets[i][1]).trim().slice(0, 600) : "", age: "",
      });
    }
    return results;
  } catch { return []; }
}

async function braveSearch(query) {
  if (!braveApiKey) return [];
  try {
    const hasChinese = /[\u4e00-\u9fff]/.test(query);
    const url = new URL("https://api.search.brave.com/res/v1/web/search");
    url.searchParams.set("q", query);
    url.searchParams.set("count", "12");
    url.searchParams.set("text_decorations", "false");
    url.searchParams.set("safesearch", "moderate");
    url.searchParams.set("result_filter", "web,news");
    if (hasChinese) url.searchParams.set("search_lang", "zh");
    const resp = await fetch(url, {
      headers: {
        accept: "application/json",
        "accept-language": hasChinese ? "zh-CN,zh;q=0.9" : "en-US,en;q=0.9",
        "x-subscription-token": braveApiKey,
      },
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    const webResults = (data.web?.results || []).slice(0, 8).map(item => ({
      title: stripTags(item.title || ""), url: item.url || "",
      description: stripTags([item.description || "", ...(item.extra_snippets || [])].join(" ")).slice(0, 800),
      age: item.age || "",
    }));
    const newsResults = (data.news?.results || []).slice(0, 4).map(item => ({
      title: stripTags(item.title || ""), url: item.url || "",
      description: stripTags(item.description || "").slice(0, 800), age: item.age || "",
    }));
    const seen = new Set();
    const merged = [];
    for (const r of [...newsResults, ...webResults]) {
      if (seen.has(r.url)) continue;
      seen.add(r.url);
      merged.push(r);
    }
    return merged.slice(0, 8);
  } catch { return []; }
}

function mergeResults(existing, incoming) {
  const urls = new Set(existing.map(r => r.url).filter(Boolean));
  const merged = [...existing];
  for (const r of incoming) {
    if (!r.url || urls.has(r.url)) continue;
    urls.add(r.url);
    merged.push(r);
  }
  return merged;
}

async function multiSearch(query) {
  const q = String(query || "").trim().slice(0, 300);
  if (!q) return [];
  let results = [];
  if (serperApiKey) { results = await serperSearch(q); }
  if (results.length < 3 && tavilyApiKey) { results = mergeResults(results, await tavilySearch(q)); }
  if (results.length < 3 && googleCseApiKey) { results = mergeResults(results, await googleCseSearch(q)); }
  if (results.length < 3 && braveApiKey) { results = mergeResults(results, await braveSearch(q)); }
  if (results.length < 3) { results = mergeResults(results, await duckDuckGoSearch(q).catch(() => [])); }
  return results.slice(0, 10);
}

async function fetchPageText(url, maxLen = 6000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(url, {
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        accept: "text/html,application/xhtml+xml",
        "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
      },
      signal: controller.signal, redirect: "follow",
    });
    clearTimeout(timeout);
    if (!resp.ok) return "";
    const contentType = resp.headers.get("content-type") || "";
    if (!contentType.includes("html") && !contentType.includes("text")) return "";
    const html = await resp.text();
    return extractTextFromHtml(html).slice(0, maxLen);
  } catch { clearTimeout(timeout); return ""; }
}

// ---------------------------------------------------------------------------
// Code execution (extracted from server.mjs)
// ---------------------------------------------------------------------------
async function executeCode(language, code) {
  const workDir = path.join(tmpdir(), `bench-exec-${Date.now()}`);
  await fs.mkdir(workDir, { recursive: true });
  const ext = language === "python" ? "py" : "mjs";
  const tmpFile = path.join(workDir, `code.${ext}`);

  let finalCode = code;
  if (language === "python") {
    const preamble = `import matplotlib\nmatplotlib.use("Agg")\n`;
    finalCode = preamble + code;
  }

  await fs.writeFile(tmpFile, finalCode, "utf8");
  const cmd = language === "python" ? "python3" : process.execPath;

  return new Promise((resolve) => {
    const env = { ...process.env, MPLBACKEND: "Agg" };
    execFile(cmd, [tmpFile], { timeout: 30000, maxBuffer: 2 * 1024 * 1024, cwd: workDir, env }, async (err, stdout, stderr) => {
      fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
      if (err) {
        resolve({ output: stderr || err.message || "Execution failed", error: true });
      } else {
        resolve({ output: stdout + (stderr ? `\n[stderr]: ${stderr}` : ""), error: false });
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Tool execution dispatcher
// ---------------------------------------------------------------------------
async function executeTool(name, args) {
  switch (name) {
    case "web_search": {
      const query = String(args?.query || "").trim();
      if (!query) return { content: "No query provided." };
      const results = await multiSearch(query);
      if (!results.length) return { content: `No results for: ${query}` };
      const fetchable = results.filter(r => r.url?.startsWith("http"));
      const fetchCount = Math.min(3, fetchable.length);
      const fullTexts = await Promise.all(
        fetchable.slice(0, fetchCount).map(r => fetchPageText(r.url, 6000).catch(() => ""))
      );
      let fetchIdx = 0;
      const formatted = results.map((r, i) => {
        let entry = `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.description}`;
        if (r.url && fetchIdx < fetchCount && fetchable[fetchIdx]?.url === r.url) {
          if (fullTexts[fetchIdx]) entry += `\n--- 页面内容 ---\n${fullTexts[fetchIdx]}`;
          fetchIdx++;
        }
        return entry;
      }).join("\n\n");
      return { content: formatted.slice(0, 15000) };
    }
    case "fetch_url": {
      const url = String(args?.url || "").trim();
      if (!url) return { content: "No URL provided." };
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        const resp = await fetch(url, {
          headers: {
            "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9",
            "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
          },
          signal: controller.signal, redirect: "follow",
        });
        clearTimeout(timeout);
        if (!resp.ok) return { content: `HTTP ${resp.status}` };
        const html = await resp.text();
        const text = extractTextFromHtml(html).slice(0, 12000);
        const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim().slice(0, 100);
        return { content: `[${title || url}]\n\n${text}` };
      } catch (e) { return { content: `Fetch error: ${e.message}` }; }
    }
    case "run_code": {
      const lang = String(args?.language || "javascript");
      const code = String(args?.code || "");
      if (!code.trim()) return { content: "No code provided." };
      try {
        const result = await executeCode(lang, code);
        return { content: result.output.slice(0, 5000) };
      } catch (e) { return { content: `Error: ${e.message}` }; }
    }
    default:
      return { content: `Unknown tool: ${name}` };
  }
}

// ---------------------------------------------------------------------------
// Anthropic stream consumer (headless version, no SSE output)
// ---------------------------------------------------------------------------
async function consumeStream(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let textContent = "";
  const allBlocks = [];
  let currentBlock = null;
  let stopReason = "";
  let inputTokens = 0, outputTokens = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    let eventType = "";
    for (const line of lines) {
      if (line.startsWith("event:")) { eventType = line.slice(6).trim(); continue; }
      if (!line.startsWith("data:")) continue;
      const raw = line.slice(5).trim();
      if (!raw) continue;
      try {
        const data = JSON.parse(raw);
        switch (eventType) {
          case "content_block_start":
            currentBlock = { ...data.content_block };
            if (currentBlock.type === "tool_use") currentBlock._inputJson = "";
            break;
          case "content_block_delta":
            if (data.delta?.type === "text_delta" && data.delta.text) {
              textContent += data.delta.text;
              if (currentBlock) currentBlock.text = (currentBlock.text || "") + data.delta.text;
            }
            if (data.delta?.type === "input_json_delta" && data.delta.partial_json != null) {
              if (currentBlock) currentBlock._inputJson = (currentBlock._inputJson || "") + data.delta.partial_json;
            }
            break;
          case "content_block_stop":
            if (currentBlock) {
              if (currentBlock.type === "tool_use") {
                try { currentBlock.input = JSON.parse(currentBlock._inputJson || "{}"); } catch { currentBlock.input = {}; }
                delete currentBlock._inputJson;
              }
              allBlocks.push(currentBlock);
              currentBlock = null;
            }
            break;
          case "message_start":
            if (data.message?.usage) inputTokens += data.message.usage.input_tokens || 0;
            break;
          case "message_delta":
            if (data.delta?.stop_reason) stopReason = data.delta.stop_reason;
            if (data.usage?.output_tokens) outputTokens = data.usage.output_tokens;
            break;
        }
      } catch {}
    }
  }

  return {
    textContent,
    allBlocks: allBlocks.map(b => {
      if (b.type === "text") return { type: "text", text: b.text || "" };
      if (b.type === "tool_use") return { type: "tool_use", id: b.id, name: b.name, input: b.input };
      return b;
    }),
    toolUseBlocks: allBlocks.filter(b => b.type === "tool_use"),
    stopReason, inputTokens, outputTokens,
  };
}

// ---------------------------------------------------------------------------
// Token estimation & context compression (from server.mjs)
// ---------------------------------------------------------------------------
function estimateTokens(messages) {
  let chars = 0;
  for (const msg of messages) {
    if (typeof msg.content === "string") chars += msg.content.length;
    else if (Array.isArray(msg.content)) {
      for (const block of msg.content) {
        if (block.type === "text") chars += (block.text || "").length;
        else if (block.type === "tool_use") chars += JSON.stringify(block.input || {}).length;
        else if (block.type === "tool_result") chars += (typeof block.content === "string" ? block.content : JSON.stringify(block.content || "")).length;
      }
    }
  }
  return Math.ceil(chars / 3.5);
}

function budgetCompress(messages, maxTokens) {
  let est = estimateTokens(messages);
  if (est <= maxTokens) return messages;
  const compressed = JSON.parse(JSON.stringify(messages));
  for (let i = 0; i < compressed.length - 2; i++) {
    const msg = compressed[i];
    if (msg.role === "user" && Array.isArray(msg.content)) {
      for (const block of msg.content) {
        if (block.type === "tool_result" && typeof block.content === "string" && block.content.length > 2000) {
          block.content = block.content.slice(0, 2000) + "\n...(内容已截断)";
        }
      }
    }
    if (msg.role === "assistant" && typeof msg.content === "string" && msg.content.length > 3000) {
      msg.content = msg.content.slice(0, 3000) + "\n...(已截断)";
    }
  }
  return compressed;
}

// ---------------------------------------------------------------------------
// Core agentic loop (from server.mjs lines 848-1037)
// ---------------------------------------------------------------------------
async function runAgenticLoop(userInput) {
  const MAX_ROUNDS = 8;
  const TOKEN_BUDGET = 80000;
  let apiMessages = [{ role: "user", content: userInput }];
  let totalInputTokens = 0, totalOutputTokens = 0;
  let finalText = "";
  const toolTrace = []; // 记录工具调用轨迹

  for (let round = 0; round < MAX_ROUNDS; round++) {
    process.stderr.write(`  [Round ${round}] messages=${apiMessages.length} est_tokens=${estimateTokens(apiMessages)}\n`);

    if (round > 0) apiMessages = budgetCompress(apiMessages, TOKEN_BUDGET);

    // 逐轮收窄工具 (与原 harness 一致)
    const roundTools = round < 3
      ? tools
      : round < 5
        ? tools.filter(t => t.name !== "web_search")
        : tools.filter(t => t.name !== "web_search" && t.name !== "fetch_url");

    const isLastRound = round === MAX_ROUNDS - 1;
    const body = {
      model,
      max_tokens: 32768,
      stream: true,
      temperature: 0.7,
      system: agenticSystemPrompt,
      messages: apiMessages,
      ...(!isLastRound && roundTools.length ? { tools: roundTools } : {}),
    };

    const resp = await fetch(apiEndpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2024-10-22",
      },
      body: JSON.stringify(body),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      process.stderr.write(`  [Round ${round}] API error ${resp.status}: ${errText.slice(0, 200)}\n`);
      finalText = `API Error ${resp.status}: ${errText.slice(0, 200)}`;
      break;
    }

    const result = await consumeStream(resp.body);
    if (!result.stopReason) {
      result.stopReason = result.toolUseBlocks?.length ? "tool_use" : "end_turn";
    }
    totalInputTokens += result.inputTokens || 0;
    totalOutputTokens += result.outputTokens || 0;
    finalText = result.textContent;

    process.stderr.write(`  [Round ${round}] stop=${result.stopReason} tools=${result.toolUseBlocks?.length || 0} tokens=${result.inputTokens}/${result.outputTokens}\n`);

    if (result.stopReason === "tool_use" && result.toolUseBlocks.length) {
      const allSearches = result.toolUseBlocks.every(t => t.name === "web_search");

      if (!allSearches) {
        const trimmedBlocks = result.allBlocks.map(b => {
          if (b.type === "text" && b.text && b.text.length > 5000) return { ...b, text: b.text.slice(0, 5000) + "..." };
          return b;
        });
        apiMessages.push({ role: "assistant", content: trimmedBlocks });
      }

      const toolResultBlocks = [];
      for (const tc of result.toolUseBlocks) {
        process.stderr.write(`  [Tool] ${tc.name}(${JSON.stringify(tc.input).slice(0, 80)})\n`);
        const toolResult = await executeTool(tc.name, tc.input);
        toolTrace.push({ round, name: tc.name, input: tc.input, output_len: toolResult.content.length });

        const maxResultLen = tc.name === "web_search" ? 12000 : tc.name === "fetch_url" ? 10000 : 5000;
        toolResultBlocks.push({
          type: "tool_result",
          tool_use_id: tc.id,
          content: typeof toolResult.content === "string" ? toolResult.content.slice(0, maxResultLen) : toolResult.content,
        });
      }

      // Context management (与原 harness 一致)
      if (allSearches && toolResultBlocks.length) {
        const searchSummary = toolResultBlocks.map(b => String(b.content || "").slice(0, 4000)).filter(Boolean).join("\n\n---\n\n");
        apiMessages.push({ role: "assistant", content: `我搜索了相关信息，以下是搜索结果摘要：\n\n${searchSummary.slice(0, 12000)}` });
        apiMessages.push({ role: "user", content: "请仔细阅读以上搜索结果和全文内容。如果信息已经足够回答问题，请直接给出深入全面的回答。如果某个方面信息不足，可以用 fetch_url 深入阅读某篇文章，或换角度再搜一次。不要重复搜索已有信息。" });
      } else {
        apiMessages.push({ role: "user", content: toolResultBlocks });
      }
      continue;
    }

    break; // end_turn
  }

  return {
    result: finalText,
    input_tokens: totalInputTokens,
    output_tokens: totalOutputTokens,
    tool_trace: toolTrace,
  };
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
let prompt = "";
let taskFile = "";

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--task" && args[i + 1]) { taskFile = args[++i]; continue; }
  if (args[i] === "--prompt" && args[i + 1]) { prompt = args[++i]; continue; }
}

if (taskFile) {
  const task = JSON.parse(await fs.readFile(taskFile, "utf8"));
  prompt = task.input;
  process.stderr.write(`\n=== Harness B: ${task.id} ===\n`);
} else if (!prompt) {
  console.error("Usage: node scripts/harness_runner.mjs --task tasks/xxx.json");
  console.error("       node scripts/harness_runner.mjs --prompt \"your question\"");
  process.exit(1);
}

const startTime = Date.now();
const output = await runAgenticLoop(prompt);
const duration = Math.round((Date.now() - startTime) / 1000);

// 输出 JSON 到 stdout (与 run.sh 兼容)
const result = {
  result: output.result,
  input_tokens: output.input_tokens,
  output_tokens: output.output_tokens,
  duration_seconds: duration,
  tool_trace: output.tool_trace,
  model,
};
console.log(JSON.stringify(result));
