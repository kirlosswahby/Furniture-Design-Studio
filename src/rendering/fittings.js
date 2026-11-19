import { fittingOf } from '../domain/fittings.js';
export function fittingMeshes(s) {
  const f = fittingOf(s);
  if (!f) return [];
  const out = [],
    add = (id, x, y, z, w, h, d, color = '#aab9c3') =>
      out.push({
        id: 'fixture_' + id,
        x,
        y,
        z,
        w,
        h,
        d,
        color,
        wood: false,
        fixture: true,
        fixed: true,
        role: 'vertical',
        meta: {},
      }),
    { x, y, z, W, D, H } = f;
  if (f.type.startsWith('sink')) {
    const lip = Math.min(20, W / 12, D / 12),
      t = Math.min(8, lip / 2),
      bowls = f.type === 'sinkDouble' ? 2 : 1;
    add('rimF', x, y, z, W, 5, lip);
    add('rimB', x, y, z + D - lip, W, 5, lip);
    add('rimL', x, y, z + lip, lip, 5, D - 2 * lip);
    add('rimR', x + W - lip, y, z + lip, lip, 5, D - 2 * lip);
    for (let i = 0; i < bowls; i++) {
      const bx = x + lip + (i * (W - 2 * lip)) / bowls,
        bw = (W - 2 * lip) / bowls;
      add('floor' + i, bx, y - H, z + lip, bw, t, D - 2 * lip, '#798f9b');
      add('left' + i, bx, y - H, z + lip, t, H, D - 2 * lip);
      add('right' + i, bx + bw - t, y - H, z + lip, t, H, D - 2 * lip);
      add('front' + i, bx, y - H, z + lip, bw, H, t);
      add('back' + i, bx, y - H, z + D - lip - t, bw, H, t);
      add('drain' + i, bx + bw / 2 - 12, y - H + t, z + D / 2 - 12, 24, 2, 24, '#344954');
    }
    if (f.faucet) {
      const cx = x + W / 2;
      add('tapBase', cx - 18, y + 5, z + D - lip, 36, 8, lip);
      add('tapStem', cx - 10, y + 13, z + D - lip, 20, 220, 20, '#526977');
      add('tapSpout', cx - 10, y + 219, z + D / 2, 20, 20, D / 2 - lip + 20, '#526977');
      add('tapEnd', cx - 10, y + 195, z + D / 2, 20, 24, 20, '#526977');
    }
  } else {
    add('hoodBody', x, y, z, W, H, D, '#9eabb6');
    add('filter', x + 10, y - 2, z + 10, W - 20, 2, D - 20, '#35444e');
    for (let i = 0; i < 8; i++)
      add('slat' + i, x + 15 + ((W - 30) * i) / 8, y - 3, z + 15, 3, 1, D - 30, '#aab9c3');
    add('lamp', x + W * 0.75, y - 4, z + 12, W * 0.1, 2, 12, '#fff5bd');
  }
  return out;
}
