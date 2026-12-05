import { userHttp } from "../axiosInstance";

export const couponApi = {
  validate: (data) => userHttp.post("/coupons/validate", data).then((res) => res.data?.data),
  available: () => userHttp.get("/coupons/storefront/available").then((res) => res.data?.data || []),
};
