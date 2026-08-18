#!/usr/bin/env node
import readline from 'node:readline';
import path from 'node:path';
import os from 'node:os';
import { scanSkills } from './model.js';
import { moveToTrash } from './trash.js';

const symbols = { checked: '◉', unchecked: '○', pointer: '❯' };
let isPrompting = false;

function clearScreen() {
  process.stdout.write('\x1b[2J\x1b[H');
}

function shorten(value, max = 64) {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}

function formatGroup(group, index, selected, cursor) {
  const mark = selected.has(index) ? symbols.checked : symbols.unchecked;
  const pointer = cursor === index ? symbols.pointer : ' ';
  const agents = [...new Set(group.entries.map((entry) => entry.agent))].join(', ');
  const source = group.sourcePath || '源目录不存在（悬空软链）';
  const issues = group.issues.length ? `  [问题 ${group.issues.length}]` : '';
  const description = group.description ? `\n      说明: ${shorten(group.description, 96)}` : '';
  return `${pointer} ${mark} ${String(index + 1).padStart(3)}  ${group.name}${issues}\n      Agent: ${agents || '-'} | 引用: ${group.entries.length}\n      源目录: ${shorten(source)}${description}`;
}

function render(state) {
  clearScreen();
  process.stdout.write('Skill Manager\n');
  process.stdout.write('上下键移动  空格选择  Enter 卸载选中项  i 问题明细  r 重新扫描  q 退出\n\n');
  if (!state.groups.length) {
    process.stdout.write('未找到包含 SKILL.md 的 Skill。\n');
  } else {
    state.groups.forEach((group, index) => process.stdout.write(`${formatGroup(group, index, state.selected, state.cursor)}\n`));
  }
  if (state.errors.length) {
    process.stdout.write(`\n扫描问题 ${state.errors.length} 项（按 i 查看详情）。\n`);
  }
}

function question(rl, prompt) {
  isPrompting = true;
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => {
      if (process.stdin.isTTY) process.stdin.setRawMode(true);
      isPrompting = false;
      resolve(answer);
    });
  });
}

async function showIssues(state, rl) {
  clearScreen();
  process.stdout.write('问题明细\n\n');
  const issues = [
    ...state.errors.map((error) => `${error.path}: ${error.message}`),
    ...state.groups.flatMap((group) => group.issues),
  ];
  if (!issues.length) {
    process.stdout.write('没有发现问题。\n');
  } else {
    issues.forEach((issue) => process.stdout.write(`- ${issue}\n`));
  }
  await question(rl, '\n按 Enter 返回列表。');
}

async function confirmUninstall(groups, selectedIndexes, rl) {
  const selected = selectedIndexes.map((index) => groups[index]).filter(Boolean);
  if (!selected.length) return false;
  process.stdout.write('\n将移入废纸篓：\n');
  const targets = [];
  const seen = new Set();
  for (const group of selected) {
    process.stdout.write(`\n- ${group.name}\n`);
    for (const entry of group.entries) process.stdout.write(`  软链/目录: ${entry.installPath}\n`);
    if (group.sourcePath && !seen.has(group.sourcePath)) {
      seen.add(group.sourcePath);
      process.stdout.write(`  源目录: ${group.sourcePath}\n`);
      targets.push({ path: group.sourcePath, isSource: true, insideHome: group.sourceInsideHome });
    }
    for (const entry of group.entries) {
      if (!seen.has(entry.installPath)) {
        seen.add(entry.installPath);
        targets.push({ path: entry.installPath, isSource: false, insideHome: true });
      }
    }
  }
  const outsideSources = targets.filter((target) => target.isSource && !target.insideHome);
  const first = await question(rl, '\n确认移入废纸篓？(y/N) ');
  if (first.trim().toLowerCase() !== 'y') return false;
  if (outsideSources.length) {
    process.stdout.write('\n以下源目录位于用户主目录外：\n');
    outsideSources.forEach((target) => process.stdout.write(`- ${target.path}\n`));
    const second = await question(rl, '确认额外移动这些源目录？(y/N) ');
    if (second.trim().toLowerCase() !== 'y') {
      for (const target of outsideSources) target.skip = true;
    }
  }
  const failures = [];
  const moved = [];
  for (const target of targets.reverse()) {
    if (target.skip) continue;
    try {
      const destination = await moveToTrash(target.path);
      moved.push({ target: target.path, destination });
    } catch (error) {
      failures.push({ target: target.path, message: error.message });
    }
  }
  process.stdout.write(`\n已移入废纸篓 ${moved.length} 项。\n`);
  const skipped = targets.filter((target) => target.skip);
  if (skipped.length) {
    process.stdout.write(`保留 ${skipped.length} 项（未确认主目录外源目录）。\n`);
  }
  if (failures.length) {
    process.stdout.write(`失败 ${failures.length} 项：\n`);
    failures.forEach((failure) => process.stdout.write(`- ${failure.target}: ${failure.message}\n`));
  }
  await question(rl, '\n按 Enter 返回列表。');
  return true;
}

async function run() {
  if (process.platform !== 'darwin') {
    console.error('此工具目前只支持 macOS。');
    process.exitCode = 1;
    return;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  readline.emitKeypressEvents(process.stdin, rl);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  let scan = await scanSkills(os.homedir());
  const state = { groups: scan.groups, errors: scan.errors, cursor: 0, selected: new Set() };
  render(state);
  process.stdin.on('keypress', async (_char, key) => {
    if (isPrompting) return;
    if (!key) return;
    if (key.name === 'q' || (key.ctrl && key.name === 'c')) {
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      rl.close();
      process.exit(0);
    }
    if (key.name === 'up') state.cursor = Math.max(0, state.cursor - 1);
    if (key.name === 'down') state.cursor = Math.min(Math.max(0, state.groups.length - 1), state.cursor + 1);
    if (key.name === 'space' && state.groups[state.cursor]) {
      if (state.selected.has(state.cursor)) state.selected.delete(state.cursor);
      else state.selected.add(state.cursor);
    }
    if (key.name === 'r') {
      scan = await scanSkills(os.homedir());
      state.groups = scan.groups;
      state.errors = scan.errors;
      state.cursor = 0;
      state.selected.clear();
    }
    if (key.name === 'i') {
      await showIssues(state, rl);
    }
    if (key.name === 'return') {
      await confirmUninstall(state.groups, [...state.selected], rl);
      scan = await scanSkills(os.homedir());
      state.groups = scan.groups;
      state.errors = scan.errors;
      state.cursor = Math.min(state.cursor, Math.max(0, state.groups.length - 1));
      state.selected.clear();
    }
    render(state);
  });
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
