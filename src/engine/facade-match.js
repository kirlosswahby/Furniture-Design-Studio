const EPS = 1e-5;
/** Capture raw origins from the assembled finished fronts; no dimension deduction here.
 * L is physical height, W physical width for the existing vertical front convention.
 * Explicit historical strip groups take precedence. Separate planes/materials stay separate. */
export function matchFacadeRows(rows, parts, areas = []) {
  const result = structuredClone(rows),
    groups = new Map();
  for (const row of result) {
    const p = parts.find((p) => p.id === row.id || p.id === 'TP_' + row.id);
    if (
      !p ||
      !row.cut ||
      row.grainMatch ||
      row.grain === 'free' ||
      !row.woodRef ||
      row.woodRef.sheetGrain === 'free' ||
      !(p.meta?.role === 'face' || ['face', 'drawerFace'].includes(p.sourceKind))
    )
      continue;
    if (Math.abs(row.finalL - p.h) > 0.011 || Math.abs(row.finalW - p.w) > 0.011)
      throw Error('تعذر ربط محاور الواجهة بالهندسة: ' + row.code);
    const bank =
      areas.find(
        (a) =>
          a.deskSide &&
          p.x + p.w / 2 >= a.x - EPS &&
          p.x + p.w / 2 <= a.x + a.w + EPS &&
          p.y + p.h / 2 >= a.y - EPS &&
          p.y + p.h / 2 <= a.y + a.h + EPS,
      )?.deskSide || '';
    const key = JSON.stringify([
      row.unit,
      row.materialId,
      row.stockGroup,
      row.T,
      row.grain,
      p.z,
      bank,
    ]);
    const list = groups.get(key) || [];
    list.push({ row, p });
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    // Front plane is viewed in assembled coordinates (up/right), with the actual
    // final-to-raw edge allowance. Shelves/dividers are not members of this block.
    const offsets = list.map(({ row, p }) => ({
      x: p.y + (row.edges?.top ? row.edgeMm : 0),
      y: p.x + (row.edges?.left ? row.edgeMm : 0),
    }));
    const x0 = Math.min(...offsets.map((p) => p.x)),
      y0 = Math.min(...offsets.map((p) => p.y));
    const id = list[0].row.code + ':FACADE';
    list.forEach(({ row }, i) => {
      row.facadeMatch = {
        version: 1,
        id,
        index: i,
        count: list.length,
        x: offsets[i].x - x0,
        y: offsets[i].y - y0,
      };
    });
  }
  return result;
}
export function facadeGroups(rows) {
  const groups = new Map();
  for (const p of rows.filter((p) => p.facadeMatch)) {
    const m = p.facadeMatch;
    if (
      !p.cut ||
      p.grainMatch ||
      m.version !== 1 ||
      typeof m.id !== 'string' ||
      !m.id ||
      !Number.isInteger(m.index) ||
      !Number.isInteger(m.count) ||
      m.count < 2 ||
      m.count > 150 ||
      m.index < 0 ||
      m.index >= m.count ||
      ![m.x, m.y].every((n) => Number.isFinite(n) && n >= 0)
    )
      throw Error('بيانات اتصال ثمرة الواجهة غير صالحة: ' + p.code);
    const list = groups.get(m.id) || [];
    list.push(p);
    groups.set(m.id, list);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => a.facadeMatch.index - b.facadeMatch.index);
    const first = list[0];
    if (
      list.length !== first.facadeMatch.count ||
      list.some(
        (p, i) =>
          p.facadeMatch.index !== i ||
          p.facadeMatch.count !== list.length ||
          p.unit !== first.unit ||
          p.materialId !== first.materialId ||
          p.material !== first.material ||
          Number(p.T) !== Number(first.T) ||
          p.stockGroup !== first.stockGroup ||
          p.grain !== first.grain,
      )
    )
      throw Error('أعضاء الواجهة المتصلة أو خاماتها غير متطابقة.');
    if (
      Math.min(...list.map((p) => p.facadeMatch.x)) > EPS ||
      Math.min(...list.map((p) => p.facadeMatch.y)) > EPS
    )
      throw Error('مرجع الواجهة المتصلة غير صحيح.');
  }
  return groups;
}
export function facadeBlocks(items) {
  const groups = facadeGroups(items),
    seen = new Set(),
    out = [];
  for (const p of items) {
    if (!p.facadeMatch) {
      out.push(p);
      continue;
    }
    const id = p.facadeMatch.id;
    if (seen.has(id)) continue;
    seen.add(id);
    const members = groups.get(id);
    out.push({
      ...p,
      code: 'FACADE:' + id,
      L: Math.max(...members.map((p) => p.facadeMatch.x + Number(p.L))),
      W: Math.max(...members.map((p) => p.facadeMatch.y + Number(p.W))),
      allowRotation: members.every((p) => p.allowRotation !== false && p.rotationAllowed !== false),
      rotationAllowed: members.every(
        (p) => p.allowRotation !== false && p.rotationAllowed !== false,
      ),
      facadeMembers: members,
    });
  }
  return out;
}
export function facadePlacements(block, rotated, x = 0, y = 0) {
  return block.facadeMembers.map((p) => ({
    code: p.code,
    x: x + (rotated ? block.W - p.facadeMatch.y - Number(p.W) : p.facadeMatch.x),
    y: y + (rotated ? p.facadeMatch.x : p.facadeMatch.y),
    L: Number(rotated ? p.W : p.L),
    W: Number(rotated ? p.L : p.W),
    rotated,
  }));
}
export function validateFacadeMatches(layouts, rows) {
  const all = layouts.flatMap((s, i) => s.placements.map((p) => ({ ...p, sheet: i })));
  for (const [id, list] of facadeGroups(rows)) {
    const block = facadeBlocks(list)[0],
      actual = list.map((p) => all.find((q) => q.code === p.code));
    if (actual.some((p) => !p || p.sheet !== actual[0].sheet || p.rotated !== actual[0].rotated))
      throw Error('ثمرة الواجهة يجب أن تبقى على لوح واحد وباتجاه واحد: ' + id);
    const expected = facadePlacements(block, actual[0].rotated),
      dx = actual[0].x - expected[0].x,
      dy = actual[0].y - expected[0].y;
    if (
      actual.some(
        (p, i) =>
          Math.abs(p.x - expected[i].x - dx) > EPS || Math.abs(p.y - expected[i].y - dy) > EPS,
      )
    )
      throw Error('ترتيب الواجهات لا يطابق اتصال الثمرة في التصميم: ' + id);
  }
}
