export function dims(p) {
  const r = p.meta.role,
    axis = p.meta.orient;
  if (axis === 'verticalRail') return [p.w, p.h, p.d];
  if (r === 'side' || r === 'divider') return [p.h, p.d, p.w];
  if (r === 'bottom' || r === 'top' || r === 'shelf' || r === 'rail') return [p.w, p.d, p.h];
  if (r === 'back' || r === 'face') return [p.h, p.w, p.d];
  if (r === 'plinth') return [p.w, p.h, p.d];
  if (r === 'leg') return [p.h, p.w, p.d];
  if (axis === 'drawerSide') return [p.d, p.h, p.w];
  if (axis === 'drawerEnd') return [p.w, p.h, p.d];
  if (axis === 'drawerBottom') return [p.w, p.d, p.h];
  throw Error('لوح غير معروف: ' + p.id);
}

export function partShortCode(p) {
  const id = p.id;
  const pad = (n) => String(Number(n) + 1).padStart(2, '0');
  if (id === 'right') return 'B01';
  if (id === 'left') return 'B02';
  if (id === 'top') return 'B03';
  if (id === 'bottom') return 'B04';
  if (id === 'frontRail') return 'B05';
  if (id === 'rearRail') return 'B06';
  if (id === 'extraFrontRail') return 'B07';
  if (id === 'extraRearRail') return 'B08';
  if (id === 'deskTop') return 'DT01';
  if (id === 'deskLeft') return 'DL01';
  if (id === 'deskRight') return 'DR01';
  if (id === 'deskRearRail') return 'DB01';
  let dm = id.match(
    /^deskPed([LR])(Inner|Bottom|Door|Back|Shelf(\d+)|DrawerFace(\d+)|Box(\d+)(SideL|SideR|Front|Back|Bottom)|Leg([OI])(\d+))$/,
  );
  if (dm) {
    const v = dm[2],
      side = dm[1];
    if (v === 'Inner') return 'DI-' + side;
    if (v === 'Bottom') return 'DK-' + side;
    if (v === 'Door') return 'DD-' + side;
    if (v === 'Back') return 'DBK-' + side;
    if (v.startsWith('Shelf')) return 'DS-' + side + String(dm[3]).padStart(2, '0');
    if (v.startsWith('DrawerFace')) return 'DF-' + side + String(+dm[4] + 1).padStart(2, '0');
    if (v.startsWith('Box'))
      return (
        'DX-' +
        side +
        String(+dm[5] + 1).padStart(2, '0') +
        '-' +
        { SideL: 'L', SideR: 'R', Front: 'FR', Back: 'BK', Bottom: 'BT' }[dm[6]]
      );
    if (v.startsWith('Leg')) return 'DG-' + side + dm[7] + dm[8];
  }
  if (id.startsWith('plinth')) return id === 'plinthFront' ? 'K01' : 'K02';
  if (id.startsWith('leg')) return 'LG-' + id.slice(3);
  let m = id.match(/^back(\d*)$/);
  if (m) return 'BK' + pad(m[1] ? Number(m[1]) : 0);
  m = id.match(/^divider(\d+)$/);
  if (m) return 'P' + pad(m[1]);
  m = id.match(/^subDivider_(\d+)_(\d+)_(\d+)$/);
  if (m) return 'P-B' + pad(m[1]) + 'T' + pad(m[2]) + 'C' + pad(m[3]);
  m = id.match(/^tierDivider_(\d+)_(\d+)$/);
  if (m) return 'S-B' + pad(m[1]) + 'T' + pad(m[2]);
  m = id.match(/^shelf_b(\d+)t(\d+)c(\d+)_(\d+)$/);
  if (m) return 'S-B' + pad(m[1]) + 'T' + pad(m[2]) + 'C' + pad(m[3]) + '-' + pad(m[4]);
  m = id.match(/^face_b(\d+)t(\d+)c(\d+)_(\d+)$/);
  if (m) return 'DO-B' + pad(m[1]) + 'T' + pad(m[2]) + 'C' + pad(m[3]) + '-' + pad(m[4]);
  m = id.match(/^(drawerFace|box)_b(\d+)t(\d+)c(\d+)_(\d+)(.*)$/);
  if (m) {
    const root = 'D-B' + pad(m[2]) + 'T' + pad(m[3]) + 'C' + pad(m[4]) + '-' + pad(m[5]);
    const suffix = { SideL: 'L', SideR: 'R', Front: 'FR', Back: 'BK', Bottom: 'BT' }[m[6]];
    return root + '-' + (m[1] === 'drawerFace' ? 'F' : suffix || 'X');
  }
  return 'X-' + id.replace(/[^a-zA-Z0-9_-]/g, '');
}
