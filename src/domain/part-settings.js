import { validateMachining, validateJoint } from './machining.js';
import { validateWood, validateAccessory } from './material-catalog.js';
const keys = [
  'materialName',
  'grain',
  'edges',
  'excludeFromCut',
  'shelfType',
  'woodRef',
  'legRef',
  'machining',
  'joint',
  'hinge',
];
/** Only manufacturing metadata may override resolved parts; geometry remains in the layout. */
export function validatePartSettings(p) {
  if (p?.hinge !== undefined && !['left', 'right'].includes(p.hinge))
    throw Error('اتجاه مفصلة غير صالح.');
  if (p?.machining !== undefined) validateMachining(p.machining);
  if (p?.joint !== undefined) {
    validateJoint(p.joint);
    if (p.joint?.accessoryRef) validateAccessory(p.joint.accessoryRef);
  }
  if (p?.legRef && p?.woodRef) throw Error('القطعة لا تجمع خشبًا وإكسسوارًا جاهزًا.');
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    Object.keys(p).some((k) => !keys.includes(k))
  )
    throw Error('إعداد قطعة غير معروف.');
  if (
    p.materialName !== undefined &&
    (typeof p.materialName !== 'string' || !p.materialName.trim() || p.materialName.length > 120)
  )
    throw Error('اسم خامة غير صالح.');
  if (p.legRef !== undefined && p.legRef !== null) {
    validateAccessory(p.legRef);
    if (p.legRef.kind !== 'leg') throw Error('هذه القطعة تقبل رجلًا جاهزة فقط.');
  }
  if (p.woodRef !== undefined && p.woodRef !== null) validateWood(p.woodRef);
  if (p.grain !== undefined && !['L', 'W', 'free'].includes(p.grain))
    throw Error('اتجاه عروق غير صالح.');
  if (p.excludeFromCut !== undefined && typeof p.excludeFromCut !== 'boolean')
    throw Error('اختيار القص غير صالح.');
  if (p.shelfType !== undefined && !['fixed', 'adjustable'].includes(p.shelfType))
    throw Error('نوع الرف غير صالح.');
  if (
    p.edges !== undefined &&
    (!p.edges ||
      typeof p.edges !== 'object' ||
      Array.isArray(p.edges) ||
      Object.entries(p.edges).some(
        ([k, v]) => !['top', 'bottom', 'left', 'right'].includes(k) || typeof v !== 'boolean',
      ))
  )
    throw Error('حواف القطعة غير صالحة.');
}
