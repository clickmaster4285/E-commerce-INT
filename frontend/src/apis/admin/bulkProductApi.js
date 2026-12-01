import adminHttp from "../axiosInstance";

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const buildForm = (file, settings = {}) => {
  const form = new FormData();
  form.append("file", file);
  if (settings.mapping) form.append("mapping", JSON.stringify(settings.mapping));
  if (settings.importMode) form.append("importMode", settings.importMode);
  if (settings.matchField) form.append("matchField", settings.matchField);
  return form;
};

export const bulkProductApi = {
  downloadTemplate: async (format = "csv") => {
    const response = await adminHttp.get("/products/bulk/template", {
      params: { format },
      responseType: "blob",
    });
    downloadBlob(response.data, `product-import-template.${format}`);
  },

  preview: (file, settings = {}) =>
    adminHttp.post("/products/bulk/preview", buildForm(file, settings)).then((response) => response.data),

  startImport: (file, settings = {}) =>
    adminHttp.post("/products/bulk/import", buildForm(file, settings)).then((response) => response.data),

  confirmImport: (payload) =>
    adminHttp.post("/products/bulk/confirm", payload).then((response) => response.data),

  saveCorrections: (id, corrections) =>
    adminHttp.post(`/products/bulk/jobs/${id}/correct`, { corrections }).then((response) => response.data),

  getJobRows: (id, params = {}) =>
    adminHttp.get(`/products/bulk/jobs/${id}/rows`, { params }).then((response) => response.data),

  getJobErrors: (id, params = {}) =>
    adminHttp.get(`/products/bulk/jobs/${id}/errors`, { params }).then((response) => response.data),

  getJob: (id) => adminHttp.get(`/products/bulk/jobs/${id}`).then((response) => response.data),

  exportProducts: (params) =>
    adminHttp.get("/products/bulk/export", { params }).then((response) => response.data),

  history: (params) => adminHttp.get("/products/bulk/history", { params }).then((response) => response.data),

  historyDetail: (id) => adminHttp.get(`/products/bulk/history/${id}`).then((response) => response.data),

  downloadErrorReport: async (id) => {
    const response = await adminHttp.get(`/products/bulk/history/${id}/errors`, { responseType: "blob" });
    downloadBlob(response.data, `import-errors-${id}.csv`);
  },

  downloadFile: async (id, kind = "export") => {
    const response = await adminHttp.get(`/products/bulk/history/${id}/file`, {
      params: { kind },
      responseType: "blob",
    });
    downloadBlob(response.data, `${kind}-${id}`);
  },
};

export default bulkProductApi;
