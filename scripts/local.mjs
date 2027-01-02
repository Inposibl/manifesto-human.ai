// npm run build:local     the released languages as they are, and every other language in locales/ as a local check.
// The result goes to dist-local/, never to dist/. Nothing here changes an approval. npm run serve:local opens it.
import { spawnSync } from 'node:child_process';
import { registry, root } from './languages.mjs';
import { option, where } from './inputs.mjs';

const args = process.argv.slice(2), at = args.indexOf('--locales');
try {
  const reg = registry(at < 0 ? undefined : args[at + 1]), more = reg.tags.filter((t) => !reg.published.includes(t)), out = option(args, '--out', `${root}/dist-local`);
  // The folder is named once and here, so that the result is the same whether or not a language still waits for its release.
  if (process.env.VERCEL || where(out) === where(`${root}/dist`)) throw new Error('build:local is for this computer only. It never runs on a host and never writes to dist/, the folder of the release.');
  if (!more.length) console.log('Every language in locales/ is published. There is nothing to add for a local check.');
  process.exit(spawnSync(process.execPath, [`${root}/scripts/build.mjs`, '--release', ...(more.length ? ['--local', more.join(',')] : []), ...(args.includes('--out') ? [] : ['--out', out]), ...args], { stdio: 'inherit' }).status ?? 1);
} catch (e) { console.error(e.message); process.exit(1); }
