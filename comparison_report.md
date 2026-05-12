# A/B/C 三组对比报告

| # | 题目 | 难度 | A组 | B组 | C组 | C组搜索 | C组耗时 |
|---|------|------|-----|-----|-----|---------|--------|
| 1 | gaia_016 | L1 | FAIL | **PASS** | **PASS** | 1 | 3s |
| 2 | gaia_052 | L1 | FAIL | **PASS** | **PASS** | 1 | 20s |
| 3 | gaia_059 | L1 | FAIL | **PASS** | **PASS** | 1 | 8s |
| 4 | gaia_096 | L1 | FAIL | **PASS** | **PASS** | 1 | 20s |
| 5 | gaia_136 | L1 | FAIL | **PASS** | **PASS** | 4 | 25s |
| 6 | gaia_150 | L1 | FAIL | **PASS** | **PASS** | 1 | 10s |
| 7 | gaia_153 | L1 | FAIL | **PASS** | FAIL | - | 22s |
| 8 | gaia_158 | L1 | FAIL | **PASS** | **PASS** | 3 | 20s |
| 9 | gaia_043 | L1 | FAIL | FAIL | **PASS** | 4 | 30s |
| 10 | gaia_099 | L1 | FAIL | FAIL | **PASS** | - | 9s |
| 11 | gaia_110 | L1 | FAIL | FAIL | **PASS** | 3 | 34s |
| 12 | gaia_128 | L1 | FAIL | FAIL | FAIL | 1 | 35s |
| 13 | gaia_134 | L1 | FAIL | FAIL | **PASS** | 3 | 20s |
| 14 | gaia_154 | L1 | FAIL | FAIL | **PASS** | 1 | 11s |
| 15 | gaia_156 | L1 | FAIL | FAIL | **PASS** | 13 | 84s |
| 16 | gaia_001 | L2 | FAIL | **PASS** | **PASS** | 2 | 13s |
| 17 | gaia_002 | L2 | FAIL | **PASS** | FAIL | 1 | 28s |
| 18 | gaia_008 | L2 | FAIL | FAIL | FAIL | 2 | 15s |
| 19 | gaia_014 | L2 | FAIL | FAIL | FAIL | 17 | 153s |
| 20 | gaia_029 | L2 | FAIL | FAIL | **PASS** | 7 | 55s |
| 21 | frames_050 | L2 | FAIL | **PASS** | **PASS** | 3 | 21s |
| 22 | frames_140 | L2 | FAIL | FAIL | **PASS** | 3 | 10s |
| 23 | frames_143 | L2 | FAIL | FAIL | **PASS** | 3 | 21s |
| 24 | frames_241 | L2 | FAIL | FAIL | **PASS** | 11 | 80s |
| 25 | frames_543 | L2 | FAIL | FAIL | FAIL | - | 13s |
| 26 | frames_562 | L2 | FAIL | FAIL | **PASS** | 2 | 12s |
| 27 | frames_647 | L2 | FAIL | FAIL | **PASS** | - | 3s |
| 28 | frames_763 | L2 | FAIL | FAIL | **PASS** | 3 | 15s |
| 29 | frames_808 | L2 | FAIL | FAIL | **PASS** | 2 | 22s |
| 30 | frames_810 | L2 | FAIL | FAIL | **PASS** | 4 | 24s |

## 汇总

| 组别 | 通过数 | 通过率 |
|------|--------|--------|
| A组 (裸模型) | 0/30 | 0% |
| B组 (你的harness) | 11/30 | 37% |
| C组 (Claude.ai) | 24/30 | 80% |

## 差异分析

### C通过但B失败 (harness改进方向)

- **gaia_043**: (无备注)
- **gaia_099**: (无备注)
- **gaia_110**: (无备注)
- **gaia_134**: (无备注)
- **gaia_154**: (无备注)
- **gaia_156**: (无备注)
- **gaia_029**: 在GAIA数据集上找到了答案
- **frames_140**: (无备注)
- **frames_143**: (无备注)
- **frames_241**: (无备注)
- **frames_562**: (无备注)
- **frames_647**: (无备注)
- **frames_763**: (无备注)
- **frames_808**: (无备注)
- **frames_810**: (无备注)

### B通过但C失败 (harness优势)

- **gaia_153**: (无备注)
- **gaia_002**: (无备注)
