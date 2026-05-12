#!/usr/bin/env bash
# =============================================================
# 快速记录 organic case (从日常使用中收集失败/有趣的 case)
# 用法: ./scripts/collect_failure.sh
# 交互式填写，生成 task json 到 tasks/ 目录
# =============================================================

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TASKS_DIR="$PROJECT_DIR/tasks"

echo "=== 收集 Organic Case ==="
echo ""

# 自增 ID
EXISTING=$(ls "$TASKS_DIR"/custom_*.json 2>/dev/null | wc -l)
NEXT_ID=$(printf "custom_%03d" $((EXISTING + 1)))

read -p "简述用户请求 (input): " INPUT
read -p "期望的正确行为/答案 (expected): " EXPECTED
read -p "实际发生了什么 (actual, 仅记录不写入task): " ACTUAL
read -p "根因分析 - harness 哪里没做好 (root_cause, 仅记录): " ROOT_CAUSE
read -p "能力类别 (如 tool_orchestration / planning / error_recovery / context_management): " CATEGORY
read -p "判定方式 (exact_match / contains / human) [contains]: " JUDGE
JUDGE=${JUDGE:-contains}
read -p "难度 (L1 / L2 / L3) [L1]: " DIFFICULTY
DIFFICULTY=${DIFFICULTY:-L1}

# 写入 task 文件
jq -n \
  --arg id "$NEXT_ID" \
  --arg category "$CATEGORY" \
  --arg input "$INPUT" \
  --arg expected "$EXPECTED" \
  --arg judge "$JUDGE" \
  --arg difficulty "$DIFFICULTY" \
  --arg actual "$ACTUAL" \
  --arg root_cause "$ROOT_CAUSE" \
  '{
    id: $id,
    source: "organic",
    category: $category,
    input: $input,
    context: {},
    expected: $expected,
    judge: $judge,
    tools_needed: [],
    difficulty: $difficulty,
    notes: ("actual: " + $actual + " | root_cause: " + $root_cause)
  }' > "$TASKS_DIR/${NEXT_ID}.json"

echo ""
echo "已保存: $TASKS_DIR/${NEXT_ID}.json"
