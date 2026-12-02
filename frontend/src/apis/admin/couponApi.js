import adminHttp from "../axiosInstance";

export const couponApi = {
  list: (params = {}) => adminHttp.get("/coupons", { params }).then((res) => res.data),
  details: (id) => adminHttp.get(`/coupons/${id}`).then((res) => res.data?.data),
  create: (data) => adminHttp.post("/coupons", data).then((res) => res.data?.data),
  update: (id, data) => adminHttp.patch(`/coupons/${id}`, data).then((res) => res.data?.data),
  setStatus: (id, isActive) => adminHttp.patch(`/coupons/${id}/status`, { isActive }).then((res) => res.data?.data),
  archive: (id) => adminHttp.delete(`/coupons/${id}`).then((res) => res.data?.data),
  redemptions: (id) => adminHttp.get(`/coupons/${id}/redemptions`).then((res) => res.data?.data || []),
  analytics: () => adminHttp.get("/coupons/analytics").then((res) => res.data?.data || []),
  targetOptions: (type, search = "") => adminHttp.get("/coupons/options/targets", { params: { type, search, limit: 100 } }).then((res) => res.data?.data || []),
};
