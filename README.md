# @captain-space/skill-manager

用于 macOS 的全局 Agent Skill 管理 CLI。

## 使用

```bash
npm install -g @captain-space/skill-manager
skill-manager
```

工具会扫描当前用户主目录下一层隐藏目录中直接存在的 `skills` 目录，例如
`~/.codex/skills`、`~/.claude/skills` 和 `~/.agents/skills`。只有直接包含
`SKILL.md` 的 Skill 目录会被识别。

卸载时会展示全部软链、源目录和删除范围，并将确认后的项目移动到 macOS 废纸篓。
主目录外的源目录需要额外确认；扫描异常和部分删除失败会单独报告。

## 发布

安装依赖时可以使用 npm 镜像源；发布包必须使用官方 npm registry。发布前请确认 npm 登录状态，
然后执行：

```bash
npm publish --access public
```

项目主页：https://github.com/Capyhw/skill-manager
