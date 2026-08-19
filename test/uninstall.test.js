import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUninstallTargets, outsideHomeSources } from '../src/uninstall.js';

function group(name, overrides = {}) {
  return {
    name,
    sourcePath: `/repo/${name}`,
    sourceInsideHome: false,
    entries: [{ installPath: `~/.claude/skills/${name}` }],
    ...overrides,
  };
}

test('为每个唯一源目录和每个安装路径各生成一条卸载目标', () => {
  const groups = [
    group('a'),
    group('b', { entries: [{ installPath: '~/.codex/skills/b' }] }),
  ];
  const targets = buildUninstallTargets(groups);
  assert.equal(targets.length, 4); // 2 个源目录 + 2 个安装路径
});

test('多个 group 共用同一源目录时，源目录条目只出现一次', () => {
  const groups = [
    group('a'),
    group('b', { sourcePath: '/repo/a', entries: [{ installPath: '~/.codex/skills/b' }] }),
  ];
  const targets = buildUninstallTargets(groups);
  const sources = targets.filter((t) => t.isSource);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].path, '/repo/a');
});

test('同一 installPath 被多个 group 引用时只出现一次', () => {
  const groups = [
    group('a', { entries: [{ installPath: '~/.claude/skills/common' }] }),
    group('b', { entries: [{ installPath: '~/.claude/skills/common' }] }),
  ];
  const targets = buildUninstallTargets(groups);
  assert.equal(targets.filter((t) => t.isSource).length, 2);
  assert.equal(targets.filter((t) => !t.isSource).length, 1);
});

test('没有源目录的悬空 group 只生成安装路径条目', () => {
  const groups = [group('a', { sourcePath: null, entries: [{ installPath: '~/.claude/skills/a' }] })];
  const targets = buildUninstallTargets(groups);
  assert.equal(targets.length, 1);
  assert.equal(targets[0].isSource, false);
});

test('outsideHomeSources 只返回主目录外的源目录，且是 isSource 条目', () => {
  const targets = [
    { path: '/repo/a', isSource: true, insideHome: false },
    { path: '/repo/b', isSource: true, insideHome: true },
    { path: '~/.claude/skills/a', isSource: false, insideHome: true },
  ];
  const outside = outsideHomeSources(targets);
  assert.equal(outside.length, 1);
  assert.equal(outside[0].path, '/repo/a');
});