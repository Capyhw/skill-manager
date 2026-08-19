// Ink 交互界面。保持零构建：用 React.createElement 代替 JSX（项目无 bundler）。
// 全屏列表由 ListScreen 负责，滚动切片复用 viewport.js 的纯函数；问题明细与卸载确认是独立子屏。
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import { buildRows, clampViewportTop, groupLineCount } from './viewport.js';
import { homeDirectory, scanSkills } from './model.js';
import { buildUninstallTargets, outsideHomeSources } from './uninstall.js';
import { moveToTrash } from './trash.js';
import { appendQuery, filterGroupsByName } from './search.js';

const h = React.createElement;
const HEADER_LINES = 3; // 标题 + 帮助行 + 空行

function ListScreen(props) {
  const {
    groups,
    issueCount,
    cursor,
    selected,
    visible,
    top,
    cursorRow,
    cursorLen,
    height,
    searchMode,
    query,
    onQueryAppend,
    onQueryClear,
    onQueryBackspace,
    onQueryEnter,
    onMoveCursor,
    onToggle,
    onShowIssues,
    onRescan,
    onConfirm,
    onQuit,
  } = props;

  // ref 同步镜像 searchMode/query：Ink 会把同一输入块内的多个字节同步分发，
  // React 批处理后状态才提交，若读旧闭包，紧跟在 / 后面的字符会因模式未切换而丢失。
  const searchModeRef = useRef(searchMode);
  const queryRef = useRef(query);
  useEffect(() => {
    searchModeRef.current = searchMode;
  }, [searchMode]);
  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  useInput((input, key) => {
    // Ink 对粘贴文本会一次回调整个字符串；特殊键仍以 key 标志单独分发。
    if (key.escape) {
      if (searchModeRef.current) {
        const hadQuery = queryRef.current.length > 0;
        onQueryClear();
        queryRef.current = '';
        searchModeRef.current = hadQuery; // 有字→清空留在搜索；无字→退出
      } else {
        onQuit();
      }
      return;
    }
    if (key.backspace || key.delete) {
      if (searchModeRef.current) {
        onQueryBackspace();
        queryRef.current = queryRef.current.slice(0, -1);
      }
      return;
    }
    if (key.return) {
      onConfirm();
      return;
    }
    if (key.upArrow) {
      onMoveCursor(-1);
      return;
    }
    if (key.downArrow) {
      onMoveCursor(1);
      return;
    }

    for (const character of input) {
      if (searchModeRef.current) {
        if (character === ' ') {
          onToggle();
        } else {
          onQueryAppend(character);
          queryRef.current += character;
        }
        continue;
      }
      if (character === '/') {
        searchModeRef.current = true;
        onQueryEnter();
      } else if (character === ' ') {
        onToggle();
      } else if (character === 'i' || character === 'I') {
        onShowIssues();
      } else if (character === 'r' || character === 'R') {
        onRescan();
      } else if (character === 'q') {
        onQuit();
      }
    }
  });

  const rowElements = [];
  if (!groups.length) {
    rowElements.push(h(Text, { key: 'empty' }, query ? '无匹配结果。' : '未找到包含 SKILL.md 的 Skill。'));
  } else {
    visible.forEach((line, offset) => {
      const rowIndex = top + offset;
      const active = rowIndex >= cursorRow && rowIndex < cursorRow + cursorLen;
      const props = {
        key: rowIndex,
        wrap: 'truncate', // 单行截断，保证每项恰好占 1 行，视口预算不会因折行失准
        color: active ? 'cyan' : undefined,
      };
      rowElements.push(h(Text, props, line));
    });
  }

  return h(
    Box,
    { flexDirection: 'column', height },
    h(Text, { bold: true }, 'Skill Manager'),
    h(Text, { wrap: 'truncate' }, '上下键移动  空格选择  Enter 卸载  / 搜索  i 问题明细  r 重新扫描  q 退出'),
    h(Text, null, ' '),
    h(Box, { flexDirection: 'column' }, ...rowElements),
    h(Box, { flexGrow: 1 }),
    issueCount > 0 ? h(Text, null, `\n扫描问题 ${issueCount} 项（按 i 查看详情）。`) : null,
    searchMode
      ? h(Text, { wrap: 'truncate' }, `> ${query || '搜索名称…'}▌`)
      : h(Text, { wrap: 'truncate', dim: true }, '按 / 搜索'),
  );
}

