export {
  validateOrderCuts,
  allowedOrientations,
  validateSheetPlan,
  replayCuts,
  validateCutTree,
} from './nesting-contract.js';
export { makeGuillotineCandidate } from './nesting-legacy.js';
export { planMetrics, comparePlans } from './nesting-packer.js';
export { searchNesting, runNesting } from './nesting-search.js';
import { runNesting } from './nesting-search.js';
export function nestOrder(rows, settings) {
  return runNesting(rows, settings, { fast: settings.quality !== 'advanced' }).layouts;
}
