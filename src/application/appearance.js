import { validateAppearance } from '../domain/appearance.js';
/** A visual edit changes no board, material, quantity or grain field. */
export function withAppearance(input, appearance, legacyFinish) {
  const s = structuredClone(input);
  s.appearance = validateAppearance(appearance);
  if (legacyFinish !== undefined) s.finish = legacyFinish;
  if (s.sourceDocument) {
    s.sourceDocument.model.appearance = { ...s.appearance };
    if (legacyFinish !== undefined) s.sourceDocument.model.finish = legacyFinish;
  }
  return s;
}