function IssuesScreen(props) {
  const { issues, onBack } = props;
  useInput((_input, key) => {
    if (key.return) onBack();
  });
  const lines = issues.length
    ? issues.map((issue, index) => h(Text, { key: index, wrap: 'truncate' }, `- ${issue}`))
    : [h(Text, { key: 'none' }, '没有发现问题。')];
  return h(
    Box,
    { flexDirection: 'column' },
    h(Text, { bold: true }, '问题明细'),
    h(Text, null, ' '),
    ...lines,
    h(Text, null, ' '),
    h(Text, null, '按 Enter 返回列表。'),
  );
}

function ConfirmScreen(props) {
  const { groups, onCancel, onDone } = props;
  const targets = useMemo(() => buildUninstallTargets(groups), [groups]);
  const outside = useMemo(() => outsideHomeSources(targets), [targets]);
  const [phase, setPhase] = useState('ask'); // ask | askOutside | running | result
  const [summary, setSummary] = useState(null);

  function run(list) {
    setPhase('running');
    (async () => {
      const failures = [];
      const moved = [];
      let skipped = 0;
      for (const target of [...list].reverse()) {
        if (target.skip) {
          skipped += 1;
          continue;
        }
        try {
          const destination = await moveToTrash(target.path);
          moved.push({ path: target.path, destination });
        } catch (error) {
          failures.push({ path: target.path, message: error.message });
        }
      }
      setSummary({ moved, failures, skipped });
      setPhase('result');
    })();
  }

  useInput((input, key) => {
    if (phase === 'ask') {
      if (input.toLowerCase() === 'y') {
        if (outside.length) setPhase('askOutside');
        else run(targets);
      } else if (input === 'n' || input === 'N' || key.return) {
        onCancel();
      }
      return;
    }
    if (phase === 'askOutside') {
      if (input.toLowerCase() === 'y') {
        run(targets);
      } else if (input === 'n' || input === 'N' || key.return) {
        run(targets.map((t) => (outside.includes(t) ? { ...t, skip: true } : t)));
      }
      return;
    }
    if (phase === 'result') {
      if (key.return || key.escape || input === 'q') onDone();
    }
  });

  // 与旧版渲染一致：每个 group 打印名称、安装路径，源目录仅对唯一路径打印一次。
  const targetLines = [];
  const shownSources = new Set();
  groups.forEach((group, gi) => {
    targetLines.push(h(Text, { key: `g-${gi}`, wrap: 'truncate' }, `- ${group.name}`));
    for (const entry of group.entries) {
      targetLines.push(h(Text, { key: `e-${gi}-${entry.installPath}`, wrap: 'truncate' }, `  软链/目录: ${entry.installPath}`));
    }
    if (group.sourcePath && !shownSources.has(group.sourcePath)) {
      shownSources.add(group.sourcePath);
      targetLines.push(h(Text, { key: `s-${gi}-${group.sourcePath}`, wrap: 'truncate' }, `  源目录: ${group.sourcePath}`));
    }
  });

  let body;
  if (phase === 'ask') {
    body = [
      h(Text, { key: 't', bold: true }, '卸载确认'),
      h(Text, { key: 's' }, ' '),
      h(Text, { key: 'c' }, '将移入废纸篓：'),
      ...targetLines,
      h(Text, { key: 'p', color: 'yellow' }, '\n确认移入废纸篓？(y/N)'),
    ];
  } else if (phase === 'askOutside') {
    body = [
      h(Text, { key: 't', bold: true }, '卸载确认'),
      h(Text, { key: 's' }, ' '),
      h(Text, { key: 'c' }, '以下源目录位于用户主目录外：'),
      ...outside.map((target, i) => h(Text, { key: `o-${i}`, wrap: 'truncate' }, `- ${target.path}`)),
      h(Text, { key: 'p', color: 'yellow' }, '\n确认额外移动这些源目录？(y/N)'),
    ];
  } else if (phase === 'running') {
    body = [h(Text, { key: 'r' }, '正在移入废纸篓…')];
  } else {
    const lines = [h(Text, { key: 'm' }, `\n已移入废纸篓 ${summary.moved.length} 项。`)];
    if (summary.skipped > 0) lines.push(h(Text, { key: 'k' }, `保留 ${summary.skipped} 项（未确认主目录外源目录）。`));
    if (summary.failures.length) {
      lines.push(h(Text, { key: 'f0' }, `失败 ${summary.failures.length} 项：`));
      for (const failure of summary.failures) {
        lines.push(h(Text, { key: `f-${failure.path}`, wrap: 'truncate' }, `- ${failure.path}: ${failure.message}`));
      }
    }
    lines.push(h(Text, { key: 'back' }, '\n按 Enter 返回列表。'));
    body = lines;
  }

  return h(Box, { flexDirection: 'column' }, ...body);
}

