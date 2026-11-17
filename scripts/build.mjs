import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
export async function buildHtml({ test = false } = {}) {
  const workerBundle = await build({
    absWorkingDir: root,
    entryPoints: ['src/workers/nesting-worker.js'],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['chrome100'],
    charset: 'utf8',
    legalComments: 'none',
  });
  const bundle = await build({
    absWorkingDir: root,
    entryPoints: ['src/ui/app.js'],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['chrome100'],
    charset: 'utf8',
    define: {
      __FDS_TEST__: test ? 'true' : 'false',
      __FDS_NEST_WORKER__: JSON.stringify(workerBundle.outputFiles[0].text),
    },
    legalComments: 'none',
    treeShaking: true,
    minifySyntax: true,
  });
  const css = await readFile(path.join(root, 'src/styles.css'), 'utf8'),
    template = await readFile(path.join(root, 'src/index.html'), 'utf8');
  const code = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const html = template
    .replace('<!-- FDS_STYLES -->', () => `<style>\n${css}\n</style>`)
    .replace('<!-- FDS_SCRIPT -->', () => `<script>\n${code}\n</script>`);
  if (/<script[^>]+src=|<link[^>]+stylesheet/i.test(html))
    throw Error('Standalone build has external scripts/styles');
  if (!test && html.includes('__fdsTest')) throw Error('Test diagnostics leaked into release');
  const out = path.join(
    root,
    test ? 'work/test.html' : 'dist/furniture_design_studio_v1_15_0.html',
  );
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, html);
  if (!test) await writeFile(path.join(root, 'furniture_design_studio_v1_15_0.html'), html);
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(await buildHtml({ test: process.argv.includes('--test') }));
