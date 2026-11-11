import { validateDesignData, normalizeDesign } from '../domain/design.js';
/** Prepare and validate entirely before the active editor/session is replaced. */
export function prepareDocumentOpen(
  data,
  { id = null, name = '', projectId = null, unitCode = null } = {},
) {
  return {
    document: normalizeDesign(validateDesignData(data)),
    identity: { id, name, projectId, unitCode },
  };
}
