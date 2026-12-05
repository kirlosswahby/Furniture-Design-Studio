/** A new envelope prevents older clients silently losing 2D pattern constraints. */
export const hasNestingFeatures = (projects) =>
  Array.isArray(projects) &&
  projects.some((p) =>
    p.orders?.some(
      (o) =>
        o.settings?.workshopPolicy === 2 ||
        o.settings?.facadeMatch === true ||
        o.settings?.manualLayoutLocked !== undefined ||
        o.parts?.some((r) => r.facadeMatch),
    ),
  );
