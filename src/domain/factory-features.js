export const hasFactoryFeatures = (projects) =>
  Array.isArray(projects) &&
  projects.some((p) =>
    (p.orders || []).some((o) => o.costing !== undefined || o.revisionOf !== undefined),
  );