export default function App({ initialGroups, initialErrors }) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  // Ink 在内容高度达到终端行数时会切换到整屏输出，后续缩短内容可能留下旧帧。
  // 预留最后一行让增量渲染器始终接管清屏，同时搜索栏仍贴近终端底部。
  const height = Math.max(1, (stdout?.rows ?? 24) - 1);
  const [screen, setScreen] = useState('list'); // list | issues | confirm
  const [groups, setGroups] = useState(initialGroups);
  const [errors, setErrors] = useState(initialErrors);
  const [cursor, setCursor] = useState(0);
  const [selected, setSelected] = useState(new Set());
  const [viewportTop, setViewportTop] = useState(0);
  const [confirmGroups, setConfirmGroups] = useState([]);
  const [query, setQuery] = useState('');
  const [searchMode, setSearchMode] = useState(false);

  async function rescan() {
    const next = await scanSkills(homeDirectory());
    setGroups(next.groups);
    setErrors(next.errors);
    setCursor(0);
    setSelected(new Set());
  }

  const filteredGroups = useMemo(() => filterGroupsByName(groups, query), [groups, query]);
  const totalIssues = errors.length + groups.reduce((sum, group) => sum + group.issues.length, 0);
  const footerLines = totalIssues ? 2 : 0;
  const searchBarLines = 1; // 底部搜索栏常驻一行
  const available = Math.max(1, height - HEADER_LINES - footerLines - searchBarLines);
  const { rows, rowStart } = useMemo(
    () => buildRows(filteredGroups, selected, cursor),
    [filteredGroups, selected, cursor],
  );
  const cursorRow = filteredGroups.length ? (rowStart[Math.min(cursor, filteredGroups.length - 1)] ?? 0) : 0;
  const cursorLen = filteredGroups.length ? groupLineCount(filteredGroups[Math.min(cursor, filteredGroups.length - 1)]) : 0;
  const top = clampViewportTop(viewportTop, cursorRow, rows.length, available);
  useEffect(() => {
    if (top !== viewportTop) setViewportTop(top);
  }, [top, viewportTop]);
  // 查询收缩时把光标收敛回过滤后列表范围内。
  useEffect(() => {
    const max = Math.max(0, filteredGroups.length - 1);
    if (cursor > max) setCursor(max);
  }, [cursor, filteredGroups.length]);

  let content;
  if (screen === 'issues') {
    const issues = [
      ...errors.map((error) => `${error.path}: ${error.message}`),
      ...groups.flatMap((group) => group.issues),
    ];
    content = h(IssuesScreen, { issues, onBack: () => setScreen('list') });
  } else if (screen === 'confirm') {
    content = h(ConfirmScreen, {
      groups: confirmGroups,
      onCancel: () => setScreen('list'),
      onDone: async () => {
        await rescan();
        setScreen('list');
      },
    });
  } else {
    content = h(ListScreen, {
      groups: filteredGroups,
      issueCount: totalIssues,
      cursor,
      selected,
      visible: rows.slice(top, top + available),
      top,
      cursorRow,
      cursorLen,
      height,
      searchMode,
      query,
      onQueryAppend: (ch) => setQuery((prev) => appendQuery(prev, ch)),
      onQueryBackspace: () => setQuery((prev) => prev.slice(0, -1)),
      onQueryClear: () =>
        setQuery((prev) => {
          const next = appendQuery(prev, null);
          if (next === null) setSearchMode(false);
          return next ?? '';
        }),
      onQueryEnter: () => setSearchMode(true),
      onMoveCursor: (delta) => setCursor((prev) => Math.max(0, Math.min(filteredGroups.length - 1, prev + delta))),
      onToggle: () =>
        setSelected((prev) => {
          const next = new Set(prev);
          if (next.has(cursor)) next.delete(cursor);
          else next.add(cursor);
          return next;
        }),
      onShowIssues: () => setScreen('issues'),
      onRescan: () => rescan(),
      onConfirm: () => {
        const chosen = filteredGroups.filter((_group, index) => selected.has(index));
        if (!chosen.length) return;
        setConfirmGroups(chosen);
        setScreen('confirm');
      },
      onQuit: () => exit(),
    });
  }

  return h(Box, { flexDirection: 'column' }, content);
}
