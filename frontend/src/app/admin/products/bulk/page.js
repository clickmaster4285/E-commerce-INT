"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "@/i18n/LanguageProvider";
import { bulkProductApi } from "@/apis/admin/bulkProductApi";
import { categoryApi } from "@/apis/admin/categoryApi";
import { brandApi } from "@/apis/admin/brandApi";
import {
  Button,
  Card,
  TableFooter,
  TableHead,
  TableScroll,
  Td,
  Th,
  Tr,
} from "@/components/admin/ui";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";

const PAGE_SIZE = 50;
const REQUIRED_FIELDS = new Set(["name", "category", "brand", "sku", "variant_title", "selling_price", "quantity"]);
const NUMERIC_FIELDS = new Set([
  "selling_price",
  "cost_price",
  "compare_at_price",
  "quantity",
  "tax",
  "weight",
]);
const INTEGER_FIELDS = new Set(["quantity"]);

const BASE_COLUMNS = [
  { key: "name", labelKey: "table.productName", width: "w-[280px]", required: true },
  { key: "category", labelKey: "table.category", width: "w-[180px]", required: true },
  { key: "brand", labelKey: "table.brand", width: "w-[160px]", required: true },
  { key: "description", labelKey: "table.description", width: "w-[280px]" },
  { key: "sku", labelKey: "table.sku", width: "w-[190px]", required: true },
  { key: "variant_title", labelKey: "table.variantName", width: "w-[190px]", required: true },
  { key: "variant_description", labelKey: "table.variantDescription", width: "w-[280px]" },
  { key: "selling_price", labelKey: "table.price", width: "w-[130px]", required: true },
  { key: "quantity", labelKey: "table.stock", width: "w-[120px]", required: true },
];
const BASE_KEYS = new Set(BASE_COLUMNS.map((column) => column.key));

const cellInputClass =
  "h-9 w-full rounded-md border bg-input px-2 text-[12px] text-fg outline-none transition placeholder:text-fg-muted/70 focus-visible:ring-2 focus-visible:ring-accent";
const normalCellBorder = "border-line";
const errorCellBorder = "border-danger bg-danger-soft/20";

const errMessage = (error, fallback) =>
  error?.userMessage || error?.response?.data?.message || fallback;

const looksLikeId = (value) => /^[a-f\d]{24}$/i.test(String(value || "").trim());

function PreviewFallback() {
  return (
    <div className="flex min-h-[240px] items-center justify-center gap-2 text-[13px] text-fg-muted">
      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
      <span>Loading…</span>
    </div>
  );
}

export default function BulkProductsPage() {
  return (
    <Suspense fallback={<PreviewFallback />}>
      <BulkProductsView />
    </Suspense>
  );
}

