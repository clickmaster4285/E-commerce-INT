const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Coupon = require("../models/Coupon");

function makeCoupon(type, value) {
  return new Coupon({
    storeId: new mongoose.Types.ObjectId(),
    code: "SAVE10",
    name: "Test coupon",
    type,
    value,
    startDate: new Date(),
    endDate: new Date(Date.now() + 86400000),
    createdBy: new mongoose.Types.ObjectId(),
  });
}

test("coupon model only accepts percentage type", async () => {
  await makeCoupon("percentage", 10).validate();
  await assert.rejects(makeCoupon("fixed", 10).validate(), (error) => Boolean(error.errors.type));
});

test("coupon model requires a percentage greater than 0 and at most 100", async () => {
  await assert.rejects(makeCoupon("percentage", 0).validate(), (error) => Boolean(error.errors.value));
  await assert.rejects(makeCoupon("percentage", 100.01).validate(), (error) => Boolean(error.errors.value));
  await makeCoupon("percentage", 100).validate();
});
