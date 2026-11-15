import { createTemplateDesign } from '../../src/domain/template-design.js';
import { collectProjectUnitCuts } from '../../src/engine/cabinet.js';
import { seededRandom } from '../../src/engine/nesting-search.js';
export const settings = {
  sheetL: 2440,
  sheetW: 1220,
  kerf: 3,
  trim: 10,
  grainLock: false,
  mode: 'workshop',
  quality: 'advanced',
  seed: 1901,
  offcutMin: 100,
};
export const piece = (code, L, W, grain = 'free', T = 18, material = 'MDF') => ({
  code,
  L,
  W,
  T,
  material,
  grain,
  cut: true,
});
export function randomRows(seed, n = 35) {
  const rng = seededRandom(seed);
  return Array.from({ length: n }, (_, i) =>
    piece(
      'R' + i,
      100 + Math.floor(rng() * 1100),
      70 + Math.floor(rng() * 600),
      rng() < 0.25 ? 'L' : 'free',
    ),
  );
}
export function reductionRows(seed = 18) {
  const rng = seededRandom(seed);
  return Array.from({ length: 22 }, (_, i) =>
    piece('R' + i, 150 + Math.floor(rng() * 700), 100 + Math.floor(rng() * 500)),
  );
}
export function cases() {
  const kitchen = [
    'base2',
    'drawer3',
    'wall2',
    'baseShelves2',
    'tall',
    'base1',
    'wallOpen',
    'drawer4',
  ].flatMap((id, i) =>
    collectProjectUnitCuts(
      { code: 'P001' },
      { code: 'U' + i, name: id, data: createTemplateDesign(id) },
    ),
  );
  return [
    { name: 'مطبخ 8 وحدات', rows: kitchen },
    {
      name: 'قطع متكررة',
      rows: Array.from({ length: 72 }, (_, i) =>
        piece('T' + i, [560, 360, 180][i % 3], [420, 280, 160][i % 3]),
      ),
    },
    {
      name: 'طويلة وضيقة',
      rows: Array.from({ length: 35 }, (_, i) =>
        piece('N' + i, 1200 + (i % 4) * 250, 65 + (i % 6) * 21, 'L'),
      ),
    },
    {
      name: 'عروق مقيدة',
      rows: Array.from({ length: 28 }, (_, i) =>
        piece('G' + i, 500 + (i % 5) * 170, 220 + (i % 4) * 125, i % 3 ? 'L' : 'W'),
      ),
    },
    {
      name: 'سماكات وخامات',
      rows: Array.from({ length: 36 }, (_, i) =>
        piece(
          'M' + i,
          320 + (i % 5) * 170,
          280 + (i % 4) * 100,
          'free',
          i % 2 ? 18 : 8,
          i % 2 ? 'MDF' : 'HDF',
        ),
      ),
    },
    {
      name: 'حدود اللوح وسلاح3',
      rows: [
        piece('E1', 2420, 600, 'L'),
        piece('E2', 2420, 597, 'L'),
        piece('E3', 2418, 1200, 'L'),
      ],
    },
    { name: 'عشوائي بذرة 47', rows: randomRows(47) },
    {
      name: 'حالة خفض عدد الألواح — بذرة 18 مختارة',
      rows: reductionRows(),
      settings: { sheetL: 1000, sheetW: 1000 },
    },
  ];
}
