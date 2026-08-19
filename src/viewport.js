// 视口与行渲染的纯函数集合，独立成模块以便用 node:test 单测。

const symbols = { checked: '◉', unchecked: '○', pointer: '❯' };

function shorten(value, max = 64) {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}

// 每个 group 渲染成若干行：无说明 3 行，有说明 4 行。
export function groupLineCount(group) {
  return group.description ? 4 : 3;
}

// 渲染单个 group 的多行文本。
export function groupLines(group, index, selected, cursor) {
  const mark = selected.has(index) ? symbols.checked : symbols.unchecked;
  const pointer = cursor === index ? symbols.pointer : ' ';
  const agents = [...new Set(group.entries.map((entry) => entry.agent))].join(', ');
  const source = group.sourcePath || '源目录不存在（悬空软链）';
  const issues = group.issues.length ? `  [问题 ${group.issues.length}]` : '';
  const lines = [
    `${pointer} ${mark} ${String(index + 1).padStart(3)}  ${group.name}${issues}`,
    `      Agent: ${agents || '-'} | 引用: ${group.entries.length}`,
    `      源目录: ${shorten(source)}`,
  ];
  if (group.description) lines.push(`      说明: ${shorten(group.description, 96)}`);
  return lines;
}

// 把全部 group 拍平成行数组，并记录每个 group 的首行行号。
export function buildRows(groups, selected, cursor) {
  const rows = [];
  const rowStart = new Array(groups.length);
  groups.forEach((group, index) => {
    rowStart[index] = rows.length;
    rows.push(...groupLines(group, index, selected, cursor));
  });
  return { rows, rowStart };
}

// 计算列表视口起点：保证光标所在行始终在可见窗口内，且窗口贴住列表底部不越界。
// previous: 上次视口起点；cursorRow: 光标 group 的首行行号；rowCount: 总行数；viewRows: 可见行数。
export function clampViewportTop(previous, cursorRow, rowCount, viewRows) {
  if (rowCount <= viewRows) return 0;
  const maxTop = rowCount - viewRows;
  let top = Number.isFinite(previous) ? previous : 0;
  top = Math.min(top, maxTop);
  if (cursorRow < top) top = cursorRow;
  if (cursorRow >= top + viewRows) top = cursorRow - viewRows + 1;
  return Math.max(0, Math.min(top, maxTop));
}