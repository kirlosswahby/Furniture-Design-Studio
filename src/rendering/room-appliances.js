import { applianceBox } from '../engine/room-geometry.js';
/** Original schematic meshes, entirely inside the supplied W/H/D envelope. */
export function applianceGeometry(a) {
  const { W, H, D } = a,
    visual = [],
    box = (id, x, y, z, w, h, d, color) =>
      visual.push({ id, x, y, z, w, h, d, color, wood: false, role: 'vertical', meta: {} });
  const rearStart = a.type === 'fridge' ? D * 0.055 : D * 0.04;
  box('body', 0, 0, rearStart, W, a.type === 'cooker' ? H * 0.95 : H, D - rearStart, a.color);
  if (a.type === 'fridge') {
    box('lowerDoor', W * 0.015, H * 0.015, D * 0.015, W * 0.97, H * 0.62, D * 0.04, a.color);
    box('upperDoor', W * 0.015, H * 0.645, D * 0.015, W * 0.97, H * 0.34, D * 0.04, a.color);
    for (const y of [0.43, 0.7])
      box('handle' + y, W * 0.08, H * y, 0, W * 0.018, H * 0.12, D * 0.015, '#63717c');
  } else if (a.type === 'cooker') {
    box('front', W * 0.015, 0, D * 0.015, W * 0.97, H * 0.91, D * 0.025, a.color);
    box('glass', W * 0.1, H * 0.14, 0, W * 0.8, H * 0.53, D * 0.015, '#26333e');
    box('handle', W * 0.12, H * 0.7, 0, W * 0.76, H * 0.022, D * 0.015, '#63717c');
    for (let i = 0; i < 4; i++)
      box('knob' + i, W * (0.13 + i * 0.21), H * 0.8, 0, W * 0.07, H * 0.045, D * 0.015, '#35414c');
    box('hob', 0, H * 0.95, D * 0.04, W, H * 0.03, D * 0.96, '#26333e');
    for (const x of [0.12, 0.6])
      for (const z of [0.15, 0.62])
        box('burner' + x + z, W * x, H * 0.98, D * z, W * 0.27, H * 0.02, D * 0.23, '#69747d');
  } else {
    box('front', W * 0.015, H * 0.015, D * 0.015, W * 0.97, H * 0.97, D * 0.025, a.color);
    box('display', W * 0.12, H * 0.78, 0, W * 0.35, H * 0.08, D * 0.015, '#26333e');
    box('handle', W * 0.2, H * 0.65, 0, W * 0.6, H * 0.025, D * 0.015, '#63717c');
  }
  return { parts: [applianceBox(a)], visual, minY: 0, state: {} };
}
