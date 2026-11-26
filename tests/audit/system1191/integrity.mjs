import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const files = JSON.parse(fs.readFileSync(new URL('./runtime-sha256.json', import.meta.url)));
for (const [name, expected] of Object.entries(files))
  assert.equal(
    crypto.createHash('sha256').update(fs.readFileSync(name)).digest('hex'),
    expected,
    name + ' differs from audited v1.19.1',
  );
console.log(
  'AUDIT runtime immutable:',
  Object.keys(files).length,
  'source and distribution fingerprints matched',
);
