const test = require("node:test");
const assert = require("node:assert/strict");
const { validatePlanModuleDependencies } = require("../utils/planModuleDependencies");

test("accepts an enabled child when its parent is enabled", () => {
  assert.equal(validatePlanModuleDependencies({
    products: { enabled: true },
    featuredProducts: { enabled: true },
  }), null);
});

test("rejects an enabled child when its parent is disabled", () => {
  assert.equal(validatePlanModuleDependencies({
    products: { enabled: false },
    featuredProducts: { enabled: true },
  }), "featuredProducts cannot be enabled unless products is enabled.");
});

test("allows a child to stay disabled when its parent is disabled", () => {
  assert.equal(validatePlanModuleDependencies({
    products: { enabled: false },
    featuredProducts: { enabled: false },
  }), null);
});
