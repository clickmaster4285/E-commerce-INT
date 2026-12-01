const tenantMulter = require("../utils/tenantMulter");
const AppError = require("../utils/AppError");

const MAX_BYTES = Number(process.env.BULK_IMPORT_MAX_MB || 10) * 1024 * 1024;
const ALLOWED = {
  ".csv": ["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain", "application/octet-stream"],
  ".xlsx": [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/octet-stream",
  ],
};

const upload = tenantMulter({
  storage: tenantMulter.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    const extension = String(file.originalname || "").match(/\.[^.]+$/)?.[0]?.toLowerCase() || "";
    const allowedMimes = ALLOWED[extension];
    const mimeOk = !file.mimetype || !allowedMimes || allowedMimes.includes(file.mimetype);
    if (!allowedMimes || !mimeOk) {
      return cb(new AppError("Only CSV and XLSX files are allowed.", { status: 400, code: "INVALID_FILE_TYPE" }));
    }
    return cb(null, true);
  },
});

module.exports = {
  bulkFileUpload: upload.single("file"),
  MAX_BYTES,
  ALLOWED_EXTENSIONS: Object.keys(ALLOWED),
};
