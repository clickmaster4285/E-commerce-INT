const { register } = require("./queue");
const { processImportJob, processExportJob } = require("../services/bulkImportService");
const log = require("../utils/logger");

register("bulkImport", async ({ jobId }) => {
  try {
    await processImportJob(jobId);
  } catch (error) {
    log.error({ err: error, jobId }, "[bulkImport] worker error");
  }
});

register("bulkExport", async ({ jobId }) => {
  try {
    await processExportJob(jobId);
  } catch (error) {
    log.error({ err: error, jobId }, "[bulkExport] worker error");
  }
});
