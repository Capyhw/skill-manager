// 卸载目标规划：把选中的 group 展开成“要去废纸篓的具体路径”列表。
// 纯函数，便于用 node:test 单测；实际移动在 app.js 的 ConfirmScreen 中执行。

export function buildUninstallTargets(groups) {
  const targets = [];
  const seen = new Set();
  for (const group of groups) {
    if (group.sourcePath && !seen.has(group.sourcePath)) {
      seen.add(group.sourcePath);
      targets.push({ path: group.sourcePath, isSource: true, insideHome: group.sourceInsideHome });
    }
    for (const entry of group.entries) {
      if (!seen.has(entry.installPath)) {
        seen.add(entry.installPath);
        targets.push({ path: entry.installPath, isSource: false, insideHome: true });
      }
    }
  }
  return targets;
}

export function outsideHomeSources(targets) {
  return targets.filter((target) => target.isSource && !target.insideHome);
}