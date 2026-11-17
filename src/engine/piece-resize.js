import { editFreeBoard } from './free-layout.js';
/** Keep a selected physical edge; sizing does not reclassify edge-band choices. */
export function resizePiece(input, id, size, value, anchor = 'auto') {
  const p = input.panels.find((p) => p.id === id),
    axes = { w: 'x', h: 'y', d: 'z' };
  if (!p || !axes[size] || !Number.isFinite(value) || value <= 0)
    throw Error('مقاس قطعة غير صالح.');
  if (!['auto', 'low', 'high', 'center'].includes(anchor)) throw Error('تثبيت حافة غير صالح.');
  const axis = axes[size];
  if (anchor === 'auto') {
    const body = axis === 'x' ? input.W : axis === 'y' ? input.H : input.D;
    const atHigh = Math.abs(p[axis] + p[size] - body) < 0.02;
    anchor = size === 'd' || atHigh || (size === 'h' && p.meta?.role === 'rail') ? 'high' : 'low';
  }
  const pos = p[axis] + (p[size] - value) * (anchor === 'high' ? 1 : anchor === 'center' ? 0.5 : 0);
  return editFreeBoard(input, id, { [size]: value, [axis]: pos });
}
