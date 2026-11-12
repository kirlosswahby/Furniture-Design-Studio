import { escapeHtml } from './html.js';
export function drawSideSection(svg, state, parts, selected, onSelect) {
  const minY = Math.min(0, ...parts.map((p) => p.y)),
    maxY = Math.max(state.H, ...parts.map((p) => p.y + p.h)),
    minZ = Math.min(0, ...parts.map((p) => p.z)),
    maxZ = Math.max(state.D, ...parts.map((p) => p.z + p.d)),
    scale = Math.min(330 / (maxZ - minZ), 220 / (maxY - minY));
  svg.setAttribute('viewBox', `0 0 400 280`);
  svg.innerHTML =
    parts
      .map(
        (p) =>
          `<rect data-side-part="${escapeHtml(p.id)}" x="${35 + (p.z - minZ) * scale}" y="${20 + (maxY - p.y - p.h) * scale}" width="${p.d * scale}" height="${p.h * scale}" fill="${p.id === selected ? '#bfdbfe' : '#e1c69d'}" fill-opacity=".18" stroke="${p.id === selected ? '#2563eb' : '#947349'}" stroke-width="${p.id === selected ? 2 : 0.7}"/>`,
      )
      .join('') +
    `<text x="200" y="265" text-anchor="middle" font-size="11">عمق الجسم ${state.D} مم · ارتفاع الجسم ${state.H} مم</text>`;
  svg
    .querySelectorAll('[data-side-part]')
    .forEach((e) => (e.onclick = () => onSelect(e.dataset.sidePart)));
}
