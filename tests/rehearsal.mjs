// A rehearsal of a release: the same project with test approvals for one language, in a folder of its own.
//   node tests/rehearsal.mjs ru /tmp/rehearsal
// Nothing in this project changes. The approvals below are not approvals: the date is 2099-01-02, the record says
// "rehearsal", and a hosting service refuses to build it. The folder is made for checks and is never published.
import { cpSync, existsSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { root, read, write, runReal } from './helpers.mjs';
import { contentHash } from '../scripts/model.mjs';

const json = (f) => JSON.parse(read(f)), save = (f, o) => write(f, `${JSON.stringify(o, null, 2)}\n`);
// Changes only the given folder with languages. It has to be a copy.
function change(dir, tag, { published, availability, release }) {
  if (resolve(dir) === `${root}/locales`) throw new Error('The approvals of the project itself are never touched. Give a copy.');
  const reg = json(`${dir}/registry.json`), at = `${dir}/${tag}`; rmSync(`${at}/evolution`, { recursive: true, force: true }); // The records of a release belong to the release
  save(`${dir}/registry.json`, { ...reg, published: [...reg.published.filter((t) => t !== tag), ...(published ? [tag] : [])] });
  save(`${at}/language.json`, { ...json(`${at}/language.json`), availability }); save(`${at}/release.json`, { ...json(`${at}/release.json`), ...release }); return dir;
}
// The state before the release: no approval, no date, not published.
export const closed = (dir, tag) => change(dir, tag, { published: false, availability: 'local', release: { released_at: null, text: { approved: false, edition: null, sha256: null }, rights: { confirmed: false, edition: null, sha256: null } } });
// The state after it, with test approvals that fit the present text, and with the record of that release.
export const approved = (dir, tag) => { const book = json(`${dir}/${tag}/manifesto.json`), of = { edition: book.edition, sha256: contentHash(book) }; change(dir, tag, { published: true, availability: 'approved', release: { rehearsal: true, released_at: '2099-01-02', text: { approved: true, ...of }, rights: { confirmed: true, ...of } } }); return record(dir, tag); };
export const record = (dir, tags) => { const r = runReal('record.mjs', ['snapshot', tags, '--locales', dir]); if (r.code) throw new Error(r.text); return dir; };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [tag, folder] = process.argv.slice(2), to = folder && resolve(folder), inside = to && relative(root, to);
  const stop = (why) => { console.error(why); process.exit(1); };
  if (!tag || !to) stop('node tests/rehearsal.mjs <language> <new folder>');
  if (!existsSync(`${root}/locales/${tag}/release.json`)) stop(`There is no language "${tag}" in locales/.`);
  if (!inside || (!inside.startsWith('..') && !isAbsolute(inside))) stop('The folder has to be outside the project.');
  if (existsSync(to) && readdirSync(to).length) stop('The folder is not empty.');
  const skip = new Set(['node_modules', 'dist', 'dist-local', 'training', '.git', '.vercel'].map((x) => `${root}/${x}`));
  cpSync(root, to, { recursive: true, filter: (f) => !skip.has(f) });
  if (existsSync(`${root}/node_modules`)) symlinkSync(`${root}/node_modules`, `${to}/node_modules`, 'junction');
  approved(`${to}/locales`, tag);
  const docs = spawnSync(process.execPath, [`${to}/scripts/docs.mjs`], { cwd: to, stdio: 'inherit' }); if (docs.status) process.exit(docs.status);
  console.log(`Rehearsal with test approvals for "${tag}": ${to}\nnpm test, npm run build:release and the browser checks run there. It is not a release.`);
}
