"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "@/i18n/LanguageProvider";
import { bulkProductApi } from "@/apis/admin/bulkProductApi";
import {
  Button,
  Card,
  StatusBadge,
  TableFooter,
  TableHead,
  TableScroll,
  Td,
  Th,
  Tr,
} from "@/components/admin/ui";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  Upload,
  X,
} from "lucide-react";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-input px-3 text-[13px] text-fg outline-none transition focus-visible:ring-2 focus-visible:ring-accent";

const statusTone = (status) => {
  if (status === "completed") return "success";
  if (status === "completed_with_errors") return "warning";
  if (status === "failed") return "danger";
  if (status === "processing") return "info";
  return "muted";
};

const errMessage = (error, fallback) =>
  error?.userMessage || error?.response?.data?.message || fallback;

export default function BulkImportHistory() {
  const { t: __t, locale } = useTranslation();
  const t = (key, params) => __t(`admin.bulkProducts.${key}`, params);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [operationType, setOperationType] = useState("");
  const [status, setStatus] = useState("");
  const [detail, setDetail] = useState(null);

  const query = useQuery({
    queryKey: ["bulk-history", page, search, operationType, status],
    queryFn: () => bulkProductApi.history({ page, limit: 20, search, operationType, status }),
  });
  const items = query.data?.items || [];
  const pagination = query.data?.pagination || { page: 1, pages: 1, total: 0 };

  return (
    <Card className="overflow-hidden rounded-xl shadow-sm">
      <div className="flex flex-wrap gap-3 border-b border-line p-4 sm:p-5">
        <div className="relative min-w-[220px] flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-muted"
            aria-hidden="true"
          />
          <input
            className={`${inputClass} ps-9`}
            placeholder={t("export.search")}
            aria-label={t("export.search")}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          className={`${inputClass} max-w-[180px]`}
          value={operationType}
          onChange={(event) => {
            setOperationType(event.target.value);
            setPage(1);
          }}
          aria-label={t("history.type")}
        >
          <option value="">{t("export.all")}</option>
          <option value="import">{t("tab.import")}</option>
          <option value="export">{t("tab.export")}</option>
        </select>
        <select
          className={`${inputClass} max-w-[200px]`}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          aria-label={t("history.status")}
        >
          <option value="">{t("export.all")}</option>
          {["pending", "processing", "completed", "completed_with_errors", "failed"].map((value) => (
            <option key={value} value={value}>
              {t(`status.${value}`)}
            </option>
          ))}
        </select>
        <Button variant="secondary" icon={RefreshCw} onClick={() => query.refetch()}>
          {t("action.refresh")}
        </Button>
      </div>

      {query.isLoading ? (
        <div className="flex items-center gap-2 px-6 py-6 text-[13px] text-fg-muted">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          {t("corrections.loading")}
        </div>
      ) : null}
      {!query.isLoading && !items.length ? (
        <p className="px-6 py-10 text-center text-[13px] text-fg-muted">{t("history.empty")}</p>
      ) : null}

      {items.length ? (
        <TableScroll>
          <table className="w-full min-w-[980px] border-collapse [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10">
            <TableHead>
              <Th>{t("history.file")}</Th>
              <Th>{t("history.type")}</Th>
              <Th>{t("history.mode")}</Th>
              <Th>{t("history.total")}</Th>
              <Th>{t("history.success")}</Th>
              <Th>{t("history.failed")}</Th>
              <Th>{t("history.status")}</Th>
              <Th>{t("history.date")}</Th>
              <Th>{t("history.actions")}</Th>
            </TableHead>
            <tbody>
              {items.map((item) => (
                <Tr key={item.id}>
                  <Td className="max-w-[220px] truncate font-medium">{item.fileName || "—"}</Td>
                  <Td>{t(`tab.${item.operationType}`)}</Td>
                  <Td>{item.operationType === "import" ? t("settings.createUpdate") : "—"}</Td>
                  <Td className="tabular-nums">{item.totalRows || 0}</Td>
                  <Td className="tabular-nums">
                    {(item.successCount || 0) + (item.updatedCount || 0)}
                  </Td>
                  <Td className="tabular-nums">{item.failedCount || 0}</Td>
                  <Td>
                    <StatusBadge tone={statusTone(item.status)}>
                      {t(`status.${item.status}`)}
                    </StatusBadge>
                  </Td>
                  <Td>{item.created_at ? new Date(item.created_at).toLocaleString(locale) : "—"}</Td>
                  <Td>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setDetail(item)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition hover:bg-row-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        aria-label={t("history.details")}
                      >
                        <FileText size={15} aria-hidden="true" />
                      </button>
                      {item.hasErrorReport ? (
                        <button
                          type="button"
                          onClick={() =>
                            bulkProductApi
                              .downloadErrorReport(item.id)
                              .catch((error) => toast.error(errMessage(error, t("error.failed"))))
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition hover:bg-row-hover"
                          aria-label={t("history.errorReport")}
                        >
                          <Download size={15} aria-hidden="true" />
                        </button>
                      ) : null}
                      {item.hasOriginal ? (
                        <button
                          type="button"
                          onClick={() =>
                            bulkProductApi
                              .downloadFile(item.id, "original")
                              .catch((error) => toast.error(errMessage(error, t("error.failed"))))
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition hover:bg-row-hover"
                          aria-label={t("history.original")}
                        >
                          <Upload size={15} aria-hidden="true" />
                        </button>
                      ) : null}
                      {item.hasExport ? (
                        <button
                          type="button"
                          onClick={() =>
                            bulkProductApi
                              .downloadFile(item.id, "export")
                              .catch((error) => toast.error(errMessage(error, t("error.failed"))))
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition hover:bg-row-hover"
                          aria-label={t("history.exported")}
                        >
                          <FileSpreadsheet size={15} aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      ) : null}

      {items.length ? (
        <TableFooter
          showingLabel={`${pagination.total} ${t("corrections.rowsLabel")}`}
          page={pagination.page}
          pages={pagination.pages}
          onPage={setPage}
          prevLabel={t("result.previous")}
          nextLabel={t("result.next")}
        />
      ) : null}

      {detail ? (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4"
          style={{ backgroundColor: "var(--sidebar-overlay)" }}
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-line bg-card p-5 shadow-lg">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold text-fg">{detail.fileName}</h2>
                <p className="mt-1 text-[12px] text-fg-muted">
                  {detail.created_at ? new Date(detail.created_at).toLocaleString(locale) : "—"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted hover:bg-row-hover"
                aria-label={t("action.cancel")}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["history.total", detail.totalRows],
                ["history.success", (detail.successCount || 0) + (detail.updatedCount || 0)],
                ["history.failed", detail.failedCount],
                ["result.skipped", detail.skippedCount],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-input p-3">
                  <p className="text-[12px] text-fg-muted">{t(label)}</p>
                  <p className="text-[18px] font-semibold tabular-nums text-fg">{value || 0}</p>
                </div>
              ))}
            </div>
            {detail.rowErrors?.length ? (
              <ul className="mt-4 max-h-52 space-y-1 overflow-y-auto rounded-lg bg-danger-soft p-3 text-[12px] text-fg">
                {detail.rowErrors.map((error, index) => (
                  <li key={index}>
                    #{error.row} · {error.field}: {error.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
