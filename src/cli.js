#!/usr/bin/env node
import React from 'react';
import { render } from 'ink';
import { scanSkills } from './model.js';
import App from './app.js';

async function run() {
  if (process.platform !== 'darwin') {
    console.error('此工具目前只支持 macOS。');
    process.exitCode = 1;
    return;
  }
  if (!process.stdout.isTTY || !process.stdin.isTTY) {
    console.error('此工具是交互式界面，请在终端中运行。');
    process.exitCode = 1;
    return;
  }
  const scan = await scanSkills();
  // alternateScreen 对应旧的 \x1b[?1049h 备用屏幕缓冲，退出时由 Ink 恢复。
  render(React.createElement(App, { initialGroups: scan.groups, initialErrors: scan.errors }), {
    alternateScreen: true,
    interactive: true,
  });
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});