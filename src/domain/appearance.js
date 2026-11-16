/** Visual finishes only. IDs never replace manufacturing material names or grain settings. */
export const finishes = Object.freeze(
  [
    {
      id: 'oak-natural',
      name: 'بلوط طبيعي',
      kind: 'wood',
      base: '#c9a77b',
      dark: '#795735',
      seed: 31,
      contrast: 0.34,
    },
    {
      id: 'oak-honey',
      name: 'بلوط عسلي',
      kind: 'wood',
      base: '#b88b55',
      dark: '#694326',
      seed: 47,
      contrast: 0.38,
    },
    {
      id: 'walnut',
      name: 'جوز بني',
      kind: 'wood',
      base: '#946c4f',
      dark: '#42291e',
      seed: 71,
      contrast: 0.43,
    },
    {
      id: 'walnut-dark',
      name: 'جوز داكن',
      kind: 'wood',
      base: '#674c3a',
      dark: '#291d17',
      seed: 83,
      contrast: 0.4,
    },
    {
      id: 'smoked-oak',
      name: 'بلوط رمادي',
      kind: 'wood',
      base: '#a09583',
      dark: '#554d43',
      seed: 97,
      contrast: 0.34,
    },
    {
      id: 'ash-white',
      name: 'خشب عاجي بعروق',
      kind: 'wood',
      base: '#e0d9c7',
      dark: '#a39479',
      seed: 113,
      contrast: 0.24,
    },
    { id: 'solid-white', name: 'أبيض سادة', kind: 'solid', base: '#f5f4f0' },
    { id: 'solid-ivory', name: 'عاجي سادة', kind: 'solid', base: '#e8dfcc' },
    { id: 'solid-brown', name: 'بني سادة', kind: 'solid', base: '#735039' },
    { id: 'solid-greige', name: 'جريج سادة', kind: 'solid', base: '#aaa296' },
    { id: 'solid-graphite', name: 'رمادي غامق سادة', kind: 'solid', base: '#51565b' },
    { id: 'solid-black', name: 'أسود سادة', kind: 'solid', base: '#2d2e30' },
  ].map(Object.freeze),
);
export const finishById = (id) => finishes.find((f) => f.id === id);
export function validateAppearance(a) {
  if (
    !a ||
    typeof a !== 'object' ||
    Array.isArray(a) ||
    a.version !== 1 ||
    !finishById(a.body) ||
    !finishById(a.front) ||
    !Number.isFinite(a.grainScale) ||
    a.grainScale < 0.5 ||
    a.grainScale > 2 ||
    Object.keys(a).some((k) => !['version', 'body', 'front', 'grainScale'].includes(k))
  )
    throw Error('إعدادات خامات العرض غير صالحة.');
  return { ...a };
}
export function appearanceForFinish(finish = 'wood') {
  const id =
    { wood: 'oak-natural', white: 'solid-white', gray: 'solid-greige', dark: 'solid-brown' }[
      finish
    ] || 'oak-natural';
  return { version: 1, body: id, front: id, grainScale: 1 };
}
export function appearanceOf(state) {
  if (state.materialSet)
    return {
      version: 1,
      body: state.materialSet.body.finishId,
      front: state.materialSet.front.finishId,
      grainScale: state.appearance?.grainScale ?? 1,
    };
  return state.appearance
    ? validateAppearance(state.appearance)
    : appearanceForFinish(state.finish);
}
