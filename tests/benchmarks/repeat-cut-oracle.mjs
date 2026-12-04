import assert from 'node:assert/strict';
export function independent(plan, rows, s) {
  const found = [];
  for (const sh of plan) {
    let free = [{ x: s.trim, y: s.trim, w: sh.L - 2 * s.trim, h: sh.W - 2 * s.trim }];
    for (const cut of sh.cuts) {
      const v = cut.axis === 'V';
      const i = free.findIndex(
        (r) =>
          Math.abs(r.x - cut.x) < 1e-6 &&
          Math.abs(r.y - cut.y) < 1e-6 &&
          Math.abs((v ? r.h : r.w) - cut.length) < 1e-6,
      );
      assert(i >= 0);
      const r = free.splice(i, 1)[0];
      const d = cut.at - (v ? r.x : r.y),
        size = v ? r.w : r.h;
      assert(d > 0 && d < size);
      free.push({ ...r, [v ? 'w' : 'h']: d });
      if (size - d > s.kerf)
        free.push({ ...r, [v ? 'x' : 'y']: cut.at + s.kerf, [v ? 'w' : 'h']: size - d - s.kerf });
    }
    for (const q of sh.placements) {
      const p = rows.find((p) => p.code === q.code);
      assert(p);
      found.push(q.code);
      assert.equal(q.L, q.rotated ? p.W : p.L);
      assert.equal(q.W, q.rotated ? p.L : p.W);
      assert.equal(sh.material, p.material);
      assert.equal(sh.T, p.T);
      if (p.grain !== 'free' && (sh.grain || 'L') !== 'free')
        assert.equal(q.rotated, (p.grain === 'W') !== ((sh.grain || 'L') === 'W'));
      if (p.allowRotation === false || p.rotationAllowed === false) assert.equal(q.rotated, false);
      const i = free.findIndex(
        (r) =>
          Math.abs(r.x - q.x) < 1e-6 &&
          Math.abs(r.y - q.y) < 1e-6 &&
          Math.abs(r.w - q.L) < 1e-6 &&
          Math.abs(r.h - q.W) < 1e-6,
      );
      assert(i >= 0, 'part must be an isolated cut leaf');
      free.splice(i, 1);
    }
  }
  assert.deepEqual(found.sort(), rows.map((p) => p.code).sort());
}
