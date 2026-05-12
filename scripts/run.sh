#!/usr/bin/env bash
# =============================================================
# Agent Benchmark Runner
# 用法: ./scripts/run.sh [--group a|b] [--task <task_id>] [--all]
#
# A 组 (baseline): 单轮 API 调用, 无工具, 纯模型对话
# B 组 (harness):  lite-claude-ui 的 agentic loop (多轮 + 工具)
#
# 依赖: jq, node, .env 中的 API key
# =============================================================

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TASKS_DIR="$PROJECT_DIR/tasks_selected"
RESULTS_DIR="$PROJECT_DIR/results"
PROMPTS_DIR="$PROJECT_DIR/prompts"
SCRIPTS_DIR="$PROJECT_DIR/scripts"

GROUP="a"
TASK_ID=""
RUN_ALL=false
MAX_TURNS=20

# ---------- 解析参数 ----------
while [[ $# -gt 0 ]]; do
  case $1 in
    --group) GROUP="$2"; shift 2 ;;
    --task)  TASK_ID="$2"; shift 2 ;;
    --all)   RUN_ALL=true; shift ;;
    --max-turns) MAX_TURNS="$2"; shift 2 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

# ---------- 确定组别 ----------
if [[ "$GROUP" == "a" ]]; then
  GROUP_LABEL="baseline"
elif [[ "$GROUP" == "b" ]]; then
  GROUP_LABEL="harness"
else
  echo "Error: --group must be 'a' or 'b'"
  exit 1
fi

# ---------- 收集 task 文件 ----------
if [[ "$RUN_ALL" == true ]]; then
  TASK_FILES=("$TASKS_DIR"/*.json)
elif [[ -n "$TASK_ID" ]]; then
  TASK_FILES=($(find "$TASKS_DIR" -name "*${TASK_ID}*.json" 2>/dev/null))
  if [[ ${#TASK_FILES[@]} -eq 0 ]]; then
    echo "Error: no task file matching '$TASK_ID' found in $TASKS_DIR"
    exit 1
  fi
else
  echo "Error: specify --task <id> or --all"
  exit 1
fi

# ---------- 运行时间戳 ----------
RUN_ID=$(date +%Y%m%d_%H%M%S)
RUN_DIR="$RESULTS_DIR/${GROUP_LABEL}_${RUN_ID}"
mkdir -p "$RUN_DIR"

echo "=== Agent Benchmark Runner ==="
echo "Group:    $GROUP_LABEL ($GROUP)"
echo "Tasks:    ${#TASK_FILES[@]}"
echo "Run ID:   $RUN_ID"
echo "Results:  $RUN_DIR"
echo ""

# ---------- 逐题运行 ----------
for TASK_FILE in "${TASK_FILES[@]}"; do
  TASK_ID_FULL=$(jq -r '.id' "$TASK_FILE")
  INPUT=$(jq -r '.input' "$TASK_FILE")
  EXPECTED=$(jq -r '.expected' "$TASK_FILE")
  JUDGE=$(jq -r '.judge' "$TASK_FILE")

  echo "--- Running: $TASK_ID_FULL ---"

  OUTPUT_FILE="$RUN_DIR/${TASK_ID_FULL}.json"
  START_TIME=$(date +%s)

  if [[ "$GROUP" == "a" ]]; then
    # ===== A 组: 单轮 API 调用, 无工具 =====
    RESULT=$(node "$SCRIPTS_DIR/baseline_runner.mjs" --task "$TASK_FILE" 2>"$RUN_DIR/${TASK_ID_FULL}.log") \
      || RESULT='{"result":"ERROR: baseline runner failed"}'

    AGENT_ANSWER=$(echo "$RESULT" | jq -r '.result // "NO_RESULT"')
    INPUT_TOKENS=$(echo "$RESULT" | jq -r '.input_tokens // 0')
    OUTPUT_TOKENS=$(echo "$RESULT" | jq -r '.output_tokens // 0')
    COST=$(echo "scale=4; $INPUT_TOKENS * 0.000003 + $OUTPUT_TOKENS * 0.000015" | bc 2>/dev/null || echo "0")
    RAW="$RESULT"

  elif [[ "$GROUP" == "b" ]]; then
    # ===== B 组: harness_runner.mjs (走 API, 有费用) =====
    RESULT=$(node "$SCRIPTS_DIR/harness_runner.mjs" --task "$TASK_FILE" 2>"$RUN_DIR/${TASK_ID_FULL}.log") \
      || RESULT='{"result":"ERROR: harness runner failed"}'

    AGENT_ANSWER=$(echo "$RESULT" | jq -r '.result // "NO_RESULT"')
    # 从 token 数估算费用 (sonnet: $3/M input, $15/M output)
    INPUT_TOKENS=$(echo "$RESULT" | jq -r '.input_tokens // 0')
    OUTPUT_TOKENS=$(echo "$RESULT" | jq -r '.output_tokens // 0')
    COST=$(echo "scale=4; $INPUT_TOKENS * 0.000003 + $OUTPUT_TOKENS * 0.000015" | bc 2>/dev/null || echo "0")
    RAW="$RESULT"
  fi

  END_TIME=$(date +%s)
  DURATION=$((END_TIME - START_TIME))

  # ---------- 简单判定 ----------
  PASS=false
  case "$JUDGE" in
    exact_match)
      [[ "$AGENT_ANSWER" == "$EXPECTED" ]] && PASS=true
      ;;
    contains)
      echo "$AGENT_ANSWER" | grep -qi "$EXPECTED" && PASS=true
      ;;
    *)
      PASS="needs_review"
      ;;
  esac

  # ---------- 保存结果 ----------
  jq -n \
    --arg task_id "$TASK_ID_FULL" \
    --arg group "$GROUP_LABEL" \
    --arg input "$INPUT" \
    --arg expected "$EXPECTED" \
    --arg agent_answer "$AGENT_ANSWER" \
    --arg judge "$JUDGE" \
    --argjson pass "$(if [[ "$PASS" == true ]]; then echo true; elif [[ "$PASS" == false ]]; then echo false; else echo "\"$PASS\""; fi)" \
    --argjson duration "$DURATION" \
    --arg cost "$COST" \
    --arg raw_response "$RAW" \
    '{
      task_id: $task_id,
      group: $group,
      input: $input,
      expected: $expected,
      agent_answer: $agent_answer,
      judge: $judge,
      pass: $pass,
      duration_seconds: $duration,
      cost_usd: $cost,
      raw_response: $raw_response
    }' > "$OUTPUT_FILE"

  # ---------- 打印摘要 ----------
  if [[ "$PASS" == true ]]; then
    STATUS="✓ PASS"
  elif [[ "$PASS" == false ]]; then
    STATUS="✗ FAIL"
  else
    STATUS="? REVIEW"
  fi

  echo "  $STATUS | ${DURATION}s | \$${COST} | $TASK_ID_FULL"
  echo ""
done

echo "=== Run complete. Results saved to $RUN_DIR ==="
