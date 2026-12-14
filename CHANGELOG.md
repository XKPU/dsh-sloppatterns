# CHANGELOG

## [v1.2.2](https://github.com/XKPU/dsh-sloppatterns/compare/v1.2.1...v1.2.2) - 2026-12-14

### Changed

- dsh 宿主兼容范围改为仅设最低 0.2.0（`>=0.2.0`），移除 0.2.3 上限；`peerDependencies` 的 `@deepseek-ai/dsh-tools` 同步调整。

## [v1.2.1](https://github.com/XKPU/dsh-sloppatterns/compare/v1.2.0...v1.2.1) - 2026-12-09

### Changed

- 内置数据同步至 Slop Patterns v1.12.0（575 条模式），并入上游 PR
  [#55](https://github.com/pavithralamahewa/slop-patterns/pull/55)、[#56](https://github.com/pavithralamahewa/slop-patterns/pull/56)、[#58](https://github.com/pavithralamahewa/slop-patterns/pull/58)：
  新增 13 条人工判断类模式（4 条 surface：A287–A290；9 条 behavioral：B284–B292），代码规则仍为 104 条。
- 因上述新增条目，`slop_review_patterns` 的复核范围由 461 条增至 474 条，README 与工具说明同步更新。
- 精简工具描述。

更多版本历史请查看 [CHANGELOG 分片](https://github.com/XKPU/dsh-sloppatterns/blob/main/docs/CHANGELOG)