import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parse } from 'acorn';
import { buildHtml } from './build.mjs';
const first = await readFile(await buildHtml(), 'utf8'),
  second = await readFile(await buildHtml(), 'utf8');
assert.equal(first, second, 'build must be reproducible');
const original = await readFile(
  new URL('../furniture_design_studio_v1_0_13.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${original.length}\0`), original]))
    .digest('hex'),
  'f2ae3c2e8460075802acc6c5e47157f506275166',
  'v1.0.13 baseline changed',
);
assert.equal((first.match(/<script>/g) || []).length, 1);
const script = first.match(/<script>([\s\S]*?)<\/script>/)[1];
parse(script, { ecmaVersion: 'latest' });
assert.ok(!first.includes('__fdsTest'));
assert.ok(
  !/<script[^>]+src=|<link[^>]+stylesheet|(?:src|href)=[\"']https?:\/\/|url\([\"']?https?:\/\//i.test(
    first,
  ),
  'release must not depend on external assets',
);
console.log(
  'PASS: deterministic standalone HTML, valid bundled JS, no runtime network assets, immutable v1.0.13',
);

const reference14 = await readFile(
  new URL('../furniture_design_studio_v1_0_14.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference14.length}\0`), reference14]))
    .digest('hex'),
  'bd11853bfa9864558aa57317c0d83c2741e13bf0',
  'v1.0.14 baseline changed',
);
const reference110 = await readFile(
  new URL('../furniture_design_studio_v1_1_0.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference110.length}\0`), reference110]))
    .digest('hex'),
  'fd08ee90f52bfa37013223514a9de5415a0611a0',
  'v1.1.0 historical release changed',
);
const reference120 = await readFile(
  new URL('../furniture_design_studio_v1_2_0.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference120.length}\0`), reference120]))
    .digest('hex'),
  '7a4c5c505e9d96ae714c084f74597647b40d09cf',
  'v1.2.0 historical release changed',
);
const reference130 = await readFile(
  new URL('../furniture_design_studio_v1_3_0.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference130.length}\0`), reference130]))
    .digest('hex'),
  '747dd135298573438eabd6a9b80d237869817cf2',
  'v1.3.0 historical release changed',
);
const reference140 = await readFile(
  new URL('../furniture_design_studio_v1_4_0.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference140.length}\0`), reference140]))
    .digest('hex'),
  'ce1016f71e60a857e1b7ae6bd8c926bbccb938a8',
  'v1.4.0 historical release changed',
);
const reference150 = await readFile(
  new URL('../furniture_design_studio_v1_5_0.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference150.length}\0`), reference150]))
    .digest('hex'),
  '81c512da2917efce1e21d3c04ddaf701bf28b14f',
  'v1.5.0 historical release changed',
);

const ref160 = await readFile(new URL('../furniture_design_studio_v1_6_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref160.length}\0`), ref160]))
    .digest('hex'),
  '452322d7a5675f00f892ae39088e64e0f2b40e30',
  'v1.6.0 historical release changed',
);

const ref170 = await readFile(new URL('../furniture_design_studio_v1_7_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref170.length}\0`), ref170]))
    .digest('hex'),
  'a0065025ed204af3f7835151b3404d20203abf09',
  'v1.7.0 historical release changed',
);

const ref180 = await readFile(new URL('../furniture_design_studio_v1_8_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref180.length}\0`), ref180]))
    .digest('hex'),
  'db11b11d202f52c7818ccfa7710b76f8d83d38b5',
  'v1.8.0 historical release changed',
);

const ref190 = await readFile(new URL('../furniture_design_studio_v1_9_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref190.length}\0`), ref190]))
    .digest('hex'),
  '9050efd1d60c09bb16218844169782049b32d834',
  'v1.9.0 historical release changed',
);
assert.ok(first.includes('new Worker('), 'release must embed the nesting Worker');

const oldNesting = await readFile(new URL('../tests/fixtures/nesting-v1.9.0.mjs', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${oldNesting.length}\0`), oldNesting]))
    .digest('hex'),
  'd70bca847970fe8b7186dc8ca55eb7652a3c4c63',
  'v1.9.0 benchmark engine must remain immutable',
);

const ref1100 = await readFile(new URL('../furniture_design_studio_v1_10_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref1100.length}\0`), ref1100]))
    .digest('hex'),
  '143c09a00855eb09c9d899ad2ee3ad23dda23ee0',
  'v1.10.0 historical release changed',
);

const ref1110 = await readFile(new URL('../furniture_design_studio_v1_11_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref1110.length}\0`), ref1110]))
    .digest('hex'),
  '0a67aaa46b9bc83bd8d73dfe041958914b352844',
  'v1.11.0 historical release changed',
);

const ref1120 = await readFile(new URL('../furniture_design_studio_v1_12_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref1120.length}\0`), ref1120]))
    .digest('hex'),
  '83a322f62fdc8a662f0b82f434fbd3a15e778bd8',
  'v1.12.0 historical release changed',
);

const ref1130 = await readFile(new URL('../furniture_design_studio_v1_13_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref1130.length}\0`), ref1130]))
    .digest('hex'),
  'f0b6674af7f4c0b80725c835eb26650b2b956c2c',
  'v1.13.0 historical release changed',
);

const ref1140 = await readFile(new URL('../furniture_design_studio_v1_14_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref1140.length}\0`), ref1140]))
    .digest('hex'),
  '82994df919c594fbba812bc2a090eb8e00336400',
  'v1.14.0 historical release changed',
);

const ref1150 = await readFile(new URL('../furniture_design_studio_v1_15_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref1150.length}\0`), ref1150]))
    .digest('hex'),
  'a3dbec9c67587335e93e6ffd545f6f2a8dfca6ee',
  'v1.15.0 historical release changed',
);

const ref1160 = await readFile(new URL('../furniture_design_studio_v1_16_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref1160.length}\0`), ref1160]))
    .digest('hex'),
  '38d8a92a15d21a566395e6655b16d2db3442fee2',
  'v1.16.0 historical release changed',
);

const ref1170 = await readFile(new URL('../furniture_design_studio_v1_17_0.html', import.meta.url));
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${ref1170.length}\0`), ref1170]))
    .digest('hex'),
  '2cfe52fe3fe2076398716aa988248d828799a7dd',
  'v1.17.0 historical release changed',
);

const reference1182 = await readFile(
  new URL('../furniture_design_studio_v1_18_2.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference1182.length}\0`), reference1182]))
    .digest('hex'),
  'e1a664dac3c02b98759c4424ddc6e36bbf7f8c8b',
  'v1.18.2 historical release changed',
);

const reference1183 = await readFile(
  new URL('../furniture_design_studio_v1_18_3.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference1183.length}\0`), reference1183]))
    .digest('hex'),
  '4fbd580c2778707106b06bec793266e3f214fe39',
  'v1.18.3 historical release changed',
);

const reference1184 = await readFile(
  new URL('../furniture_design_studio_v1_18_4.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference1184.length}\0`), reference1184]))
    .digest('hex'),
  '4e6532220ec94dd37977484d0b164db7d76bc3b8',
  'v1.18.4 historical release changed',
);

const reference1190 = await readFile(
  new URL('../furniture_design_studio_v1_19_0.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference1190.length}\0`), reference1190]))
    .digest('hex'),
  '05b0c4f12cd6b05b30e077cd0fca301ecee4a14f',
  'v1.19.0 historical release changed',
);

const reference1191 = await readFile(
  new URL('../furniture_design_studio_v1_19_1.html', import.meta.url),
);
assert.equal(
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${reference1191.length}\0`), reference1191]))
    .digest('hex'),
  '43eb0c4946a74cce34a53e42dc5c14f9ce226907',
  'v1.19.1 historical release changed',
);

const preserved1192 = await readFile(
  new URL('../furniture_design_studio_v1_19_2.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(preserved1192).digest('hex'),
  'a5267621be62a86eca0457c758eecf402f88e992258547e7d0464108007f11d4',
  'v1.19.2 must remain unchanged',
);

const preserved1193 = await readFile(
  new URL('../furniture_design_studio_v1_19_3.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(preserved1193).digest('hex'),
  '4a6a0a4b26c2d46a93552e6c713c98d8f2fefe59ea908a0af35f35d9d3d9e981',
  'v1.19.3 must remain unchanged',
);

const preserved1200 = await readFile(
  new URL('../furniture_design_studio_v1_20_0.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(preserved1200).digest('hex'),
  'c22f093b3c6ce75f312df238b21d109b4dcdeb8d7641f6c9a6aa42fdfaba773b',
  'v1.20.0 must remain unchanged',
);

const preserved1210 = await readFile(
  new URL('../furniture_design_studio_v1_21_0.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(preserved1210).digest('hex'),
  '61361874413288593e2f58203cebbe3f1762f2b2a723127ea88b8da1042032ee',
  'v1.21.0 must remain unchanged',
);

const preserved1220 = await readFile(
  new URL('../furniture_design_studio_v1_22_0.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(preserved1220).digest('hex'),
  'b4f2f8618b2b845f65988c2431611220704141c8eeac1f6905e38e468c45907a',
  'v1.22.0 must remain unchanged',
);
const preserved1230 = await readFile(
  new URL('../furniture_design_studio_v1_23_0.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(preserved1230).digest('hex'),
  'c14d3423779af8813c701580fd7318ea477db4ec7e043bd25a597654c8a3c536',
  'v1.23.0 must remain unchanged',
);

const reference1231 = await readFile(
  new URL('../furniture_design_studio_v1_23_1.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(reference1231).digest('hex'),
  '94ba37cecc9105bc0afcbbddea7b3c469ee6c833f346494e07a5e30e309e6d83',
  'v1.23.1 historical release changed',
);

const reference1240 = await readFile(
  new URL('../furniture_design_studio_v1_24_0.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(reference1240).digest('hex'),
  'd8e0626ef45d06176bf0b9931ba757ff719d3015833e162d8dd3f02de56d7eb9',
  'v1.24.0 historical release changed',
);

const reference1250 = await readFile(
  new URL('../furniture_design_studio_v1_25_0.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(reference1250).digest('hex'),
  '0e34cfc9db9649882607086c406ff5ee2bf8b587cd576e3f9928512c71109bb1',
  'v1.25.0 changed',
);

const reference1251 = await readFile(
  new URL('../furniture_design_studio_v1_25_1.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(reference1251).digest('hex'),
  '505f5310e6e926624f377f637ffcccfe0d549f33c74742734eeafd4fc7088bb8',
  'v1.25.1 changed',
);

const reference1260 = await readFile(
  new URL('../furniture_design_studio_v1_26_0.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(reference1260).digest('hex'),
  'f8fcbfbb5d486b9366b1dfdde072a5ae755d28d4124192223a05b4865f72c288',
  'v1.26.0 changed',
);

const prior1261 = await readFile(
  new URL('../furniture_design_studio_v1_26_1.html', import.meta.url),
);
assert.equal(
  createHash('sha256').update(prior1261).digest('hex'),
  '59fd0fa912e5203c83eeeba7479401bb3311c98cc1af0a17a6906e03a3864398',
  'v1.26.1 historical HTML must remain byte-for-byte unchanged',
);
