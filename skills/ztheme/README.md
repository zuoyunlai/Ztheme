# Ztheme Agent Skill

给支持 Agent Skills 的工具（Claude Code、Cursor 等）用的技能包，让 agent 知道「怎么用 Ztheme 的主题」。

## 内容

- `SKILL.md`：技能正文（何时用、数据在哪、标准流程、硬性约束、常见坑）

## 安装

技能要求一个仓库路径。二选一：

```bash
# 若本仓已发布到 GitHub（例如 zuoyunlai/Ztheme）
npx skills@latest add <owner>/Ztheme

# 或本地试用：把 skills/ztheme 拷到你的 skills 目录
```

> **未验证**：`npx skills add` 需要真实 GitHub 仓库与网络，本地只能验到文件结构；
> 首次真机安装需人工确认。

## 为什么不做独立仓库

技能内容依赖站点地址与端点结构，跟着主仓走更不容易漂；
等确定要对外分发（且需要一个稳定的 `<owner>/ztheme-skill` 入口）再拆。
