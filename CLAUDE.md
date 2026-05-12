# Agent Benchmark

评测自搭 agent harness 能力的 benchmark 框架。核心思路：固定模型（常量），比较不同 harness（变量）。

## 项目结构

```
tasks_selected/           # 精选 30 道测试题 (A 组筛选后)
results/                  # 运行结果
scripts/
  run.sh                  # 主运行脚本 (A/B 两组)
  baseline_runner.mjs     # A 组: 单轮 API, 无工具
  harness_runner.mjs      # B 组: 8 轮 agentic loop + 工具
  report.sh               # 生成对比报告
  seed_tasks.mjs          # 从数据集导出题目
prompts/
  baseline_a.txt          # A 组 system prompt
c_test.html               # C 组 (Claude.ai) 人工测试界面
.env                      # API keys (不提交, 参考 .env.example)
```

## 快速开始

```bash
cp .env.example .env      # 填入你的 API key
./scripts/run.sh --group a --task gaia_001
./scripts/run.sh --group b --task gaia_001
./scripts/report.sh results/baseline_xxx results/harness_xxx
```
