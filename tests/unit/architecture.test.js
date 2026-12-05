import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { parse, tokenizer } from 'acorn';
for (const folder of ['domain', 'engine'])
  for (const file of readdirSync(new URL(`../../src/${folder}/`, import.meta.url))) {
    if (!file.endsWith('.js')) continue;
    test(`${folder}/${file} has no UI or storage dependencies`, () => {
      const text = readFileSync(new URL(`../../src/${folder}/${file}`, import.meta.url), 'utf8'),
        ast = parse(text, { sourceType: 'module', ecmaVersion: 'latest' });
      for (const n of ast.body.filter((n) => n.type === 'ImportDeclaration'))
        assert.ok(
          !/(?:^|\/)(?:ui|rendering|storage|platform)(?:\/|$)/.test(n.source.value),
          n.source.value,
        );
      assert.ok(
        !/\b(?:window|localStorage|sessionStorage)\b|\bdocument\s*\.\s*(?:getElementById|querySelector)|\balert\s*\(/.test(
          [...tokenizer(text, { ecmaVersion: 'latest', sourceType: 'module' })]
            .filter((t) => !['string', 'template', 'regexp'].includes(t.type.label))
            .map((t) => t.value ?? t.type.label)
            .join(' '),
        ),
      );
    });
  }
test('legacy wrapper monkey patches and implicit last-part thickness are removed', () => {
  const ui = readFileSync(new URL('../../src/ui/app.js', import.meta.url), 'utf8'),
    engine = readFileSync(new URL('../../src/engine/cabinet.js', import.meta.url), 'utf8');
  assert.ok(!/\b(?:oldSync|oldRebuild|baseLoadTemplate)\b/.test(ui));
  assert.ok(!engine.includes('parts[parts.length-1]'));
  assert.ok(!engine.includes('parts[parts.length - 1]'));
  assert.ok(!/localStorage\.(getItem|setItem)/.test(ui));
});