function BulkProductsView() {
  const { t: __t } = useTranslation();
  const t = (key, params) => __t(`admin.bulkProducts.${key}`, params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const jobId = searchParams.get("job") || "";
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [importStarted, setImportStarted] = useState(false);
  const [result, setResult] = useState(null);
  const [manualBusy, setManualBusy] = useState(false);

  const draftRef = useRef({});
  const savingRef = useRef(false);
  const flushRef = useRef(() => {});
  const failedSignatureRef = useRef("");
  const resultHandledRef = useRef(false);
  const rowRefs = useRef({});
  const pendingFocusRef = useRef(null);
  const pendingErrorRowRef = useRef(null);

  useEffect(() => {
    if (!jobId) router.replace("/admin/products");
  }, [jobId, router]);

  const jobQuery = useQuery({
    queryKey: ["bulk-preview-job", jobId],
    queryFn: () => bulkProductApi.getJob(jobId),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      if (!importStarted) return false;
      const status = query.state.data?.job?.status;
      return !status || ["pending", "processing"].includes(status) ? 1200 : false;
    },
  });
  const previewJob = jobQuery.data?.job || null;

  const rowsQuery = useQuery({
    queryKey: ["bulk-preview-rows", jobId, filter, page],
    queryFn: () =>
      bulkProductApi.getJobRows(jobId, {
        filter,
        page,
        limit: PAGE_SIZE,
        sort: "row",
        order: "asc",
      }),
    enabled: Boolean(jobId),
    refetchOnWindowFocus: false,
  });

  const categoriesQuery = useQuery({
    queryKey: ["category-options"],
    queryFn: () => categoryApi.getOptions(),
    enabled: Boolean(jobId),
    retry: false,
  });
  const brandsQuery = useQuery({
    queryKey: ["brand-options"],
    queryFn: () => brandApi.getOptions({ limit: 200 }),
    enabled: Boolean(jobId),
    retry: false,
  });

  const categoryOptions = categoriesQuery.data || [];
  const brandOptions = brandsQuery.data || [];
  const fieldDefinitions = useMemo(() => rowsQuery.data?.fieldDefinitions || [], [rowsQuery.data]);
  const rowItems = useMemo(() => rowsQuery.data?.items || [], [rowsQuery.data]);
  const summary = rowsQuery.data?.summary || {};
  const errorSummary = useMemo(() => rowsQuery.data?.errorSummary || [], [rowsQuery.data]);
  const pagination = rowsQuery.data?.pagination || { page: 1, pages: 1, total: 0 };
  const totalRows = summary.totalRows ?? pagination.total ?? 0;
  const validRows = summary.validRows ?? 0;
  const invalidRows = summary.invalidRows ?? 0;
  const manualRows = previewJob?.manualRows || [];

  const fieldLabelFor = useCallback(
    (key) => {
      const base = BASE_COLUMNS.find((column) => column.key === key);
      if (base) return t(base.labelKey);
      return fieldDefinitions.find((field) => field.key === key)?.label || key;
    },
    [fieldDefinitions, t]
  );

  useEffect(() => {
    if (pendingErrorRowRef.current !== null) {
      const target = rowItems.find((item) => Number(item.row) === pendingErrorRowRef.current);
      const element = target ? rowRefs.current[target.row] : null;
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        pendingErrorRowRef.current = null;
      }
    }
    if (pendingFocusRef.current) {
      const target = rowItems.find((item) => item.manualId === pendingFocusRef.current);
      const element = target ? rowRefs.current[target.row] : null;
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        element.querySelector("input")?.focus({ preventScroll: true });
        pendingFocusRef.current = null;
      }
    }
  }, [rowItems]);

  const tableColumns = useMemo(() => {
    const extras = errorSummary
      .filter((item) => item.field && !BASE_KEYS.has(item.field) && item.field !== "import")
      .map((item) => ({
        key: item.field,
        label: item.label || fieldLabelFor(item.field),
        width: "w-[140px]",
        numeric: NUMERIC_FIELDS.has(item.field),
        integer: INTEGER_FIELDS.has(item.field),
      }));
    return [...BASE_COLUMNS, ...extras];
  }, [errorSummary, fieldLabelFor]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    if (!previewJob) return;
    if (["processing", "completed", "completed_with_errors", "failed"].includes(previewJob.status)) {
      setImportStarted(true);
    }
  }, [previewJob]);

  useEffect(() => {
    if (!importStarted || !previewJob || resultHandledRef.current) return;
    if (["completed", "completed_with_errors", "failed"].includes(previewJob.status)) {
      resultHandledRef.current = true;
      setResult(previewJob);
      if (previewJob.status !== "failed") {
        queryClient.invalidateQueries({ queryKey: ["products"] });
      }
    }
  }, [importStarted, previewJob, queryClient]);

  const flushDraft = useCallback(async () => {
    if (!jobId || savingRef.current) return false;
    const snapshot = draftRef.current || {};
    if (!Object.keys(snapshot).length) return true;

    savingRef.current = true;
    setSaving(true);
    try {
      await bulkProductApi.saveCorrections(jobId, snapshot);
      await queryClient.invalidateQueries({ queryKey: ["bulk-preview-rows", jobId] });

      const current = draftRef.current || {};
      const remaining = {};
      Object.entries(current).forEach(([rowKey, fields]) => {
        const rest = {};
        Object.entries(fields || {}).forEach(([field, value]) => {
          if (snapshot[rowKey]?.[field] !== value) rest[field] = value;
        });
        if (Object.keys(rest).length) remaining[rowKey] = rest;
      });
      draftRef.current = remaining;
      setDraft(remaining);
      return true;
    } catch (error) {
      failedSignatureRef.current = JSON.stringify(snapshot);
      toast.error(errMessage(error, t("error.failed")));
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [jobId, queryClient, t]);

  useEffect(() => {
    flushRef.current = flushDraft;
  }, [flushDraft]);

  useEffect(() => {
    if (!jobId || saving) return;
    if (!Object.keys(draft).length) return;
    if (failedSignatureRef.current && failedSignatureRef.current === JSON.stringify(draft)) return;
    const timer = setTimeout(() => {
      void flushRef.current();
    }, 700);
    return () => clearTimeout(timer);
  }, [draft, jobId, saving]);

  const valueOf = (row, key) => {
    const draftRow = draft[row.manualId ? `manual:${row.manualId}` : String(row.row)];
    if (draftRow && draftRow[key] !== undefined) return String(draftRow[key] ?? "");

    let value = row.rawValues?.[key];
    if (value === undefined || value === null || String(value).trim() === "") {
      const resolved = row.values?.[key];
      if (resolved !== undefined && resolved !== null) value = resolved;
    }
    if ((key === "category" || key === "brand") && looksLikeId(value)) {
      const options = key === "category" ? categoryOptions : brandOptions;
      const match = options.find((item) => String(item._id || item.value) === String(value));
      if (match) return match.name || match.label || "";
    }
    if (Array.isArray(value)) return value.join("|");
    return value === undefined || value === null ? "" : String(value);
  };

  const localErrorFor = (key, value) => {
    const text = String(value ?? "").trim();
    if (REQUIRED_FIELDS.has(key)) {
      if (!text) return t("validation.fieldRequired", { field: fieldLabelFor(key) });
    }
    if (key === "selling_price" || key === "cost_price" || key === "compare_at_price" || key === "weight") {
      if (text) {
        const number = Number(text.replace(/,/g, ""));
        if (!Number.isFinite(number) || number < 0) return t("validation.numberInvalid");
      }
    }
    if (key === "quantity" && text) {
      const number = Number(text);
      if (!Number.isFinite(number) || !Number.isInteger(number) || number < 0) {
        return t("validation.stockInvalid");
      }
    }
    if (key === "tax" && text) {
      const number = Number(text);
      if (!Number.isFinite(number) || number < 0 || number > 100) return t("validation.numberInvalid");
    }
    if (key === "image_url" && text && !/^https?:\/\//i.test(text)) return t("validation.urlInvalid");
    return null;
  };

  const cellErrorOf = (row, key) => {
    const draftRow = draft[row.manualId ? `manual:${row.manualId}` : String(row.row)];
    const edited = draftRow && draftRow[key] !== undefined;
    if (edited) return localErrorFor(key, valueOf(row, key));
    const serverError = (row.rowErrors || []).find((error) => error.field === key);
    return serverError?.message || null;
  };

  const rowIssueCount = (row) => {
    const draftRow = draft[row.manualId ? `manual:${row.manualId}` : String(row.row)];
    return (row.rowErrors || []).filter((error) => {
      if (draftRow && draftRow[error.field] !== undefined && !localErrorFor(error.field, valueOf(row, error.field))) {
        return false;
      }
      return true;
    }).length;
  };

  const setCell = (row, key, value) => {
    const rowKey = row.manualId ? `manual:${row.manualId}` : String(row.row);
    failedSignatureRef.current = "";
    setDraft((previous) => ({
      ...previous,
      [rowKey]: { ...(previous[rowKey] || {}), [key]: value },
    }));
  };

  const addManualProduct = async () => {
    if (manualBusy || importStarted) return;
    setManualBusy(true);
    try {
      if (draftRef.current && Object.keys(draftRef.current).length) {
        const saved = await flushRef.current();
        if (!saved) return;
      }
      const id = globalThis.crypto?.randomUUID?.() || `manual-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const values = Object.fromEntries(BASE_COLUMNS.map((column) => [column.key, ""]));
      const response = await bulkProductApi.saveCorrections(jobId, {
        __manualRows: [...manualRows, { id, values }],
      });
      pendingFocusRef.current = id;
      queryClient.setQueryData(["bulk-preview-job", jobId], (current) => ({
        ...current,
        job: response.job,
      }));
      const nextTotal = response.summary?.totalRows || totalRows + 1;
      setFilter("all");
      setPage(Math.max(1, Math.ceil(nextTotal / PAGE_SIZE)));
      await queryClient.invalidateQueries({ queryKey: ["bulk-preview-rows", jobId] });
    } catch (error) {
      toast.error(errMessage(error, t("error.failed")));
    } finally {
      setManualBusy(false);
    }
  };

  const removeManualProduct = async (manualId) => {
    if (manualBusy || saving) return;
    setManualBusy(true);
    try {
      const response = await bulkProductApi.saveCorrections(jobId, {
        __manualRows: manualRows.filter((item) => item.id !== manualId),
      });
      const rowKey = `manual:${manualId}`;
      const nextDraft = { ...draftRef.current };
      delete nextDraft[rowKey];
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      queryClient.setQueryData(["bulk-preview-job", jobId], (current) => ({ ...current, job: response.job }));
      const pages = Math.max(1, Math.ceil((response.summary?.totalRows || 0) / PAGE_SIZE));
      if (page > pages) setPage(pages);
      await queryClient.invalidateQueries({ queryKey: ["bulk-preview-rows", jobId] });
    } catch (error) {
      toast.error(errMessage(error, t("error.failed")));
    } finally {
      setManualBusy(false);
    }
  };

  const jumpToErrorRow = (reference) => {
    setFilter("errors");
    setPage(reference.page);
    const current = rowItems.find((item) => Number(item.row) === reference.row);
    const element = current ? rowRefs.current[current.row] : null;
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
    } else {
      pendingErrorRowRef.current = reference.row;
    }
  };

  const dirty = Object.keys(draft).length > 0;
  const canImport =
    Boolean(jobId) &&
    !dirty &&
    !saving &&
    !importStarted &&
    invalidRows === 0 &&
    validRows > 0;

  const confirmMutation = useMutation({
    mutationFn: () =>
      bulkProductApi.confirmImport({
        jobId,
        importMode: "create_update",
        matchField: "sku",
      }),
    onMutate: () => {
      resultHandledRef.current = false;
    },
    onSuccess: () => {
      setImportStarted(true);
      queryClient.invalidateQueries({ queryKey: ["bulk-preview-job", jobId] });
    },
    onError: (error) => {
      toast.error(errMessage(error, t("error.failed")));
    },
  });

  const startImport = () => {
    if (!canImport || confirmMutation.isPending) return;
    setResult(null);
    confirmMutation.mutate();
  };

  const finish = () => {
    setResult(null);
    router.push("/admin/products");
  };

  const renderEditor = (row, column) => {
    const key = column.key;
    const value = valueOf(row, key);
    const error = cellErrorOf(row, key);
    const className = `${cellInputClass} ${error ? errorCellBorder : normalCellBorder}`;
    const onChange = (event) => setCell(row, key, event.target.value);

    let control;
    if (key === "category" || key === "brand") {
      control = (
        <input
          type="text"
          className={className}
          value={value}
          onChange={onChange}
          list={key === "category" ? "bulk-category-options" : "bulk-brand-options"}
          aria-invalid={Boolean(error)}
          aria-label={fieldLabelFor(key)}
        />
      );
    } else if (key === "status") {
      control = (
        <select
          className={className}
          value={value.toLowerCase() === "inactive" ? "inactive" : value ? "active" : ""}
          onChange={onChange}
          aria-invalid={Boolean(error)}
          aria-label={fieldLabelFor(key)}
        >
          <option value="">—</option>
          <option value="active">{t("corrections.active")}</option>
          <option value="inactive">{t("corrections.inactive")}</option>
        </select>
      );
    } else if (INTEGER_FIELDS.has(key) || column.integer) {
      control = (
        <input
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          className={className}
          value={value}
          onChange={onChange}
          aria-invalid={Boolean(error)}
          aria-label={fieldLabelFor(key)}
        />
      );
    } else if (NUMERIC_FIELDS.has(key) || column.numeric) {
      control = (
        <input
          type="number"
          min="0"
          step="any"
          inputMode="decimal"
          className={className}
          value={value}
          onChange={onChange}
          aria-invalid={Boolean(error)}
          aria-label={fieldLabelFor(key)}
        />
      );
    } else {
      control = (
        <input
          type="text"
          className={className}
          value={value}
          onChange={onChange}
          aria-invalid={Boolean(error)}
          aria-label={fieldLabelFor(key)}
          title={value || undefined}
        />
      );
    }

    return (
      <div className="min-w-0">
        {control}
        {error ? (
          <p className="mt-1 truncate text-[10px] leading-3 text-danger-text" title={error}>
            {error}
          </p>
        ) : null}
      </div>
    );
  };

  const resultImported = (result?.successCount || 0) + (result?.updatedCount || 0);
  const resultFailed = result?.failedCount || 0;
  const resultSkipped = result?.skippedCount || 0;
  const resultOk = result?.status === "completed";
  const resultPartial = result?.status === "completed_with_errors";
  const progress = Math.max(0, Math.min(100, Number(previewJob?.progress) || 0));
  const statusLabel = (previewJob?.status || "pending").replace(/_/g, " ");

  if (!jobId) {
    return <PreviewFallback />;
  }

  return (
    <div className="space-y-4 sm:-mt-2 sm:mb-4">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-2 text-[12px] text-fg-muted transition hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ArrowLeft size={14} className="rtl:rotate-180" aria-hidden="true" />
            {t("preview.backToProducts")}
          </Link>
          <Link
            href="/admin/products/bulk/history"
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-fg-muted transition hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <History size={14} aria-hidden="true" />
            {t("import.historyLink")}
          </Link>
        </div>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <FileSpreadsheet size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold leading-7 tracking-tight text-fg">
              {t("preview.pageTitle")}
            </h1>
            <p className="mt-0.5 text-[13px] leading-5 text-fg-muted">
              {t("preview.pageDescription")}
            </p>
            {previewJob?.fileName ? (
              <p className="mt-1 truncate text-[12px] text-fg-muted" title={previewJob.fileName}>
                {previewJob.fileName} · {totalRows} {t("preview.productsLabel")}
              </p>
            ) : null}
          </div>
        </div>
      </header>

      <Card className="overflow-hidden rounded-xl shadow-sm">
        <div className="flex flex-col gap-4 border-b border-line px-5 py-4 sm:px-6">
          {invalidRows > 0 ? (
            <div className="rounded-lg border border-danger/30 bg-danger-soft/50 px-4 py-3">
              <p className="flex items-center gap-2 text-[13px] font-semibold text-danger-text">
                <AlertTriangle size={15} className="shrink-0" aria-hidden="true" />
                {t("preview.errorSummaryTitle", { rows: invalidRows })}
              </p>
              <p className="mt-0.5 text-[12px] text-fg-muted">{t("preview.errorSummaryHint")}</p>
              {errorSummary.length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {errorSummary.map((item) => (
                    <div
                      key={item.field}
                      className="inline-flex max-w-full flex-col gap-1 rounded-lg border border-danger/20 bg-card px-2.5 py-1.5 text-[11px] font-medium text-danger-text"
                    >
                      <span>
                        {item.label || fieldLabelFor(item.field)}
                        <span className="ms-1 tabular-nums opacity-80">· {item.count}</span>
                      </span>
                      {item.rows?.length ? (
                        <span className="flex flex-wrap items-center gap-x-2 border-t border-danger/15 pt-1 text-[10px] font-normal text-danger-text/80">
                          {item.rows.slice(0, 3).map((reference) => (
                            <button
                              key={reference.row}
                              type="button"
                              onClick={() => jumpToErrorRow(reference)}
                              className="rounded-sm underline decoration-danger/40 underline-offset-2 hover:text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                            >
                              {t("preview.rowReference", { row: reference.displayNumber ?? reference.row })}
                            </button>
                          ))}
                          {item.rows.length > 3 ? <span>+{item.rows.length - 3}</span> : null}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : validRows > 0 ? (
            <p className="flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft/40 px-4 py-3 text-[13px] font-medium text-success">
              <CheckCircle2 size={15} className="shrink-0" aria-hidden="true" />
              {t("preview.allValid")}
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {[
              { label: t("confirm.newProducts"), count: summary.newProducts || 0, tone: "text-accent" },
              { label: t("confirm.toUpdate"), count: summary.productsToUpdate || 0, tone: "text-warning" },
              { label: t("confirm.invalidProductsSummary"), count: invalidRows, tone: "text-danger-text" },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-line bg-card px-3 py-2">
                <p className="text-[11px] text-fg-muted">{item.label}</p>
                <p className={`mt-0.5 text-[18px] font-semibold tabular-nums ${item.tone}`}>{item.count}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("preview.filterLabel")}>
              {[
                { key: "all", label: t("preview.filterAll"), count: totalRows },
                { key: "errors", label: t("preview.filterErrors"), count: invalidRows },
              ].map((item) => {
                const active = filter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setFilter(item.key);
                      setPage(1);
                    }}
                    aria-pressed={active}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      active
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-line bg-card text-fg-secondary hover:bg-row-hover"
                    }`}
                  >
                    {item.label}
                    <span className="inline-flex h-[18px] min-w-[20px] items-center justify-center rounded-full bg-subtle px-1.5 text-[10px] tabular-nums text-fg-muted">
                      {item.count || 0}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3 sm:gap-4">
              <div className="flex items-center gap-2 text-[12px] text-fg-muted" aria-live="polite">
                {saving || manualBusy ? (
                  <>
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                    {t("preview.validating")}
                  </>
                ) : dirty ? (
                  <>{t("preview.pendingChanges")}</>
                ) : (
                  <>{t("preview.validCount", { valid: validRows, total: totalRows })}</>
                )}
              </div>
              <Button
                variant="secondary"
                icon={Plus}
                className="h-9 border-accent/30 text-accent hover:bg-accent-soft/60"
                disabled={manualBusy || saving || importStarted}
                onClick={addManualProduct}
              >
                {t("preview.addProduct")}
              </Button>
            </div>
          </div>
        </div>

        <datalist id="bulk-category-options">
          {categoryOptions.map((item) => {
            const id = item._id || item.value;
            return <option key={id} value={item.name || item.label || ""} />;
          })}
        </datalist>
        <datalist id="bulk-brand-options">
          {brandOptions.map((item) => {
            const id = item._id || item.value;
            return <option key={id} value={item.name || item.label || ""} />;
          })}
        </datalist>

        {rowsQuery.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-[13px] text-fg-muted">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            {t("corrections.loading")}
          </div>
        ) : rowsQuery.isError ? (
          <div className="px-5 py-12 text-center">
            <p className="text-[13px] font-semibold text-danger-text">{t("error.failed")}</p>
            <Button variant="secondary" className="mt-3 h-9" onClick={() => rowsQuery.refetch()}>
              {t("action.refresh")}
            </Button>
          </div>
        ) : rowItems.length ? (
          <TableScroll>
            <table className="w-full min-w-[2000px] table-fixed border-collapse [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_th]:normal-case [&_th]:tracking-normal">
              <TableHead>
                <Th className="!w-[56px] !px-3 !py-3 normal-case tracking-normal">{t("table.row")}</Th>
                <Th className="!w-[150px] !px-3 !py-3 normal-case tracking-normal">{t("table.status")}</Th>
                {tableColumns.map((column) => (
                  <Th key={column.key} className={`${column.width} !px-3 !py-3 whitespace-normal normal-case tracking-normal`}>
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <span className="truncate">{column.labelKey ? t(column.labelKey) : column.label}</span>
                      {column.required ? (
                        <span className="text-danger-text" aria-hidden="true">
                          *
                        </span>
                      ) : null}
                    </span>
                  </Th>
                ))}
              </TableHead>
              <tbody>
                {rowItems.map((row) => {
                  const issues = rowIssueCount(row);
                  return (
                    <Tr
                      key={row.manualId || row.row}
                      className="!h-auto align-top [&>td]:!px-3 [&>td]:!py-3"
                      rowRef={(element) => { rowRefs.current[row.row] = element; }}
                    >
                      <Td className="align-top">
                        <span
                          className={`inline-flex h-9 items-center gap-1 text-[12px] tabular-nums ${
                            issues ? "font-semibold text-danger-text" : "text-fg-muted"
                          }`}
                          title={issues ? t("preview.rowIssues", { count: issues }) : undefined}
                        >
                          {issues ? <AlertTriangle size={12} aria-hidden="true" /> : null}
                          {row.displayNumber}
                        </span>
                        {row.manual ? (
                          <button
                            type="button"
                            aria-label={t("preview.removeProduct")}
                            title={t("preview.removeProduct")}
                            onClick={() => removeManualProduct(row.manualId)}
                            disabled={manualBusy || saving || importStarted}
                            className="ms-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-fg-muted transition hover:bg-danger-soft hover:text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        ) : null}
                      </Td>
                      <Td className="align-top">
                        <div className="flex min-h-9 flex-wrap items-center gap-1.5">
                          <span className={`inline-flex min-h-7 items-center rounded-md px-2 text-[11px] font-semibold ${
                            row.existing ? "bg-warning-soft text-warning" : "bg-accent-soft text-accent"
                          }`}>
                            {t(row.existing ? "preview.statusAlreadyExists" : "preview.statusNewProduct")}
                          </span>
                          {issues > 0 ? (
                            <span className="inline-flex min-h-7 items-center rounded-md bg-danger-soft/60 px-2 text-[11px] font-semibold text-danger-text">
                              {t("preview.statusInvalid")}
                            </span>
                          ) : null}
                        </div>
                      </Td>
                      {tableColumns.map((column) => (
                        <Td key={column.key} className="align-top">
                          {renderEditor(row, column)}
                        </Td>
                      ))}
                    </Tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>
        ) : (
          <div className="px-5 py-12 text-center">
            <p className="text-[13px] font-semibold text-fg">
              {filter === "errors" ? t("preview.noErrorRows") : t("corrections.empty")}
            </p>
            <p className="mt-1 text-[12px] text-fg-muted">{t("corrections.emptyHint")}</p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="text-[12px] text-fg-muted">
              {t("preview.showing", { shown: rowItems.length, total: pagination.total || 0 })}
            </p>
            {invalidRows > 0 ? (
              <p className="mt-0.5 text-[11px] text-danger-text">{t("preview.importBlocked")}</p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pagination.pages > 1 ? (
              <TableFooter
                showingLabel={`${pagination.total || 0} ${t("corrections.rowsLabel")}`}
                page={pagination.page || 1}
                pages={pagination.pages || 1}
                onPage={setPage}
                prevLabel={t("result.previous")}
                nextLabel={t("result.next")}
              />
            ) : null}
            <Button
              className="h-9 min-w-[140px]"
              disabled={!canImport || confirmMutation.isPending}
              onClick={startImport}
            >
              {confirmMutation.isPending ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : null}
              {t("preview.importButton")}
            </Button>
          </div>
        </div>
      </Card>

      {importStarted && !result ? (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-xl border border-line bg-card p-6 text-center shadow-xl">
            <Loader2 size={28} className="mx-auto animate-spin text-accent" aria-hidden="true" />
            <h2 className="mt-3 text-[16px] font-semibold text-fg">{t("importing.title")}</h2>
            <p className="mt-1 text-[12px] text-fg-muted">{t("importing.hint")}</p>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              className="mt-4 h-2 overflow-hidden rounded-full bg-subtle"
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-fg-muted">
              <span className="capitalize">{statusLabel}</span>
              <span className="tabular-nums">{progress}%</span>
            </div>
          </div>
        </div>
      ) : null}

      {result ? (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-line bg-card p-5 shadow-xl">
            <div className="flex flex-col items-center text-center">
              <span
                className={`flex h-13 w-13 items-center justify-center rounded-full border ${
                  resultOk
                    ? "border-success bg-success-soft text-success"
                    : resultPartial
                      ? "border-warning bg-warning-soft text-warning"
                      : "border-danger bg-danger-soft text-danger"
                }`}
              >
                {resultOk ? (
                  <CheckCircle2 size={26} aria-hidden="true" />
                ) : (
                  <AlertTriangle size={24} aria-hidden="true" />
                )}
              </span>
              <h2 className="mt-3 text-[18px] font-semibold text-fg">
                {resultOk
                  ? t("result.successTitle")
                  : resultPartial
                    ? t("result.partialTitle")
                    : t("result.failedTitle")}
              </h2>
              <p className="mt-1 text-[12px] text-fg-muted">
                {t("result.summary", {
                  created: result.successCount || 0,
                  updated: result.updatedCount || 0,
                })}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-line bg-input/50 px-3 py-2">
                <p className="text-[11px] text-fg-muted">{t("result.importedTotal")}</p>
                <p className="mt-0.5 text-[18px] font-semibold tabular-nums text-fg">{resultImported}</p>
              </div>
              <div className="rounded-lg border border-line bg-input/50 px-3 py-2">
                <p className="text-[11px] text-fg-muted">{t("result.created")}</p>
                <p className="mt-0.5 text-[18px] font-semibold tabular-nums text-fg">{result.successCount || 0}</p>
              </div>
              <div className="rounded-lg border border-line bg-input/50 px-3 py-2">
                <p className="text-[11px] text-fg-muted">{t("result.updated")}</p>
                <p className="mt-0.5 text-[18px] font-semibold tabular-nums text-fg">{result.updatedCount || 0}</p>
              </div>
              {resultFailed > 0 ? (
                <div className="rounded-lg border border-danger/30 bg-danger-soft/40 px-3 py-2">
                  <p className="text-[11px] text-danger-text">{t("result.failed")}</p>
                  <p className="mt-0.5 text-[18px] font-semibold tabular-nums text-danger-text">{resultFailed}</p>
                </div>
              ) : null}
              {resultSkipped > 0 ? (
                <div className="rounded-lg border border-warning/30 bg-warning-soft/40 px-3 py-2">
                  <p className="text-[11px] text-warning">{t("result.skipped")}</p>
                  <p className="mt-0.5 text-[18px] font-semibold tabular-nums text-warning">{resultSkipped}</p>
                </div>
              ) : null}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-1">
                {resultFailed > 0 || resultSkipped > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      bulkProductApi
                        .downloadErrorReport(result.id)
                        .catch(() => toast.error(t("error.failed")))
                    }
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium text-fg-muted transition hover:text-fg"
                  >
                    <Download size={13} aria-hidden="true" />
                    {t("result.downloadReport")}
                  </button>
                ) : null}
                <Link
                  href="/admin/products/bulk/history"
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium text-fg-muted transition hover:text-fg"
                >
                  <History size={13} aria-hidden="true" />
                  {t("result.viewHistory")}
                </Link>
              </div>
              <Button className="h-9 min-w-[92px]" onClick={finish}>
                {t("action.done")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
