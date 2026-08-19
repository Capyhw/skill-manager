import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseFrontmatter, findSkillRoots } from '../src/model.js';

// ---------- parseFrontmatter ----------

test('parseFrontmatter 解析扁平 key: value', () => {
  const src = '---\nname: foo\ndescription: bar baz\n---\nbody';
  const { fields, error } = parseFrontmatter(src);
  assert.equal(error, null);
  assert.equal(fields.name, 'foo');
  assert.equal(fields.description, 'bar baz');
});

test('parseFrontmatter 忽略带缩进的续行并拼接块标量，不报错', () => {
  const src = '---\ndescription: |\n  React composition patterns that scale.\n  Use when refactoring.\nauthor: kamis\n---\n';
  const { fields, error } = parseFrontmatter(src);
  assert.equal(error, null);
  assert.equal(fields.description, 'React composition patterns that scale. Use when refactoring.');
  assert.equal(fields.author, 'kamis');
});

test('parseFrontmatter 忽略嵌套/缩进字段行，不再误报', () => {
  const src = '---\nname: ego-browser\n  version: "1.2.3"\n---\n';
  const { fields, error } = parseFrontmatter(src);
  assert.equal(error, null);
  assert.equal(fields.name, 'ego-browser');
});

test('parseFrontmatter 未闭合时返回错误', () => {
  const { error } = parseFrontmatter('---\nname: foo\n');
  assert.match(error, /未闭合/);
});

test('parseFrontmatter 不以 --- 开头时视为普通文档，不报错', () => {
  const { fields, error } = parseFrontmatter('# title\n没有 frontmatter');
  assert.equal(error, null);
  assert.deepEqual(fields, {});
});

// ---------- findSkillRoots ----------

async function makeHome() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'skill-manager-test-'));
}

test('findSkillRoots 只探测目录，跳过同级的普通文件', async () => {
  const home = await makeHome();
  try {
    await fs.mkdir(path.join(home, '.claude', 'skills', 'demo'), { recursive: true });
    await fs.writeFile(path.join(home, '.DS_Store'), 'x');
    await fs.writeFile(path.join(home, '.zshrc'), 'x');
    await fs.writeFile(path.join(home, '.bash_history'), 'x');
    const { roots, errors } = await findSkillRoots(home);
    assert.deepEqual(roots.map((r) => path.basename(r.path)), ['skills']);
    assert.deepEqual(errors, []);
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
});

test('findSkillRoots 能发现点是软链指向的目录', async () => {
  const home = await makeHome();
  const real = await fs.mkdtemp(path.join(os.tmpdir(), 'skill-manager-real-'));
  try {
    await fs.mkdir(path.join(real, 'skills'), { recursive: true });
    await fs.symlink(real, path.join(home, '.agentlink'));
    const { roots, errors } = await findSkillRoots(home);
    assert.equal(roots.length, 1);
    assert.equal(roots[0].agent, 'agentlink');
    assert.deepEqual(errors, []);
  } finally {
    await fs.rm(home, { recursive: true, force: true });
    await fs.rm(real, { recursive: true, force: true });
  }
});

test('findSkillRoots 目录下没有 skills 子目录时静默跳过', async () => {
  const home = await makeHome();
  try {
    await fs.mkdir(path.join(home, '.config'), { recursive: true });
    const { roots, errors } = await findSkillRoots(home);
    assert.equal(roots.length, 0);
    assert.deepEqual(errors, []);
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
});