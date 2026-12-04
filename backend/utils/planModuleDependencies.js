const PLAN_MODULE_PARENTS = Object.freeze({
  featuredProducts: "products",
  reviews: "products",
  invoices: "quotes",
  storeEditor: "storeInfo",
  pages: "storeInfo",
});

const validatePlanModuleDependencies = (modules = {}) => {
  for (const [child, parent] of Object.entries(PLAN_MODULE_PARENTS)) {
    if (modules[child]?.enabled === true && modules[parent]?.enabled === false) {
      return `${child} cannot be enabled unless ${parent} is enabled.`;
    }
  }
  return null;
};

module.exports = { PLAN_MODULE_PARENTS, validatePlanModuleDependencies };
