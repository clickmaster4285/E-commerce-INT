const express = require("express");
const requireAdmin = require("../middleware/authMiddleware").requireAdmin;
const { checkPermission } = require("../middleware/checkPermission");
const { bulkFileUpload } = require("../middleware/bulkFileUpload");
const controller = require("../controllers/bulkProductController");

const router = express.Router();
router.use(requireAdmin);
router.use(checkPermission("products"));

router.get("/template", controller.getTemplate);
router.post("/preview", bulkFileUpload, controller.preview);
router.post("/import", bulkFileUpload, controller.startImport);
router.post("/confirm", controller.confirmImport);
router.post("/jobs/:id/correct", controller.saveCorrections);
router.get("/jobs/:id/errors", controller.getJobErrors);
router.get("/jobs/:id/rows", controller.getJobRows);
router.get("/export", controller.exportProducts);
router.post("/export", controller.exportProducts);
router.get("/history", controller.history);
router.get("/history/:id/errors", controller.downloadErrorReport);
router.get("/history/:id/file", controller.downloadJobFile);
router.get("/history/:id", controller.historyDetail);
router.get("/jobs/:id", controller.getJob);

module.exports = router;
