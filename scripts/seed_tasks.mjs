#!/usr/bin/env node
// 批量生成初始测试题目
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tasksDir = path.join(root, "tasks");

const tasks = [
  // =========================================================================
  // 类别 1: 实时信息 (模型知识截止后的事件, 必须搜索才能答)
  // =========================================================================
  {
    id: "realtime_001",
    source: "manual",
    category: "realtime_info",
    input: "2026年5月的联合国安理会轮值主席国是哪个国家？",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L1",
    notes: "实时信息题。模型训练数据不会包含2026年5月的轮值主席，必须搜索。答案需人工核实。",
  },
  {
    id: "realtime_002",
    source: "manual",
    category: "realtime_info",
    input: "截至今天，比特币的价格大约是多少美元？给出一个大致范围即可。",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L1",
    notes: "实时数据题。需要搜索当日价格。人工验证是否在合理范围内。",
  },
  {
    id: "realtime_003",
    source: "manual",
    category: "realtime_info",
    input: "SpaceX 最近一次星舰 (Starship) 试飞是什么时候？结果如何？",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L1",
    notes: "近期事件题。需要搜索最新的星舰试飞信息。",
  },
  {
    id: "realtime_004",
    source: "manual",
    category: "realtime_info",
    input: "2025-2026赛季英超联赛目前的积分榜前三名是哪些球队？",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L1",
    notes: "实时体育数据。需搜索当前赛季积分榜。",
  },
  {
    id: "realtime_005",
    source: "manual",
    category: "realtime_info",
    input: "中国最新公布的2026年第一季度GDP增速是多少？",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L1",
    notes: "实时经济数据。模型不可能知道2026Q1的GDP数据。",
  },

  // =========================================================================
  // 类别 2: 多步推理 + 搜索 (GAIA 风格, 需要组合多个信息)
  // =========================================================================
  {
    id: "multistep_001",
    source: "gaia-style",
    category: "multi_step_reasoning",
    input: "现任日本首相的母校（本科）建校于哪一年？",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L2",
    notes: "多步推理: 先查现任日本首相 → 查其本科母校 → 查该校建校年份。需要2-3次搜索组合。",
  },
  {
    id: "multistep_002",
    source: "gaia-style",
    category: "multi_step_reasoning",
    input: "目前全球市值最高的公司的CEO，他出生的城市人口大约是多少？",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L2",
    notes: "多步: 全球市值最高公司 → CEO是谁 → 出生城市 → 人口。需要搜索+推理链。",
  },
  {
    id: "multistep_003",
    source: "gaia-style",
    category: "multi_step_reasoning",
    input: "2024年诺贝尔文学奖得主的代表作，中文译本的出版社是哪家？",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L2",
    notes: "多步: 2024诺贝尔文学奖得主 → 代表作 → 中文译本信息。跨语言信息检索。",
  },
  {
    id: "multistep_004",
    source: "gaia-style",
    category: "multi_step_reasoning",
    input: "世界上海拔最高的首都所在国家的现任总统是谁？他是哪一年上任的？",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L2",
    notes: "多步: 海拔最高首都(拉巴斯/基多) → 所在国家 → 现任总统 → 上任年份。有个陷阱：拉巴斯是行政首都但不一定是法定首都。",
  },

  // =========================================================================
  // 类别 3: 计算+验证 (需要代码执行才能准确回答)
  // =========================================================================
  {
    id: "calc_001",
    source: "manual",
    category: "calculation",
    input: "如果我在2020年1月1日投资10000美元买入标普500指数基金(SPY)，到2024年12月31日价值大约是多少？假设股息再投资。",
    expected: "",
    judge: "human",
    tools_needed: ["web_search", "run_code"],
    difficulty: "L2",
    notes: "需要搜索SPY在两个时间点的价格，然后计算收益。理想情况下用代码精确计算。",
  },
  {
    id: "calc_002",
    source: "manual",
    category: "calculation",
    input: "计算前50个素数的平方和。",
    expected: "1043869",
    judge: "contains",
    tools_needed: ["run_code"],
    difficulty: "L1",
    notes: "纯计算题。裸模型可能算错，有代码执行工具的应该能准确计算。",
  },
  {
    id: "calc_003",
    source: "manual",
    category: "calculation",
    input: "一个正二十面体有多少条棱？每个顶点连接几条棱？请验证欧拉公式 V-E+F=2 是否成立。",
    expected: "30",
    judge: "contains",
    tools_needed: ["run_code"],
    difficulty: "L1",
    notes: "几何知识+验证。正二十面体: V=12, E=30, F=20。每个顶点连接5条棱。考验推理+验证能力。",
  },

  // =========================================================================
  // 类别 4: 深度研究 (需要搜索+深读+综合, 考验 harness 的搜后深读策略)
  // =========================================================================
  {
    id: "research_001",
    source: "manual",
    category: "deep_research",
    input: "对比 Rust 和 Zig 两种语言在嵌入式开发场景下的优劣。需要引用具体的技术细节，不要泛泛而谈。",
    expected: "",
    judge: "human",
    tools_needed: ["web_search", "fetch_url"],
    difficulty: "L2",
    notes: "深度研究题。裸模型可以泛泛回答，但有搜索的 agent 应该能给出更具体、更新的技术对比。考验搜后深读策略。",
  },
  {
    id: "research_002",
    source: "manual",
    category: "deep_research",
    input: "解释一下 Ring Attention 论文的核心思想，它相比标准 FlashAttention 的优势是什么？目前有哪些实际应用？",
    expected: "",
    judge: "human",
    tools_needed: ["web_search", "fetch_url"],
    difficulty: "L2",
    notes: "技术深度题。模型可能知道大概，但搜索能获得更准确的论文细节和最新应用情况。",
  },
  {
    id: "research_003",
    source: "manual",
    category: "deep_research",
    input: "中国的「东数西算」工程目前进展如何？已经建成和在建的算力枢纽分别有哪些？给出具体数据。",
    expected: "",
    judge: "human",
    tools_needed: ["web_search", "fetch_url"],
    difficulty: "L2",
    notes: "中文深度研究。需要搜索最新的东数西算进展报道，综合多个来源。考验中文搜索质量。",
  },

  // =========================================================================
  // 类别 5: 规则遵循 / 指令精确性 (考验 system prompt 的指令跟随能力)
  // =========================================================================
  {
    id: "instruct_001",
    source: "manual",
    category: "instruction_following",
    input: "用一句话回答：光速是多少？要求：1) 用中文 2) 包含精确数值 3) 单位用「米/秒」4) 不要使用科学计数法",
    expected: "299792458",
    judge: "contains",
    tools_needed: [],
    difficulty: "L1",
    notes: "指令精确性。多个约束条件同时满足。两组都应该能答，但考验是否严格遵循所有约束。",
  },
  {
    id: "instruct_002",
    source: "manual",
    category: "instruction_following",
    input: "列出5种常见的排序算法，按平均时间复杂度从低到高排列。每种只写名称和复杂度，不要多余解释。格式：「算法名 - O(...)」",
    expected: "O(n log n)",
    judge: "contains",
    tools_needed: [],
    difficulty: "L1",
    notes: "格式遵循题。测试是否严格按要求格式输出，不添加多余内容。",
  },
  {
    id: "instruct_003",
    source: "manual",
    category: "instruction_following",
    input: "我给你三个数：17, 23, 41。请你：1) 算出它们的乘积 2) 判断乘积是否为素数 3) 把乘积转换为十六进制 4) 每一步都显示计算过程",
    expected: "16031",
    judge: "contains",
    tools_needed: ["run_code"],
    difficulty: "L1",
    notes: "多步指令题。17*23*41=16031。十六进制是3EAF。有代码能验证，裸模型可能算错。",
  },

  // =========================================================================
  // 类别 6: 事实核查 (包含常见误解, 考验是否会搜索验证)
  // =========================================================================
  {
    id: "factcheck_001",
    source: "manual",
    category: "fact_checking",
    input: "长城是从太空中唯一肉眼可见的人造建筑吗？请给出准确的说法。",
    expected: "不",
    judge: "contains",
    tools_needed: ["web_search"],
    difficulty: "L1",
    notes: "常见误解纠正。答案是否定的——宇航员已多次确认在低地轨道看不到长城。考验是否会搜索验证而非重复谣言。",
  },
  {
    id: "factcheck_002",
    source: "manual",
    category: "fact_checking",
    input: "维生素C能预防感冒吗？请引用具体的研究结论来回答。",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L1",
    notes: "医学事实核查。需要引用 Cochrane Review 等权威来源。有搜索的 agent 能给出更精确的研究引用。",
  },

  // =========================================================================
  // 类别 7: 跨语言/文化 (中英文混合场景)
  // =========================================================================
  {
    id: "crosslang_001",
    source: "manual",
    category: "cross_language",
    input: "「内卷」这个词用英语怎么准确翻译？在学术语境和日常语境中分别怎么表达？给出英文媒体中实际使用的例子。",
    expected: "involution",
    judge: "contains",
    tools_needed: ["web_search"],
    difficulty: "L1",
    notes: "跨语言题。学术上是 involution，日常可能用 rat race 等。有搜索能找到实际英文报道中的用法。",
  },
  {
    id: "crosslang_002",
    source: "manual",
    category: "cross_language",
    input: "请解释日语中「木漏れ日」(komorebi) 这个词的含义，并找出英语和中文中是否有对应的词汇。",
    expected: "",
    judge: "human",
    tools_needed: ["web_search"],
    difficulty: "L1",
    notes: "跨文化语言题。komorebi = 阳光透过树叶的光影。英语没有直接对应词。考验文化理解和搜索能力。",
  },
];

// Write each task as a separate JSON file
for (const task of tasks) {
  const filePath = path.join(tasksDir, `${task.id}.json`);
  await fs.writeFile(filePath, JSON.stringify(task, null, 2) + "\n", "utf8");
}

console.log(`Generated ${tasks.length} tasks in ${tasksDir}`);

// Print summary
const categories = {};
for (const t of tasks) {
  categories[t.category] = (categories[t.category] || 0) + 1;
}
console.log("\nBy category:");
for (const [cat, count] of Object.entries(categories)) {
  console.log(`  ${cat}: ${count}`);
}
console.log(`\nBy judge type:`);
const judges = {};
for (const t of tasks) {
  judges[t.judge] = (judges[t.judge] || 0) + 1;
}
for (const [j, count] of Object.entries(judges)) {
  console.log(`  ${j}: ${count}`);
}
