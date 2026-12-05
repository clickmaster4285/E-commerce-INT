const express = require("express");
const router = express.Router();
const auth = require("../middleware/authMiddleware");
const { checkPermission } = require("../middleware/checkPermission");
const c = require("../controllers/couponController");

router.get("/storefront/available", c.available);
router.post("/validate", auth.requireUser, c.validate);
router.post("/", auth.requireAdmin, checkPermission("discounts"), c.create);
router.get("/", auth.requireAdmin, checkPermission("discounts"), c.list);
router.get("/options/targets", auth.requireAdmin, checkPermission("discounts"), c.targetOptions);
router.get("/:id", auth.requireAdmin, checkPermission("discounts"), c.details);
router.patch("/:id/status", auth.requireAdmin, checkPermission("discounts"), c.setStatus);
router.patch("/:id", auth.requireAdmin, checkPermission("discounts"), c.update);
router.delete("/:id", auth.requireAdmin, checkPermission("discounts"), c.archive);
module.exports = router;
