import test from 'node:test';
import assert from 'node:assert/strict';
import { groupLineCount, buildRows, clampViewportTop } from '../src/viewport.js';

function group(name, overrides = {}) {
  return {
    name,
    description: '',
    entries: [{ agent: 'codex' }],
    sourcePath: `/tmp/${name}`,
    issues: [],
    ...overrides,
  };
}

test('groupLineCount 按是否有说明返回 3 或 4 行', () => {
  assert.equal(groupLineCount(group('a')), 3);
  assert.equal(groupLineCount(group('a', { description: 'desc' })), 4);
});

test('buildRows 拍平所有 group 并记录每个 group 的首行', () => {
  const groups = [group('a'), group('b', { description: 'desc' })];
  const { rows, rowStart } = buildRows(groups, new Set(), 0);
  assert.equal(rows.length, 7); // 3 + 4
  assert.deepEqual(rowStart, [0, 3]);
  assert.match(rows[0], /❯/); // cursor 所在行带指针
  assert.doesNotMatch(rows[3], /❯/); // 非光标行指针为空格
});

test('列表长度小于视口时视口固定在顶部', () => {
  assert.equal(clampViewportTop(5, 3, 10, 12), 0);
  assert.equal(clampViewportTop(0, 0, 4, 10), 0);
});

test('光标移到窗口下方时窗口跟随下移，光标保持可见', () => {
  assert.equal(clampViewportTop(0, 12, 100, 10), 3);
});

test('光标移回窗口上方时窗口上移', () => {
  assert.equal(clampViewportTop(8, 4, 100, 10), 4);
});

test('视口永远不会越过列表底部', () => {
  assert.equal(clampViewportTop(0, 95, 100, 10), 86);
  assert.equal(clampViewportTop(95, 95, 100, 10), 90);
});

test('长列表逐项移动时，光标行始终落在可见窗口内', () => {
  const groups = Array.from({ length: 50 }, (_, i) => group(`skill-${i}`));
  const { rows, rowStart } = buildRows(groups, new Set(), 0);
  let viewportTop = 0;
  for (let cursor = 0; cursor < groups.length; cursor += 1) {
    viewportTop = clampViewportTop(viewportTop, rowStart[cursor], rows.length, 10);
    assert.ok(rowStart[cursor] >= viewportTop, `cursor=${cursor} 落在窗口上方`);
    assert.ok(rowStart[cursor] < viewportTop + 10, `cursor=${cursor} 落在窗口下方`);
  }
});