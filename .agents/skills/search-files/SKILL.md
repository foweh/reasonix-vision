---
description: 找文件/找代码的多条件搜索：先判精确词还是概念词，再用关键词+时间+路径+后缀筛，输出只留命中行。用于"这个功能写在哪""最新改的那个文件""搜不到就说没有"这类问题。
---

# search-files：教模型怎么找东西，才不烧 token

## 先判类型（选错工具就是白花钱）

| 你手里有什么 | 用哪个 | 理由 |
|---|---|---|
| 精确标识符：`DAILY_TOKEN_CAP`、`120000`、报错原文 | `rg -n -m1` 或 `smart_search.py --exact` | 命中少、输出最短（实测 31 token） |
| 中文概念、不知道英文命名 | `ecoloop find "日账 上限"` | 同义词 + 文件名/符号三路打分，先给候选名单 |
| 关键词 + 时间 + 路径 + 后缀 | `smart_search.py "token" --since 3d --path src --ext ts` | 多条件一次筛完，按修改时间倒序 |
| 只知道"最近改的" | `find . -type f -newermt '-1 day'` | 先缩时间窗，再拿关键词过滤 |

## 命令模板（复制就能用）

```bash
# 1) 精确词：只回第一条命中
rg -n -m1 --no-heading "DAILY_TOKEN_CAP" src

# 2) 概念词：先候选，不读全文
ecoloop find "日账 上限 拒单"

# 3) 多条件：关键词 + 最近 3 天 + 只 ts + 最多 5 条
python3 .agents/skills/search-files/smart_search.py "token" --path src --since 3d --ext ts --top 5

# 3b) 一句话要同时含两个词（AND），用 --all
python3 .agents/skills/search-files/smart_search.py "云电脑" --all "模式" --path . --top 5

# 4) 只要最近改的文件清单
find . -type f -not -path '*/node_modules/*' -printf '%T@ %p\n' | sort -nr | head -5
```

## 输出预算（硬规矩）

- 一次最多 5 条命中；多了就加 `--since` / `--ext` / 更准的词再查。
- 只读命中行；大文件按行段读，**禁止整文件读**（读一次 1,000 行 ≈ 9,900 token，等于 12 次精确搜索）。
- 输出超过 800 token 就先截断再想，不要把整段贴进上下文。
- 说"没有/不存在"之前必须给出查询语句；没搜到就写 `NO_HIT keyword=... path=...`，不许凭印象下结论。

## 边界（知道它不擅长什么）

- 只认常见文本后缀 + Dockerfile/Makefile/.env/README 这类无后缀文件；二进制不碰。
- 每个文件只回第一条命中，不做上下文；要看上下文再用 `rg -n -C2`。
- 全仓扫 1,231 个文件约 2 秒；知道时间窗就加 `--since`，能快一个量级。
- 正则按字面处理（除非不加 `--exact`）；不想被正则误伤就加 `--exact`。

## 四个实测坑，别踩

1. `rg --sortr=modified` 在 rg 13 上实测会乱序（把 2 天前的文件排到最前）。要时间优先，用 `smart_search.py` 或 `find -printf '%T@ %p' | sort -nr`。
2. 索引会过期。`ecoloop find` 现在会在"有文件比索引新"时自动重建；如果结果里出现明显该命中却没命中的文件，先 `ecoloop index` 再重查，不要直接读一堆文件硬找。
3. `--top 20` 不省钱：实测宽词 `token --top 20` 输出 747 token，`rg -n "token" src | head -20` 只要 371 token；因为脚本每条都带路径、时间和行号注释。**硬规矩：`--top` 最多 5，宽词先加 `--since`/`--ext` 缩范围。**
4. 中文概念词别直接搜：`"云电脑" --all "模式"` 在 Reasonix 源码里 `NO_HIT`，因为源码是英文命名（cloud/mode）。先把中文翻成英文标识符再搜；`ecoloop find` 有同义词，但必须在 ecoloop 项目根跑（它要 `data/` 目录），跨仓库用不了。

## 实测账（同一台机器，401 个文件的试验场，藏了一个 token）

- 全仓 `grep -rn "ACCESS_TOKEN"`：1,042 token，41 条。
- `smart_search.py "ACCESS_TOKEN" --since 1d`：**42 token，1 条，第一条就命中**。
- 精确 `rg -n "RX-TOKEN-7F3A9C"`：31 token，1 条。
→ 结论：精确词用 rg，多条件/时间优先用 smart_search，概念词用 ecoloop find；三种都比"整页贴输出"省 95% 以上。
