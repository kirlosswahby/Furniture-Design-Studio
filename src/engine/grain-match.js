/** Grain matching is an actual atomic strip on one stock sheet, including kerf between members. */
export function grainMatchGroups(rows) {
  const groups = new Map();
  for (const p of rows.filter((p) => p.grainMatch)) {
    const m = p.grainMatch;
    if (
      !p.cut ||
      !m ||
      typeof m.id !== 'string' ||
      !m.id ||
      !['L', 'W'].includes(m.axis) ||
      !Number.isInteger(m.index) ||
      !Number.isInteger(m.count) ||
      m.count < 2 ||
      m.count > 30 ||
      m.index < 0 ||
      m.index >= m.count
    )
      throw Error('بيانات تتابع عروق غير صالحة: ' + p.code);
    const list = groups.get(m.id) || [];
    list.push(p);
    groups.set(m.id, list);
  }
  for (const parts of groups.values()) {
    parts.sort((a, b) => a.grainMatch.index - b.grainMatch.index);
    const first = parts[0],
      m = first.grainMatch,
      cross = m.axis === 'L' ? 'W' : 'L';
    if (
      parts.length !== m.count ||
      parts.some(
        (p, i) =>
          p.grainMatch.index !== i ||
          p.grainMatch.count !== m.count ||
          p.grainMatch.axis !== m.axis ||
          p.materialId !== first.materialId ||
          p.material !== first.material ||
          Number(p.T) !== Number(first.T) ||
          p.stockGroup !== first.stockGroup ||
          p.grain !== first.grain ||
          Math.abs(Number(p[cross]) - Number(first[cross])) > 1e-5,
      )
    )
      throw Error('تتابع العروق يحتاج كل أعضائه، بخامة وسمك وعروق ومقاس عرضي واحد.');
  }
  return groups;
}
export function grainMatchBlocks(items, kerf) {
  const groups = grainMatchGroups(items),
    seen = new Set(),
    out = [];
  for (const p of items) {
    if (!p.grainMatch) {
      out.push(p);
      continue;
    }
    const id = p.grainMatch.id;
    if (seen.has(id)) continue;
    seen.add(id);
    const members = groups.get(id),
      axis = p.grainMatch.axis,
      cross = axis === 'L' ? 'W' : 'L';
    out.push({
      ...p,
      code: 'MATCH:' + id,
      [axis]: members.reduce((n, p) => n + Number(p[axis]), 0) + (members.length - 1) * kerf,
      [cross]: Number(members[0][cross]),
      allowRotation: members.every((p) => p.allowRotation !== false && p.rotationAllowed !== false),
      rotationAllowed: members.every(
        (p) => p.allowRotation !== false && p.rotationAllowed !== false,
      ),
      matchMembers: members,
      matchAxis: axis,
    });
  }
  return out;
}
export function validateGrainMatches(layouts, rows, settings) {
  for (const [id, members] of grainMatchGroups(rows)) {
    const all = layouts.flatMap((sh, si) => sh.placements.map((p) => ({ ...p, sheet: si }))),
      placements = members.map((m) => all.find((p) => p.code === m.code));
    if (
      placements.some((p) => !p) ||
      placements.some((p) => p.sheet !== placements[0].sheet || p.rotated !== placements[0].rotated)
    )
      throw Error('مجموعة تتابع العروق موزعة على ألواح/اتجاهات مختلفة: ' + id);
    const rotated = placements[0].rotated,
      axis = members[0].grainMatch.axis;
    const ordered = rotated && axis === 'W' ? [...placements].reverse() : placements;
    const x = (axis === 'L') !== rotated;
    for (let i = 1; i < ordered.length; i++) {
      const a = ordered[i - 1],
        b = ordered[i];
      if (
        Math.abs((x ? b.x - a.x - a.L : b.y - a.y - a.W) - settings.kerf) > 1e-5 ||
        Math.abs(x ? b.y - a.y : b.x - a.x) > 1e-5
      )
        throw Error('ترتيب أو مسافة تتابع العروق غير صحيحة: ' + id);
    }
  }
}
