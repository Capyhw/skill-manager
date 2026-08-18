import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { scanSkills } from '../src/model.js';

async function fixture() {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'skill-manager-'));
  await fs.mkdir(path.join(home, '.codex', 'skills'), { recursive: true });
  await fs.mkdir(path.join(home, '.claude', 'skills'), { recursive: true });
  const source = path.join(home, 'skill-source');
  await fs.mkdir(source, { recursive: true });
  await fs.writeFile(path.join(source, 'SKILL.md'), '---\nname: shared\ndescription: Shared skill\n---\n');
  await fs.symlink(source, path.join(home, '.codex', 'skills', 'shared'));
  await fs.symlink(source, path.join(home, '.claude', 'skills', 'shared-copy'));
  await fs.mkdir(path.join(home, '.codex', 'skills', 'ignored'), { recursive: true });
  await fs.symlink(path.join(home, 'missing-source'), path.join(home, '.codex', 'skills', 'stale'));
  return home;
}

test('scans direct hidden-agent skill roots and groups links by real source', async () => {
  const home = await fixture();
  const result = await scanSkills(home);
  assert.deepEqual(result.roots.map((root) => root.agent).sort(), ['claude', 'codex']);
  assert.equal(result.groups.length, 2);
  const shared = result.groups.find((group) => group.name === 'shared');
  assert.equal(shared.entries.length, 2);
  assert.equal(shared.description, 'Shared skill');
  const stale = result.groups.find((group) => group.name === 'stale');
  assert.equal(stale.entries[0].dangling, true);
  assert.equal(result.groups.some((group) => group.name === 'ignored'), false);
});
