// SPDX-License-Identifier: Apache-2.0
// Stage only the browser distribution, preserving module-relative asset URLs.
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const site = join(root, '_site');
await rm(site, { recursive: true, force: true });
await mkdir(site, { recursive: true });
for (const directory of ['sdk', 'assets', 'vendor', 'examples', 'docs']) {
  await cp(join(root, directory), join(site, directory), { recursive: true });
}
for (const entry of await readdir(root, { withFileTypes: true })) {
  if (entry.isFile() && (/\.(html|js|ts|md)$/.test(entry.name) || ['LICENSE', 'NOTICE'].includes(entry.name))) {
    await cp(join(root, entry.name), join(site, entry.name));
  }
}
await writeFile(join(site, '.nojekyll'), '');
console.log('GitHub Pages files staged in _site/');
