# Visualization Baseline Audit — Batch 8.2 (Phase 15)

Baseline measured dynamically against all **922** curriculum exercises on branch `feat/sozo-visualization-engine-v2` (from `1cc8d06`).

| Track | Total | Applicable | Fully Supported | Partially Supported | Unsupported | Runtime Error | N/A |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `sql:practice` | 272 | 272 | 21 (7.7%) | 0 | 251 | 0 | 0 |
| `sql:learn` | 100 | 97 | 86 (88.7%) | 0 | 11 | 0 | 3 |
| `python:learn` | 150 | 131 | 18 (13.7%) | 113 | 0 | 0 | 19 |
| `python:practice` | 300 | 300 | 0 (0.0%) | 300 | 0 | 0 | 0 |
| `pandas:practice` | 100 | 100 | 0 (0.0%) | 0 | 100 | 0 | 0 |
| **SQL Alternatives** | **36** | **36** | **1 (2.8%)** | **0** | **35** | **0** | **0** |

Mandatory regression reproduced: **`pat-1-2` — Top 2 Most Expensive Products per Category (`DENSE_RANK()`)** returned `UNSUPPORTED` under the 6-template planner.
