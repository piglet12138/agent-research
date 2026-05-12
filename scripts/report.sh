#!/usr/bin/env bash
# =============================================================
# 生成评测报告: 对比 A 组 vs B 组
# 用法: ./scripts/report.sh <results_dir_a> <results_dir_b>
#   例: ./scripts/report.sh results/baseline_20260511_1400 results/harness_20260511_1500
# =============================================================

set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "用法: $0 <results_dir> [results_dir_b]"
  echo ""
  echo "单组报告:  $0 results/baseline_20260511_1400"
  echo "对比报告:  $0 results/baseline_20260511_1400 results/harness_20260511_1500"
  exit 1
fi

summarize() {
  local DIR="$1"
  local LABEL="$2"
  local TOTAL=0
  local PASSED=0
  local FAILED=0
  local REVIEW=0
  local TOTAL_TIME=0
  local TOTAL_COST=0

  for f in "$DIR"/*.json; do
    [[ -f "$f" ]] || continue
    TOTAL=$((TOTAL + 1))

    PASS=$(jq -r '.pass' "$f")
    DURATION=$(jq -r '.duration_seconds // 0' "$f")
    COST=$(jq -r '.cost_usd // 0' "$f")

    TOTAL_TIME=$((TOTAL_TIME + DURATION))
    TOTAL_COST=$(echo "$TOTAL_COST + $COST" | bc 2>/dev/null || echo "$TOTAL_COST")

    if [[ "$PASS" == "true" ]]; then
      PASSED=$((PASSED + 1))
    elif [[ "$PASS" == "false" ]]; then
      FAILED=$((FAILED + 1))
    else
      REVIEW=$((REVIEW + 1))
    fi
  done

  local RATE=0
  if [[ $TOTAL -gt 0 ]]; then
    RATE=$(echo "scale=1; $PASSED * 100 / $TOTAL" | bc)
  fi

  echo ""
  echo "=== $LABEL ==="
  echo "  通过: $PASSED / $TOTAL ($RATE%)"
  echo "  失败: $FAILED"
  echo "  待审: $REVIEW"
  echo "  总耗时: ${TOTAL_TIME}s"
  echo "  总费用: \$${TOTAL_COST}"
  echo ""

  # 列出每题结果
  echo "  详细结果:"
  for f in "$DIR"/*.json; do
    [[ -f "$f" ]] || continue
    TASK_ID=$(jq -r '.task_id' "$f")
    PASS=$(jq -r '.pass' "$f")
    DURATION=$(jq -r '.duration_seconds // 0' "$f")

    if [[ "$PASS" == "true" ]]; then
      echo "    ✓ $TASK_ID (${DURATION}s)"
    elif [[ "$PASS" == "false" ]]; then
      echo "    ✗ $TASK_ID (${DURATION}s)"
    else
      echo "    ? $TASK_ID (${DURATION}s)"
    fi
  done
}

summarize "$1" "$(basename "$1")"

if [[ $# -ge 2 ]]; then
  summarize "$2" "$(basename "$2")"

  echo ""
  echo "=== 差异分析 ==="
  # 找出 A fail 但 B pass 的题 (harness 的价值所在)
  echo "  B组通过但A组失败的题 (harness 增量价值):"
  for f_b in "$2"/*.json; do
    [[ -f "$f_b" ]] || continue
    TASK_ID=$(jq -r '.task_id' "$f_b")
    PASS_B=$(jq -r '.pass' "$f_b")

    f_a="$1/${TASK_ID}.json"
    if [[ -f "$f_a" ]]; then
      PASS_A=$(jq -r '.pass' "$f_a")
      if [[ "$PASS_A" == "false" && "$PASS_B" == "true" ]]; then
        echo "    + $TASK_ID"
      fi
    fi
  done

  echo ""
  echo "  A组通过但B组失败的题 (harness 回退):"
  for f_a in "$1"/*.json; do
    [[ -f "$f_a" ]] || continue
    TASK_ID=$(jq -r '.task_id' "$f_a")
    PASS_A=$(jq -r '.pass' "$f_a")

    f_b="$2/${TASK_ID}.json"
    if [[ -f "$f_b" ]]; then
      PASS_B=$(jq -r '.pass' "$f_b")
      if [[ "$PASS_A" == "true" && "$PASS_B" == "false" ]]; then
        echo "    - $TASK_ID"
      fi
    fi
  done
fi
