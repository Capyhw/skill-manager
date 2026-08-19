import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

export function homeDirectory() {
  return os.homedir();
}

export async function findSkillRoots(home = homeDirectory()) {
  const roots = [];
  const errors = [];
  let entries;

  try {
    entries = await fs.readdir(home, { withFileTypes: true });
  } catch (error) {
    return { roots, errors: [{ path: home, message: error.message }] };
  }

  for (const entry of entries) {
    if (!entry.name.startsWith('.') || entry.name === '.' || entry.name === '..') continue;
    const agentRoot = path.join(home, entry.name);
    // 只探测真实目录（stat 跟随软链）；文件（.DS_Store/.zshrc 等）直接跳过，
    // 避免拼出 <文件>/skills 导致 ENOTDIR 噪音。
    let rootStat;
    try {
      rootStat = await fs.stat(agentRoot);
    } catch (error) {
      if (error.code === 'ENOENT') continue; // 悬空软链，静默跳过
      errors.push({ path: agentRoot, message: error.message });
      continue;
    }
    if (!rootStat.isDirectory()) continue;
    const skillsRoot = path.join(agentRoot, 'skills');
    try {
      const stat = await fs.stat(skillsRoot);
      if (stat.isDirectory()) roots.push({ agent: entry.name.slice(1) || entry.name, path: skillsRoot });
    } catch (error) {
      if (error.code !== 'ENOENT') errors.push({ path: skillsRoot, message: error.message });
    }
  }

  return { roots, errors };
}

export // 只识别顶层 `key: value`；带缩进的续行/嵌套字段一律忽略，不再误报。
// 仅当 frontmatter 块未闭合（find '\n---' 失败）时视为真实错误。
const BLOCK_SCALARS = new Set(['|', '>', '|-', '>|', '>-', '>+', '-', '+']);
export function parseFrontmatter(content) {
  if (!content.startsWith('---')) return { fields: {}, error: null };
  const end = content.indexOf('\n---', 3);
  if (end === -1) return { fields: {}, error: 'frontmatter 未闭合' };
  const body = content.slice(3, end).replace(/^\r?\n/, '');
  const lines = body.split(/\r?\n/);
  const fields = {};
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const match = line.match(/^([A-Za-z][\w-]*)\s*:\s*(.*)$/);
    if (!match) continue; // 缩进续行、空行、非法行都静默跳过
    const key = match[1];
    let value = match[2].trim().replace(/^['"]|['"]$/g, '');
    if (BLOCK_SCALARS.has(value)) {
      // 块标量（|/>）后续的缩进行折叠成一段文本
      const parts = [];
      let consumed = 0;
      for (const next of lines.slice(i + 1)) {
        if (!next.startsWith(' ') && !next.startsWith('\t')) break;
        parts.push(next.trim());
        consumed += 1;
      }
      value = parts.join(' ');
      i += consumed;
    }
    fields[key] = value;
  }
  return { fields, error: null };
}

async function readSkill(root, entry, index) {
  const entryPath = path.join(root.path, entry.name);
  const skillFile = path.join(entryPath, 'SKILL.md');
  const item = {
    id: `${root.path}:${entry.name}`,
    name: entry.name,
    description: '',
    agent: root.agent,
    installPath: entryPath,
    sourcePath: null,
    sourceInsideHome: true,
    kind: entry.isSymbolicLink() ? 'symlink' : 'directory',
    dangling: false,
    frontmatterError: null,
    error: null,
    index,
  };

  try {
    const stat = await fs.lstat(entryPath);
    if (!stat.isDirectory() && !stat.isSymbolicLink()) return null;
    if (stat.isSymbolicLink()) {
      try {
        const targetStat = await fs.stat(entryPath);
        if (!targetStat.isDirectory()) throw new Error('软链目标不是目录');
        item.sourcePath = await fs.realpath(entryPath);
      } catch (error) {
        item.dangling = true;
        item.error = error.message;
        item.sourcePath = null;
        return item;
      }
    } else {
      item.sourcePath = await fs.realpath(entryPath);
    }

    let content;
    try {
      content = await fs.readFile(skillFile, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      item.error = error.message;
      return item;
    }
    const { fields, error } = parseFrontmatter(content);
    item.frontmatterError = error;
    item.name = fields.name || entry.name;
    item.description = fields.description || '';
    return item;
  } catch (error) {
    item.error = error.message;
    return item;
  }
}

export function groupSkills(items, home = homeDirectory()) {
  const groups = new Map();
  const isInsideHome = (target) => target === home || target.startsWith(`${home}${path.sep}`);
  for (const item of items) {
    const key = item.sourcePath || `dangling:${item.installPath}`;
    if (!groups.has(key)) {
      groups.set(key, {
        id: key,
        name: item.name,
        description: item.description,
        sourcePath: item.sourcePath,
        sourceInsideHome: item.sourcePath ? isInsideHome(item.sourcePath) : true,
        entries: [],
        issues: [],
      });
    }
    const group = groups.get(key);
    group.entries.push(item);
    if (item.error) group.issues.push(`${item.installPath}: ${item.error}`);
    if (item.frontmatterError) group.issues.push(`${item.installPath}: ${item.frontmatterError}`);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function scanSkills(home = homeDirectory()) {
  const { roots, errors } = await findSkillRoots(home);
  const items = [];
  for (const root of roots) {
    let entries;
    try {
      entries = await fs.readdir(root.path, { withFileTypes: true });
    } catch (error) {
      errors.push({ path: root.path, message: error.message });
      continue;
    }
    for (const entry of entries) {
      const item = await readSkill(root, entry, items.length);
      if (item) items.push(item);
    }
  }
  return { roots, groups: groupSkills(items, home), errors };
}
