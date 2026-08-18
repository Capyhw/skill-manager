import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export async function moveToTrash(target) {
  const home = os.homedir();
  const trash = path.join(home, '.Trash');
  await fs.mkdir(trash, { recursive: true });
  const base = path.basename(target) || 'skill';
  let destination = path.join(trash, base);
  for (let suffix = 1; ; suffix += 1) {
    try {
      await fs.lstat(destination);
      destination = path.join(trash, `${base} ${suffix}`);
    } catch (error) {
      if (error.code === 'ENOENT') break;
      throw error;
    }
  }
  await execFileAsync('mv', [target, destination]);
  return destination;
}
