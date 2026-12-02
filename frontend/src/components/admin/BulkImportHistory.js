"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { Loader2, RefreshCw, Search } from "lucide-react";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-input px-3 text-[13px] text-fg outline-none transition focus-visible:ring-2 focus-visible:ring-accent";

const statusTone = (status) => {
  if (status === "completed") return "success";
  if (status === "completed_with_errors") return "warning";
  if (status === "failed") return "danger";
  if (status === "processing") return "info";
  return "muted";
};

const getHistoryResult = (item, t) => {
  const imported = (Number(item.successCount) || 0) + (Number(item.updatedCount) || 0);
  const unsuccessful = (Number(item.failedCount) || 0) + (Number(item.skippedCount) || 0);

  if (item.operationType === "export") {
    if (item.status === "completed") return t("history.resultExported");
    if (item.status === "completed_with_errors" && !item.successCount) {
      return item.message || t("history.resultNoMatches");
    }
    if (item.status === "failed") return item.message || t("history.resultExportFailed");
    return t(item.status === "processing" ? "history.resultExporting" : "history.resultQueued");
  }

  if (item.status === "completed") return t("history.resultImported", { count: imported });
  if (item.status === "completed_with_errors") {
    return t("history.resultPartial", { successful: imported, failed: unsuccessful });
  }
  if (item.status === "failed") return item.message || t("history.resultImportFailed");
  return t(item.status === "processing" ? "history.resultImporting" : "history.resultQueued");
};

export default function BulkImportHistory() {
  const { t: __t, locale } = useTranslation();
  const t = (key, params) => __t(`admin.bulkProducts.${key}`, params);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [operationType, setOperationType] = useState("");
  const [status, setStatus] = useState("");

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
          {["draft", "pending", "processing", "completed", "completed_with_errors", "failed"].map((value) => (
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
          <table className="w-full min-w-[900px] border-collapse [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10">
            <TableHead>
              <Th>{t("history.file")}</Th>
              <Th>{t("history.type")}</Th>
              <Th className="w-20">{t("history.total")}</Th>
              <Th className="w-24">{t("history.success")}</Th>
              <Th className="w-20">{t("history.failed")}</Th>
              <Th className="min-w-[220px]">{t("history.result")}</Th>
              <Th>{t("history.status")}</Th>
              <Th className="min-w-[170px]">{t("history.date")}</Th>
            </TableHead>
            <tbody>
              {items.map((item) => (
                <Tr key={item.id}>
                  <Td className="max-w-[200px] truncate py-2.5 text-[12px] font-medium" title={item.fileName || "—"}>{item.fileName || "—"}</Td>
                  <Td className="whitespace-nowrap py-2.5 text-[12px]">{t(`tab.${item.operationType}`)}</Td>
                  <Td className="w-20 py-2.5 text-[12px] tabular-nums">{item.totalRows || 0}</Td>
                  <Td className="w-24 py-2.5 text-[12px] tabular-nums">
                    {(item.successCount || 0) + (item.updatedCount || 0)}
                  </Td>
                  <Td className="w-20 py-2.5 text-[12px] tabular-nums">{(item.failedCount || 0) + (item.skippedCount || 0)}</Td>
                  <Td className="max-w-[280px] whitespace-normal py-2.5 text-[12px] leading-4 text-fg-secondary">{getHistoryResult(item, t)}</Td>
                  <Td className="py-2.5">
                    <StatusBadge tone={statusTone(item.status)}>
                      {t(`status.${item.status}`)}
                    </StatusBadge>
                  </Td>
                  <Td className="whitespace-nowrap py-2.5 text-[12px] text-fg-secondary">{item.created_at ? new Date(item.created_at).toLocaleString(locale) : "—"}</Td>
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

    </Card>
  );
}
