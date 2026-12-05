/** Parent module key for each dependent child module. */
export const PLAN_MODULE_PARENTS = Object.freeze({
  featuredProducts: "products",
  reviews: "products",
  invoices: "quotes",
  storeEditor: "storeInfo",
  pages: "storeInfo",
});

const moduleIsEnabled = (modules, key) => modules?.[key]?.enabled !== false;

/** Turn off any saved child whose parent is disabled. */
export const normalizeModuleDependencies = (modules = {}) => {
  const normalized = { ...modules };
  for (const [child, parent] of Object.entries(PLAN_MODULE_PARENTS)) {
    if (!moduleIsEnabled(normalized, parent) && moduleIsEnabled(normalized, child)) {
      normalized[child] = { ...(normalized[child] || {}), enabled: false };
    }
  }
  return normalized;
};

/** Apply a selection and cascade parent disables through all dependent children. */
export const updateModuleDependencies = (modules, keys, enabled) => {
  const next = { ...modules };
  const selected = new Set(keys);
  const setModule = (key, value, visiting = new Set()) => {
    if (visiting.has(key)) return;
    const branch = new Set(visiting).add(key);

    if (value) {
      const parent = PLAN_MODULE_PARENTS[key];
      if (parent && !moduleIsEnabled(next, parent)) {
        if (!selected.has(parent)) return;
        setModule(parent, true, branch);
      }
      next[key] = { ...(next[key] || {}), enabled: true };
      return;
    }

    next[key] = { ...(next[key] || {}), enabled: false };
    for (const [child, parent] of Object.entries(PLAN_MODULE_PARENTS)) {
      if (parent === key) setModule(child, false, branch);
    }
  };

  for (const key of keys) setModule(key, enabled);
  return normalizeModuleDependencies(next);
};
