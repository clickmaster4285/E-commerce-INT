"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "@/i18n/LanguageProvider";
import { bulkProductApi } from "@/apis/admin/bulkProductApi";
import { categoryApi } from "@/apis/admin/categoryApi";
import { brandApi } from "@/apis/admin/brandApi";
import {
  Button,
  Card,
  PageHeader,
  StatusBadge,
  TableFooter,
  TableHead,
  TableScroll,
  Td,
  Th,
  Tr,
} from "@/components/admin/ui";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Info,
  Loader2,
  PlusCircle,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  Wrench,
  X,
} from "lucide-react";

const EXPORT_COLUMNS = [
  "name", "sku", "selling_price", "cost_price", "quantity", "category",
  "brand", "description", "status", "tax", "tags", "created_at",
];

const TABS = [
  { key: "import", icon: Upload },
  { key: "export", icon: FileSpreadsheet },
  { key: "history", icon: History },
];

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-input px-3 text-[13px] text-fg outline-none transition focus-visible:ring-2 focus-visible:ring-accent";
const labelClass = "mb-1.5 block text-[12px] font-semibold text-fg-secondary";

const formatBytes = (bytes = 0) => {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
};

const statusTone = (status) => {
  if (status === "completed") return "success";
  if (status === "completed_with_errors") return "warning";
  if (status === "failed") return "danger";
  if (status === "processing") return "info";
  return "muted";
};

const errMessage = (error, fallback) => error?.userMessage || error?.response?.data?.message || fallback;

const cellInputClass =
  "h-9 w-full rounded-lg border border-line bg-input px-3 text-[13px] text-fg outline-none transition focus-visible:ring-2 focus-visible:ring-accent";
const NUMERIC_FIELDS = new Set(["selling_price", "cost_price", "compare_at_price", "quantity", "tax", "weight"]);
const INTEGER_FIELDS = new Set(["quantity"]);

export default function BulkProductsPage() {
  const { t: __t, locale } = useTranslation();
  const t = (key, params) => __t(`admin.bulkProducts.${key}`, params);
  const [tab, setTab] = useState("import");

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("title")}
        description={t("description")}
        backHref="/admin/products"
        backLabel={__t("admin.productDetail.page.backToProducts")}
        icon={FileSpreadsheet}
      />

      <div role="tablist" className="flex flex-wrap gap-2 rounded-xl border border-line bg-card p-2">
        {TABS.map(({ key, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`flex h-9 items-center gap-2 rounded-lg px-4 text-[13px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              tab === key ? "bg-accent text-accent-fg" : "text-fg-secondary hover:bg-row-hover hover:text-fg"
            }`}
          >
            <Icon size={16} aria-hidden="true" />
            {t(`tab.${key}`)}
          </button>
        ))}
      </div>

      {tab === "import" ? <ImportPanel t={t} /> : null}
      {tab === "export" ? <ExportPanel t={t} /> : null}
      {tab === "history" ? <HistoryPanel t={t} /> : null}
    </div>
  );
}

function Stepper({ t, step }) {
  const steps = ["upload", "preview", "confirm", "result"];
  return (
    <ol className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
      {steps.map((key, index) => {
        const number = index + 1;
        const active = step === number;
        const done = step > number;
        return (
          <li key={key} className="flex items-center gap-2">
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${
                active || done ? "bg-accent text-accent-fg" : "bg-subtle text-fg-muted"
              }`}
            >
              {done ? <CheckCircle2 size={14} aria-hidden="true" /> : number}
            </span>
            <span className={`text-[12px] ${active ? "font-semibold text-fg" : "text-fg-muted"}`}>{t(`step.${key}`)}</span>
            {index < steps.length - 1 ? <span className="ms-2 h-px w-4 bg-line sm:w-8" aria-hidden="true" /> : null}
          </li>
        );
      })}
    </ol>
  );
}

function NewBadge({ label }) {
  return (
    <span className="ms-1.5 rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
      {label}
    </span>
  );
}

function ImportPanel({ t }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState(1);
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [importMode, setImportMode] = useState("create_update");
  const [preview, setPreview] = useState(null);
  const [jobId, setJobId] = useState(null);
  const [localError, setLocalError] = useState("");
  const invalidatedRef = useRef(false);
  const [rowsFilter, setRowsFilter] = useState("errors");
  const [rowsSearch, setRowsSearch] = useState("");
  const [rowsPage, setRowsPage] = useState(1);
  const [rowsSort, setRowsSort] = useState("row");
  const [rowsOrder, setRowsOrder] = useState("asc");
  const [rowsLimit, setRowsLimit] = useState(20);
  const [draft, setDraft] = useState({});
  const [expanded, setExpanded] = useState(() => new Set());
  const [selected, setSelected] = useState(() => new Set());
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkBrand, setBulkBrand] = useState("");

  // Filter/page/sort badalne par purani expanded rows collapse ho jayein taake
  // table hamesha compact rahe.
  useEffect(() => {
    setExpanded(new Set());
  }, [rowsFilter, rowsSearch, rowsPage, rowsSort, rowsOrder, rowsLimit]);

  const previewJobId = preview?.job?.id || null;

  const jobQuery = useQuery({
    queryKey: ["bulk-job", jobId],
    queryFn: () => bulkProductApi.getJob(jobId),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.job?.status;
      return !status || ["pending", "processing"].includes(status) ? 1500 : false;
    },
  });
  const currentJob = jobQuery.data?.job || null;

  const rowsQuery = useQuery({
    queryKey: ["bulk-rows", previewJobId, rowsFilter, rowsSearch, rowsPage, rowsSort, rowsOrder, rowsLimit],
    queryFn: () => bulkProductApi.getJobRows(previewJobId, {
      filter: rowsFilter,
      search: rowsSearch,
      page: rowsPage,
      limit: rowsLimit,
      sort: rowsSort,
      order: rowsOrder,
    }),
    enabled: step === 2 && Boolean(previewJobId),
  });
  const categories = useQuery({ queryKey: ["category-options"], queryFn: () => categoryApi.getOptions(), retry: false, enabled: step === 2 });
  const brands = useQuery({ queryKey: ["brand-options"], queryFn: () => brandApi.getOptions({ limit: 200 }), retry: false, enabled: step === 2 });

  const previewMutation = useMutation({
    mutationFn: ({ selected: selectedFile, settings }) => bulkProductApi.preview(selectedFile, settings),
    onSuccess: (data) => {
      setPreview(data);
      setStep(2);
      setLocalError("");
      setDraft({});
      setExpanded(new Set());
      setSelected(new Set());
      setRowsFilter("errors");
      setRowsSearch("");
      setRowsPage(1);
      setRowsSort("row");
      setRowsOrder("asc");
      setRowsLimit(20);
      setBulkCategory("");
      setBulkBrand("");
    },
    onError: (error) => toast.error(errMessage(error, t("error.failed"))),
  });

  const confirmMutation = useMutation({
    mutationFn: (payload) => bulkProductApi.confirmImport(payload),
    onSuccess: (data) => {
      setJobId(data.jobId);
      setStep(3);
      toast.success(t("confirm.start"));
    },
    onError: (error) => toast.error(errMessage(error, t("error.failed"))),
  });

  const saveMutation = useMutation({
    mutationFn: () => bulkProductApi.saveCorrections(previewJobId, draft),
    onSuccess: (data) => {
      setDraft({});
      setSelected(new Set());
      setExpanded(new Set());
      if (data?.summary || data?.job) {
        setPreview((previous) => (previous
          ? {
              ...previous,
              job: data.job || previous.job,
              summary: data.summary || previous.summary,
              missingColumns: data.missingColumns || previous.missingColumns,
              autoCreateSummary: data.autoCreateSummary || previous.autoCreateSummary,
            }
          : previous));
      }
      toast.success(t("corrections.saved"));
      queryClient.invalidateQueries({ queryKey: ["bulk-rows", previewJobId] });
    },
    onError: (error) => toast.error(errMessage(error, t("error.failed"))),
  });

  useEffect(() => {
    if (currentJob && ["completed", "completed_with_errors", "failed"].includes(currentJob.status) && !invalidatedRef.current) {
      invalidatedRef.current = true;
      queryClient.invalidateQueries({ queryKey: ["products"] });
      setStep(4);
    }
  }, [currentJob, queryClient]);

  const pickFile = (selected) => {
    setLocalError("");
    if (!selected) return;
    const extension = selected.name.split(".").pop()?.toLowerCase();
    if (!["csv", "xlsx"].includes(extension)) {
      setLocalError(t("upload.invalidType"));
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setLocalError(t("upload.tooLarge"));
      return;
    }
    setFile(selected);
    setPreview(null);
    setJobId(null);
    invalidatedRef.current = false;
    setStep(1);
  };

  const reset = () => {
    setFile(null);
    setPreview(null);
    setJobId(null);
    setLocalError("");
    setDraft({});
    setExpanded(new Set());
    setSelected(new Set());
    setRowsFilter("errors");
    setRowsSearch("");
    setRowsPage(1);
    setRowsSort("row");
    setRowsOrder("asc");
    setRowsLimit(20);
    setBulkCategory("");
    setBulkBrand("");
    invalidatedRef.current = false;
    setStep(1);
  };

  const fieldDefinitions = useMemo(
    () => preview?.fieldDefinitions || rowsQuery.data?.fieldDefinitions || [],
    [preview, rowsQuery.data]
  );
  const fieldLabel = (key) => fieldDefinitions.find((field) => field.key === key)?.label || key;
  const missingColumns = rowsQuery.data?.missingColumns || preview?.missingColumns || [];
  const autoCreateSummary = rowsQuery.data?.autoCreateSummary || preview?.autoCreateSummary || {};
  const unmatchedColumns = preview?.unmatchedColumns || [];
  const duplicateColumns = preview?.duplicateColumns || [];
  const summary = preview?.summary || {};
  const rowItems = useMemo(() => rowsQuery.data?.items || [], [rowsQuery.data]);
  const rowPagination = rowsQuery.data?.pagination || { page: 1, pages: 1, total: 0 };
  const liveSummary = rowsQuery.data?.summary || summary;
  const dirty = Object.keys(draft).length > 0;
  const dirtyCount = Object.keys(draft).length;
  const busy = previewMutation.isPending || confirmMutation.isPending || saveMutation.isPending || rowsQuery.isFetching;
  const jobProcessed = Boolean(currentJob) && ["processing", "completed", "completed_with_errors"].includes(currentJob.status);
  const canConfirm = Boolean(previewJobId) && (liveSummary.validRows || 0) > 0 && !busy && !dirty && !jobProcessed;
  const categoryOptions = categories.data || [];
  const brandOptions = brands.data || [];
  const modeLabel = t(`settings.${importMode === "create_only" ? "createOnly" : importMode === "update_only" ? "updateOnly" : "createUpdate"}`);
  const needsFix = liveSummary.invalidRows || 0;
  const totalErrors = liveSummary.totalErrors || 0;
  const newCategoryCount = autoCreateSummary.categories || 0;
  const newBrandCount = autoCreateSummary.brands || 0;

  const setCorrection = (rowNumber, key, value) => {
    setDraft((previous) => ({
      ...previous,
      [String(rowNumber)]: { ...(previous[String(rowNumber)] || {}), [key]: value },
    }));
  };

  const toggleExpanded = (rowNumber) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
  };

  const cancelRow = (rowNumber) => {
    setDraft(prev => {
      const next = { ...prev };
      delete next[String(rowNumber)];
      return next;
    });
    setExpanded(prev => {
      const next = new Set(prev);
      next.delete(rowNumber);
      return next;
    });
  };

  // Sirf woh fields jin me error hai; valid fields ko expand panel me bhi nahi
  // dikhate taake non-technical user confuse na ho.
  const errorFieldsFor = (row) => {
    const keys = new Set((row.rowErrors || []).map((error) => error.field));
    const fields = fieldDefinitions.filter((field) => keys.has(field.key));
    keys.forEach((key) => {
      if (!fields.some((field) => field.key === key)) {
        fields.push({ key, label: fieldLabel(key), required: false, example: "" });
      }
    });
    return fields;
  };

  const errorsForField = (row, key) => (row.rowErrors || []).filter((error) => error.field === key);

  const editorValueOf = (row, key) => {
    const draftRow = draft[String(row.row)];
    let value = draftRow && draftRow[key] !== undefined ? draftRow[key] : row.rawValues?.[key];
    if (value === undefined || value === null) value = row.values?.[key] ?? "";
    // Purani corrections id store kar sakti hain; input me readable name dikhao.
    if ((key === "category" || key === "brand") && /^[a-f\d]{24}$/i.test(String(value))) {
      const options = key === "category" ? categoryOptions : brandOptions;
      const match = options.find((item) => String(item._id || item.value) === String(value));
      if (match) value = match.name || match.label || "";
    }
    return String(value ?? "");
  };

  const rawValueOf = (row, key) => {
    const draftRow = draft[String(row.row)];
    if (draftRow && draftRow[key] !== undefined) return String(draftRow[key]);
    const raw = row.rawValues?.[key];
    return raw === undefined || raw === null ? "" : String(raw);
  };

  const statusValueOf = (row) => {
    const value = editorValueOf(row, "status").toLowerCase();
    return ["active", "inactive"].includes(value) ? value : "";
  };

  // Compact table cell value: draft → original raw → resolved reference name.
  const displayTextOf = (row, key) => {
    const draftRow = draft[String(row.row)];
    if (draftRow && draftRow[key] !== undefined) return String(draftRow[key] ?? "");
    const raw = row.rawValues?.[key];
    if (raw !== undefined && raw !== null && String(raw).trim() !== "") return String(raw);
    if (key === "category" || key === "brand") {
      const id = row.values?.[`${key}_id`];
      if (id) {
        const options = key === "category" ? categoryOptions : brandOptions;
        const match = options.find((item) => String(item._id || item.value) === String(id));
        if (match) return match.name || match.label;
      }
    }
    const value = row.values?.[key];
    return value === undefined || value === null || value === "" ? "" : String(value);
  };

  const renderEditor = (row, field) => {
    if (field.key === "category" || field.key === "brand") {
      return (
        <input
          type="text"
          list={field.key === "category" ? "bulk-category-options" : "bulk-brand-options"}
          className={cellInputClass}
          placeholder={field.example || t("corrections.typeName")}
          value={editorValueOf(row, field.key)}
          onChange={(event) => setCorrection(row.row, field.key, event.target.value)}
        />
      );
    }
    if (field.key === "status") {
      return (
        <select className={cellInputClass} value={statusValueOf(row)} onChange={(event) => setCorrection(row.row, field.key, event.target.value)}>
          <option value="" disabled>{t("corrections.select")}</option>
          <option value="active">{t("corrections.active")}</option>
          <option value="inactive">{t("corrections.inactive")}</option>
        </select>
      );
    }
    if (NUMERIC_FIELDS.has(field.key)) {
      return (
        <input
          type="number"
          min="0"
          step={INTEGER_FIELDS.has(field.key) ? "1" : "any"}
          inputMode={INTEGER_FIELDS.has(field.key) ? "numeric" : "decimal"}
          className={cellInputClass}
          placeholder={field.example || ""}
          value={editorValueOf(row, field.key)}
          onChange={(event) => setCorrection(row.row, field.key, event.target.value)}
        />
      );
    }
    return (
      <input
        type={field.key === "image_url" ? "url" : "text"}
        className={cellInputClass}
        placeholder={field.example || ""}
        value={editorValueOf(row, field.key)}
        onChange={(event) => setCorrection(row.row, field.key, event.target.value)}
      />
    );
  };

  const rowStatus = (row) => {
    if (row.rowErrors?.length) return { tone: "danger", label: t("corrections.needsFix") };
    if (row.corrected) return { tone: "info", label: t("corrections.corrected") };
    return { tone: "success", label: t("corrections.valid") };
  };

  const allSelected = rowItems.length > 0 && rowItems.every((row) => selected.has(row.row));
  const toggleSelectAll = () => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (rowItems.every((row) => next.has(row.row))) rowItems.forEach((row) => next.delete(row.row));
      else rowItems.forEach((row) => next.add(row.row));
      return next;
    });
  };
  const toggleSelect = (rowNumber) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
  };

  // Bulk apply sirf un selected rows par jin me us field ka error hai; valid
  // values kabhi overwrite nahi hotin.
  const applyBulk = (fieldKey, value) => {
    const clean = String(value || "").trim();
    if (!clean) return;
    const targets = rowItems.filter((row) => selected.has(row.row) && row.rowErrors?.some((error) => error.field === fieldKey));
    if (!targets.length) {
      toast.info(t("corrections.noTargets"));
      return;
    }
    setDraft((previous) => {
      const next = { ...previous };
      targets.forEach((row) => {
        const rowKey = String(row.row);
        next[rowKey] = { ...(next[rowKey] || {}), [fieldKey]: clean };
      });
      return next;
    });
  };

  return (
    <Card>
      <Stepper t={t} step={step} />
      {localError ? <p className="px-5 pt-4 text-[12px] text-danger-text">{localError}</p> : null}

      {step === 1 ? (
        <div className="space-y-5 p-5">
          <div
            onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              pickFile(event.dataTransfer.files?.[0]);
            }}
            className={`flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 text-center transition ${
              dragActive ? "border-accent bg-accent-soft" : "border-line bg-input"
            }`}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-card text-fg-muted">
              <Upload size={20} aria-hidden="true" />
            </span>
            <p className="text-[13px] font-semibold text-fg">{t("upload.title")}</p>
            <p className="max-w-[52ch] text-[12px] text-fg-muted">{t("upload.hint")}</p>
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-semibold text-accent-fg focus-within:ring-2 focus-within:ring-accent">
              <input
                type="file"
                accept=".csv,.xlsx"
                className="hidden"
                onChange={(event) => pickFile(event.target.files?.[0])}
              />
              {t("upload.browse")}
            </label>
          </div>

          {file ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-card p-3">
              <div className="flex min-w-0 items-center gap-3">
                <FileSpreadsheet size={18} className="shrink-0 text-fg-muted" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-fg">{file.name}</p>
                  <p className="text-[12px] text-fg-muted">{formatBytes(file.size)} · {file.type || file.name.split(".").pop()}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => document.getElementById("bulk-replace-input")?.click()}>
                  {t("upload.change")}
                </Button>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-fg-muted transition hover:bg-danger-soft hover:text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  aria-label={t("upload.remove")}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
                <input
                  id="bulk-replace-input"
                  type="file"
                  accept=".csv,.xlsx"
                  className="hidden"
                  onChange={(event) => pickFile(event.target.files?.[0])}
                />
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-3 border-t border-line pt-4">
            <Button variant="secondary" icon={FileText} onClick={() => bulkProductApi.downloadTemplate("csv").catch((error) => toast.error(errMessage(error, t("error.failed"))))}>
              {t("upload.templateCsv")}
            </Button>
            <Button variant="secondary" icon={FileSpreadsheet} onClick={() => bulkProductApi.downloadTemplate("xlsx").catch((error) => toast.error(errMessage(error, t("error.failed"))))}>
              {t("upload.templateExcel")}
            </Button>
          </div>

          <div className="space-y-3 border-t border-line pt-4">
            <div>
              <label className={labelClass}>{t("settings.mode")}</label>
              <div className="grid gap-3 sm:grid-cols-3">
                {["create_only", "update_only", "create_update"].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setImportMode(mode)}
                    className={`rounded-lg border p-3 text-start text-[13px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      importMode === mode ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-fg-secondary hover:bg-row-hover"
                    }`}
                  >
                    {t(`settings.${mode === "create_only" ? "createOnly" : mode === "update_only" ? "updateOnly" : "createUpdate"}`)}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[12px] text-fg-muted">{t("settings.matchHint")}</p>
          </div>

          <div className="flex justify-end border-t border-line pt-4">
            <Button
              disabled={!file || previewMutation.isPending}
              onClick={() => file && previewMutation.mutate({ selected: file, settings: { importMode, matchField: "sku" } })}
            >
              {previewMutation.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
              {t("action.next")}
            </Button>
          </div>
        </div>
      ) : null}

      {step === 2 && preview ? (
        <div className="space-y-5 p-5">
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

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ["dashboard.total", liveSummary.totalRows],
              ["dashboard.valid", liveSummary.validRows],
              ["dashboard.needsFix", liveSummary.invalidRows],
              ["dashboard.totalErrors", liveSummary.totalErrors],
              ["dashboard.corrected", liveSummary.correctedRows],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-line bg-input p-3">
                <p className="text-[11px] uppercase tracking-wide text-fg-muted">{t(label)}</p>
                <p className="mt-1 text-[22px] font-semibold tabular-nums text-fg">{value ?? 0}</p>
              </div>
            ))}
          </div>

          {needsFix > 0 ? (
            <p className="text-[12px] text-fg-secondary">{t("dashboard.attention", { rows: needsFix, errors: totalErrors })}</p>
          ) : (
            <p className="flex items-center gap-1.5 text-[12px] text-success">
              <CheckCircle2 size={14} aria-hidden="true" />
              {t("dashboard.allGood")}
            </p>
          )}

          {missingColumns.length ? (
            <div className="flex gap-2 rounded-xl border border-warning-soft bg-warning-soft p-3 text-[12px] text-warning">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold">{t("validation.missingColumnsTitle")}</p>
                <ul className="mt-1 space-y-1">
                  {missingColumns.map((field) => (
                    <li key={field.key}>
                      <span className="font-semibold">{field.label}</span>
                      {" — "}
                      {t("validation.missingColumnRow", { count: field.affectedRows })}
                    </li>
                  ))}
                </ul>
                <p className="mt-1">{t("validation.missingColumnsHint")}</p>
              </div>
            </div>
          ) : null}

          {unmatchedColumns.length ? (
            <div className="flex gap-2 rounded-xl border border-line bg-input p-3 text-[12px] text-fg-secondary">
              <Info size={15} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold text-fg">{t("validation.unmatchedTitle")}</p>
                <p className="mt-1 break-words">{unmatchedColumns.join(", ")}</p>
                <p className="mt-1 text-fg-muted">{t("validation.unmatchedHint")}</p>
              </div>
            </div>
          ) : null}

          {duplicateColumns.length ? (
            <div className="flex gap-2 rounded-xl border border-line bg-input p-3 text-[12px] text-fg-secondary">
              <Info size={15} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold text-fg">{t("validation.duplicateTitle")}</p>
                <ul className="mt-1 space-y-0.5">
                  {duplicateColumns.map((item) => (
                    <li key={`${item.column}-${item.target}`}>{item.column} → {fieldLabel(item.target)} ({t("preview.duplicateFrom")}: {item.mappedFrom})</li>
                  ))}
                </ul>
                <p className="mt-1 text-fg-muted">{t("validation.duplicateHint")}</p>
              </div>
            </div>
          ) : null}

          {newCategoryCount || newBrandCount ? (
            <div className="flex gap-2 rounded-xl border border-line bg-input p-3 text-[12px] text-fg-secondary">
              <PlusCircle size={15} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold text-fg">{t("validation.autoCreateTitle")}</p>
                <p className="mt-1">{t("validation.autoCreateHint", { categories: newCategoryCount, brands: newBrandCount })}</p>
                {[...(autoCreateSummary.categoryNames || []), ...(autoCreateSummary.brandNames || [])].length ? (
                  <p className="mt-1 text-fg-muted">
                    {[...(autoCreateSummary.categoryNames || []), ...(autoCreateSummary.brandNames || [])].slice(0, 8).join(", ")}
                    {[...(autoCreateSummary.categoryNames || []), ...(autoCreateSummary.brandNames || [])].length > 8 ? "…" : ""}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-3 border-t border-line pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("corrections.filterLabel")}>
              {["errors", "valid", "corrected", "all"].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => { setRowsFilter(key); setRowsPage(1); }}
                  className={`h-8 rounded-lg px-3 text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    rowsFilter === key ? "bg-accent text-accent-fg" : "bg-input text-fg-secondary hover:bg-row-hover"
                  }`}
                >
                  {t(`corrections.filter.${key}`)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[170px] flex-1 sm:max-w-[260px]">
                <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
                <input
                  className={`${inputClass} ps-9`}
                  placeholder={t("corrections.search")}
                  value={rowsSearch}
                  onChange={(event) => { setRowsSearch(event.target.value); setRowsPage(1); }}
                />
              </div>
              <select
                className={`${inputClass} w-auto`}
                value={`${rowsSort}:${rowsOrder}`}
                onChange={(event) => {
                  const [sort, order] = event.target.value.split(":");
                  setRowsSort(sort);
                  setRowsOrder(order);
                  setRowsPage(1);
                }}
                aria-label={t("table.sort")}
              >
                <option value="row:asc">{t("table.rowAsc")}</option>
                <option value="row:desc">{t("table.rowDesc")}</option>
                <option value="status:asc">{t("table.statusAsc")}</option>
                <option value="status:desc">{t("table.statusDesc")}</option>
              </select>
              <select
                className={`${inputClass} w-auto`}
                value={rowsLimit}
                onChange={(event) => { setRowsLimit(Number(event.target.value)); setRowsPage(1); }}
                aria-label={t("table.rowsPerPage")}
              >
                {[20, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </div>
          </div>

          {selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-input p-3">
              <span className="text-[12px] font-semibold text-fg-secondary">{t("corrections.bulkTitle")}:</span>
              <input
                list="bulk-category-options"
                className={`${inputClass} max-w-[200px]`}
                placeholder={t("corrections.categoryNamePlaceholder")}
                value={bulkCategory}
                onChange={(event) => setBulkCategory(event.target.value)}
              />
              <Button variant="secondary" disabled={!bulkCategory.trim()} onClick={() => { applyBulk("category", bulkCategory); setBulkCategory(""); }}>
                {t("corrections.applyCategory")}
              </Button>
              <input
                list="bulk-brand-options"
                className={`${inputClass} max-w-[200px]`}
                placeholder={t("corrections.brandNamePlaceholder")}
                value={bulkBrand}
                onChange={(event) => setBulkBrand(event.target.value)}
              />
              <Button variant="secondary" disabled={!bulkBrand.trim()} onClick={() => { applyBulk("brand", bulkBrand); setBulkBrand(""); }}>
                {t("corrections.applyBrand")}
              </Button>
            </div>
          ) : null}

          {rowsQuery.isLoading ? (
            <p className="flex items-center gap-2 rounded-lg border border-line bg-input p-4 text-[13px] text-fg-muted">
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              {t("corrections.loading")}
            </p>
          ) : rowItems.length ? (
            <TableScroll>
              <table className="w-full min-w-[900px] border-collapse">
                <TableHead>
                  <Th>
                    <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} aria-label={t("corrections.selectAll")} />
                  </Th>
                  <Th>#</Th>
                  <Th>{t("table.productName")}</Th>
                  <Th>{t("table.sku")}</Th>
                  <Th>{t("table.category")}</Th>
                  <Th>{t("table.brand")}</Th>
                  <Th>{t("table.errorSummary")}</Th>
                  <Th>{t("table.status")}</Th>
                  <Th>{t("table.action")}</Th>
                </TableHead>
                <tbody>
                  {rowItems.map((row) => {
                    const status = rowStatus(row);
                    const rowDirty = Boolean(draft[String(row.row)]);
                    const isExpanded = expanded.has(row.row);
                    const errors = row.rowErrors || [];
                    const fields = isExpanded ? errorFieldsFor(row) : [];
                    const name = displayTextOf(row, "name");
                    const sku = displayTextOf(row, "sku");
                    return (
                      <Fragment key={row.row}>
                        <Tr>
                          <Td>
                            <input type="checkbox" checked={selected.has(row.row)} onChange={() => toggleSelect(row.row)} aria-label={`${t("corrections.selectRow")} ${row.row}`} />
                          </Td>
                          <Td className="tabular-nums text-fg-muted">{row.row}</Td>
                          <Td className="max-w-[200px] truncate font-medium">{name || "—"}</Td>
                          <Td className="max-w-[150px] truncate">{sku || "—"}</Td>
                          <Td className="max-w-[170px] truncate">
                            {displayTextOf(row, "category") || "—"}
                            {row.autoCreate?.category ? <NewBadge label={t("table.willCreate")} /> : null}
                          </Td>
                          <Td className="max-w-[170px] truncate">
                            {displayTextOf(row, "brand") || "—"}
                            {row.autoCreate?.brand ? <NewBadge label={t("table.willCreate")} /> : null}
                          </Td>
                          <Td className="max-w-[260px]">
                            {errors.length ? (
                              <div className="space-y-0.5">
                                {errors.slice(0, 2).map((error, index) => (
                                  <p key={`${error.field}-${index}`} className="truncate text-[11px] text-danger-text" title={error.message}>
                                    <span className="font-semibold">{error.fieldLabel || fieldLabel(error.field)}:</span> {error.message}
                                  </p>
                                ))}
                                {errors.length > 2 ? <p className="text-[11px] text-fg-muted">{t("table.moreErrors", { count: errors.length - 2 })}</p> : null}
                              </div>
                            ) : (
                              <span className="text-[12px] text-fg-muted">—</span>
                            )}
                          </Td>
                          <Td>
                            <StatusBadge tone={rowDirty ? "warning" : status.tone}>
                              {rowDirty ? t("corrections.unsaved") : status.label}
                            </StatusBadge>
                          </Td>
                          <Td>
                            {errors.length ? (
                              <button
                                type="button"
                                onClick={() => toggleExpanded(row.row)}
                                className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                                aria-expanded={isExpanded}
                              >
                                {isExpanded ? <ChevronUp size={14} aria-hidden="true" /> : <Wrench size={14} aria-hidden="true" />}
                                {isExpanded ? t("table.collapse") : t("table.fixErrors")}
                              </button>
                            ) : (
                              <span className="text-[12px] text-fg-muted">—</span>
                            )}
                          </Td>
                        </Tr>
                        {isExpanded ? (
                          <Tr>
                            <Td colSpan={9} className="bg-input px-4 py-4">
                              {/* Header: row label, product name/SKU, error count, actions - full width */}
                              <div className="flex flex-col sm:flex-row items-start justify-between gap-4 mb-4">
                                <div className="min-w-0 flex flex-col sm:flex-1 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-md bg-input px-2 py-0.5 text-[11px] font-semibold text-fg-secondary">
                                      {t("editor.rowLabel", { row: row.row })}
                                    </span>
                                    <p className="min-w-0 truncate text-[15px] font-semibold text-fg">{name || "—"}</p>
                                  </div>
                                  {fields.length > 0 && (
                                    <p className="mt-1 text-[12px] text-fg-muted">{t("editor.hint")}</p>
                                  )}
                                  {fields.length > 0 && (
                                    <p className="mt-1 text-[12px] font-semibold text-danger-text">
                                      {t("editor.fieldsToFix", { count: fields.length })}
                                    </p>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <Button variant="ghost" onClick={() => cancelRow(row.row)} aria-label={t("editor.cancel")} className="rounded-lg border bg-transparent hover:bg-input/30 px-2">
                                    {t("editor.cancel")}
                                  </Button>
                                  <Button variant="secondary" onClick={() => toggleExpanded(row.row)}>{t("editor.done")}</Button>
                                </div>
                              </div>

                              {/* Fields grid: responsive layout, labels above inputs, messages below each field */}
                              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                                {fields.map((field) => {
                                  const fieldErrors = errorsForField(row, field.key);
                                  const hasError = fieldErrors.length > 0;
                                  return (
                                    <div key={field.key} className="space-y-2">
                                      <label className={`${labelClass} flex items-center gap-1`}>
                                        {field.label}
                                        {field.required ? <span className="text-danger-text" aria-hidden="true">*</span> : null}
                                      </label>
                                      {renderEditor(row, field)}
                                      {hasError ? (
                                        <p className="mt-1 text-[11px] text-danger-text">
                                          {fieldErrors.map((err, i) => (
                                            <span key={i} className="flex items-start gap-1 text-[12px] leading-snug text-danger-text">
                                              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                                              {err.message}
                                            </span>
                                          ))
                                        </p>
                                      ) : null}
                                      {hasError && fieldErrors.find((e) => e.suggested) ? (
                                        <p className="mt-0.5 text-[11px] text-fg-muted">
                                          {t("editor.suggestion", { text: fieldErrors.find((e) => e.suggested)?.suggested })}
                                        </p>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Actions at bottom-right */}
                              <div className="mt-3 flex items-end justify-end gap-2">
                                <Button variant="ghost" onClick={() => cancelRow(row.row)} aria-label={t("editor.cancel")} className="rounded-lg border bg-transparent hover:bg-input/30 px-2">
                                  {t("editor.cancel")}
                                </Button>
                                <Button variant="secondary" onClick={() => toggleExpanded(row.row)}>{t("editor.done")}</Button>
                              </div>
                            </Td>
                          </Tr>
                        ) : null}
                                        {hasError && fieldErrors.find((e) => e.suggested) ? (
                                          <p className="mt-0.5 text-[11px] text-fg-muted">
                                            {t("editor.suggestion", { text: fieldErrors.find((e) => e.suggested)?.suggested })}
                                          </p>
                                        ) : null}
                                      </div>
                                    );
                                  })}
                                </div>

                                {/* Save hint at bottom */}
                                <p className="text-[11px] text-fg-muted">{t("editor.saveHint")}</p>
                              </div>
                            </Td>
                          </Tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
          ) : (
            <div className="rounded-xl border border-line bg-input p-5 text-center">
              <p className="text-[13px] font-semibold text-fg">{rowsFilter === "errors" ? t("corrections.emptyErrors") : t("corrections.empty")}</p>
              <p className="mt-1 text-[12px] text-fg-muted">{t("corrections.emptyHint")}</p>
            </div>
          )}

          {rowItems.length ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px] text-fg-muted">{t("corrections.showing", { shown: rowItems.length, total: rowPagination.total })}</p>
              <TableFooter
                showingLabel={`${rowPagination.total} ${t("corrections.rowsLabel")}`}
                page={rowPagination.page}
                pages={rowPagination.pages}
                onPage={setRowsPage}
                prevLabel="Previous"
                nextLabel="Next"
              />
            </div>
          ) : null}

          <div className="rounded-xl border border-line bg-input p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-semibold text-fg">{t("confirm.title")}</p>
                <p className="mt-0.5 text-[12px] text-fg-muted">{t("confirm.summary")}</p>
              </div>
              <span className="rounded-md bg-card px-2 py-1 text-[11px] font-semibold text-fg-secondary">{modeLabel}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                ["confirm.totalRows", liveSummary.totalRows],
                ["confirm.newProducts", liveSummary.newProducts],
                ["confirm.toUpdate", liveSummary.productsToUpdate],
                ["confirm.validProducts", liveSummary.validRows],
                ["confirm.invalidRows", liveSummary.invalidRows],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-line bg-card p-2.5">
                  <p className="text-[11px] text-fg-muted">{t(label)}</p>
                  <p className="mt-0.5 text-[16px] font-semibold tabular-nums text-fg">{value ?? 0}</p>
                </div>
              ))}
            </div>
            {needsFix > 0 ? <p className="mt-2 text-[12px] text-fg-secondary">{t("confirm.partialHint", { count: needsFix })}</p> : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={() => setStep(1)}>{t("action.back")}</Button>
              <Button
                variant="secondary"
                icon={Download}
                disabled={!previewJobId}
                onClick={() => bulkProductApi.downloadErrorReport(previewJobId).catch(() => toast.error(t("error.failed")))}
              >
                {t("preview.downloadErrors")}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {dirty ? <span className="text-[12px] text-warning">{t("corrections.unsavedCount", { count: dirtyCount })}</span> : null}
              <Button
                variant="secondary"
                icon={Save}
                disabled={!dirty || saveMutation.isPending || jobProcessed}
                onClick={() => saveMutation.mutate()}
              >
                {saveMutation.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
                {t("corrections.saveValidate")}
              </Button>
              {!canConfirm && !busy ? (
                <span className="text-[12px] text-fg-muted">
                  {dirty ? t("confirm.blockedDirty") : jobProcessed ? t("confirm.blockedProcessed") : t("confirm.blockedNoValid")}
                </span>
              ) : null}
              <Button
                disabled={!canConfirm}
                onClick={() => confirmMutation.mutate({ jobId: previewJobId, importMode, matchField: "sku" })}
              >
                {confirmMutation.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
                {t("confirm.start")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {step === 3 && (
        <div className="space-y-5 p-5">
          <p className="text-[13px] text-fg-secondary">{t("confirm.summary")}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-line p-3"><p className="text-[12px] text-fg-muted">{t("result.total")}</p><p className="text-[18px] font-semibold">{summary.totalRows ?? 0}</p></div>
            <div className="rounded-lg border border-line p-3"><p className="text-[12px] text-fg-muted">{t("preview.new")}</p><p className="text-[18px] font-semibold">{summary.newProducts ?? 0}</p></div>
            <div className="rounded-lg border border-line p-3"><p className="text-[12px] text-fg-muted">{t("preview.update")}</p><p className="text-[18px] font-semibold">{summary.productsToUpdate ?? 0}</p></div>
            <div className="rounded-lg border border-line p-3"><p className="text-[12px] text-fg-muted">{t("preview.invalid")}</p><p className="text-[18px] font-semibold">{summary.invalidRows ?? 0}</p></div>
          </div>
          <div className="rounded-lg bg-input p-3 text-[12px] text-fg-secondary">{t("settings.mode")}: {t(`settings.${importMode === "create_only" ? "createOnly" : importMode === "update_only" ? "updateOnly" : "createUpdate"}`)}</div>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[12px] text-fg-muted">
              <span>{t("confirm.progress")}</span>
              <span className="tabular-nums">{currentJob?.progress ?? 0}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-subtle">
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${currentJob?.progress ?? 0}%` }} />
            </div>
          </div>
          <div className="flex items-center gap-2 text-[13px] text-fg-secondary">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            {(currentJob?.status || "pending").replace("_", " ")}
          </div>
        </div>
      )}

      {step === 4 && currentJob ? (
        <div className="space-y-5 p-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["total", currentJob.totalRows], ["created", currentJob.successCount],
              ["updated", currentJob.updatedCount], ["failed", currentJob.failedCount],
              ["skipped", currentJob.skippedCount],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-line p-3">
                <p className="text-[12px] text-fg-muted">{t(`result.${label}`)}</p>
                <p className="mt-1 text-[20px] font-semibold tabular-nums text-fg">{value ?? 0}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3 border-t border-line pt-4">
            <Button variant="secondary" icon={Download} onClick={() => bulkProductApi.downloadErrorReport(currentJob.id).catch(() => toast.error(t("error.failed")))}>
              {t("result.failedRows")}
            </Button>
            <Button variant="secondary" icon={FileText} onClick={() => setStep(2)}>{t("result.details")}</Button>
            <Button icon={RefreshCw} onClick={reset}>{t("result.another")}</Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function ExportPanel({ t }) {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState({ category_id: "", brand_id: "", status: "", stock_status: "", date_from: "", date_to: "", search: "", ids: "" });
  const [columns, setColumns] = useState(EXPORT_COLUMNS);
  const [format, setFormat] = useState("csv");
  const [jobId, setJobId] = useState(null);
  const invalidatedRef = useRef(false);

  const jobQuery = useQuery({
    queryKey: ["bulk-job", jobId],
    queryFn: () => bulkProductApi.getJob(jobId),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.job?.status;
      return !status || ["pending", "processing"].includes(status) ? 1500 : false;
    },
  });
  const currentJob = jobQuery.data?.job || null;

  const categories = useQuery({ queryKey: ["category-options"], queryFn: () => categoryApi.getOptions(), retry: false });
  const brands = useQuery({ queryKey: ["brand-options"], queryFn: () => brandApi.getOptions(), retry: false });

  const exportMutation = useMutation({
    mutationFn: (params) => bulkProductApi.exportProducts(params),
    onSuccess: (data) => { setJobId(data.jobId); invalidatedRef.current = false; },
    onError: (error) => toast.error(errMessage(error, t("error.failed"))),
  });

  useEffect(() => {
    if (currentJob?.status === "completed" && !invalidatedRef.current) {
      invalidatedRef.current = true;
      queryClient.invalidateQueries({ queryKey: ["products"] });
    }
  }, [currentJob, queryClient]);

  const setFilter = (key, value) => setFilters((previous) => ({ ...previous, [key]: value }));

  return (
    <Card>
      <div className="space-y-5 p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className={labelClass}>{t("export.category")}</label>
            <select className={inputClass} value={filters.category_id} onChange={(event) => setFilter("category_id", event.target.value)}>
              <option value="">{t("export.all")}</option>
              {(categories.data || []).map((item) => <option key={item._id || item.value} value={item._id || item.value}>{item.name || item.label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass}>{t("export.brand")}</label>
            <select className={inputClass} value={filters.brand_id} onChange={(event) => setFilter("brand_id", event.target.value)}>
              <option value="">{t("export.all")}</option>
              {(brands.data || []).map((item) => <option key={item._id || item.value} value={item._id || item.value}>{item.name || item.label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass}>{t("export.status")}</label>
            <select className={inputClass} value={filters.status} onChange={(event) => setFilter("status", event.target.value)}>
              <option value="">{t("export.all")}</option>
              <option value="active">{filters.status === "active" ? "Active" : "Active"}</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>{t("export.stock")}</label>
            <select className={inputClass} value={filters.stock_status} onChange={(event) => setFilter("stock_status", event.target.value)}>
              <option value="">{t("export.all")}</option>
              <option value="in_stock">{t("export.inStock")}</option>
              <option value="out_of_stock">{t("export.outOfStock")}</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>{t("export.dateFrom")}</label>
            <input type="date" className={inputClass} value={filters.date_from} onChange={(event) => setFilter("date_from", event.target.value)} />
          </div>
          <div>
            <label className={labelClass}>{t("export.dateTo")}</label>
            <input type="date" className={inputClass} value={filters.date_to} onChange={(event) => setFilter("date_to", event.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>{t("export.search")}</label>
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
              <input className={`${inputClass} ps-9`} value={filters.search} onChange={(event) => setFilter("search", event.target.value)} />
            </div>
          </div>
          <div>
            <label className={labelClass}>{t("export.selected")}</label>
            <input className={inputClass} placeholder={t("export.selectedHint")} value={filters.ids} onChange={(event) => setFilter("ids", event.target.value)} />
          </div>
        </div>

        <div>
          <p className={labelClass}>{t("export.columns")}</p>
          <div className="flex flex-wrap gap-3">
            {EXPORT_COLUMNS.map((column) => (
              <label key={column} className="flex items-center gap-2 text-[12px] text-fg-secondary">
                <input
                  type="checkbox"
                  checked={columns.includes(column)}
                  onChange={(event) => setColumns((previous) => event.target.checked ? [...previous, column] : previous.filter((item) => item !== column))}
                  className="h-4 w-4"
                  style={{ accentColor: "var(--accent)" }}
                />
                {column}
              </label>
            ))}
          </div>
        </div>

        <div className="max-w-xs">
          <label className={labelClass}>{t("export.format")}</label>
          <select className={inputClass} value={format} onChange={(event) => setFormat(event.target.value)}>
            <option value="csv">CSV</option>
            <option value="xlsx">Excel (XLSX)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <Button
            icon={FileSpreadsheet}
            disabled={exportMutation.isPending || !columns.length}
            onClick={() => exportMutation.mutate({
              format,
              columns: JSON.stringify(columns),
              filters: JSON.stringify({ ...filters, ids: filters.ids.split(",").map((id) => id.trim()).filter(Boolean) }),
            })}
          >
            {exportMutation.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
            {t("export.start")}
          </Button>
          {jobId && ["completed", "completed_with_errors"].includes(currentJob?.status) ? (
            <>
              <StatusBadge tone={statusTone(currentJob.status)}>{t(`status.${currentJob.status}`)}</StatusBadge>
              <Button
                variant="secondary"
                icon={Download}
                onClick={() => bulkProductApi.downloadFile(jobId, "export").catch((error) => toast.error(errMessage(error, t("error.failed"))))}
              >
                {t("export.download")}
              </Button>
            </>
          ) : null}
          {jobId && currentJob?.message ? <span className="text-[12px] text-fg-muted">{currentJob.message}</span> : null}
        </div>
      </div>
    </Card>
  );
}

function HistoryPanel({ t }) {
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
    <Card>
      <div className="flex flex-wrap gap-3 p-5">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
          <input className={`${inputClass} ps-9`} placeholder={t("export.search")} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        </div>
        <select className={`${inputClass} max-w-[180px]`} value={operationType} onChange={(event) => { setOperationType(event.target.value); setPage(1); }}>
          <option value="">{t("export.all")}</option>
          <option value="import">{t("tab.import")}</option>
          <option value="export">{t("tab.export")}</option>
        </select>
        <select className={`${inputClass} max-w-[220px]`} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">{t("export.all")}</option>
          {["pending", "processing", "completed", "completed_with_errors", "failed"].map((value) => (
            <option key={value} value={value}>{t(`status.${value}`)}</option>
          ))}
        </select>
        <Button variant="secondary" icon={RefreshCw} onClick={() => query.refetch()}>{t("action.refresh")}</Button>
      </div>

      {query.isLoading ? <div className="px-5 pb-5 text-[13px] text-fg-muted"><Loader2 size={16} className="inline animate-spin" aria-hidden="true" /> …</div> : null}
      {!query.isLoading && !items.length ? <p className="px-5 pb-5 text-[13px] text-fg-muted">{t("history.empty")}</p> : null}

      {items.length ? (
        <TableScroll>
          <table className="w-full min-w-[980px] border-collapse">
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
                  <Td>{item.operationType === "import" ? t(`settings.${item.importMode === "create_only" ? "createOnly" : item.importMode === "update_only" ? "updateOnly" : "createUpdate"}`) : "—"}</Td>
                  <Td className="tabular-nums">{item.totalRows || 0}</Td>
                  <Td className="tabular-nums">{(item.successCount || 0) + (item.updatedCount || 0)}</Td>
                  <Td className="tabular-nums">{item.failedCount || 0}</Td>
                  <Td><StatusBadge tone={statusTone(item.status)}>{t(`status.${item.status}`)}</StatusBadge></Td>
                  <Td>{item.created_at ? new Date(item.created_at).toLocaleString(locale) : "—"}</Td>
                  <Td>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => setDetail(item)} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition hover:bg-row-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={t("history.details")}>
                        <FileText size={15} aria-hidden="true" />
                      </button>
                      {item.hasErrorReport ? (
                        <button type="button" onClick={() => bulkProductApi.downloadErrorReport(item.id)} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition hover:bg-row-hover" aria-label={t("history.errorReport")}>
                          <Download size={15} aria-hidden="true" />
                        </button>
                      ) : null}
                      {item.hasOriginal ? (
                        <button type="button" onClick={() => bulkProductApi.downloadFile(item.id, "original")} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition hover:bg-row-hover" aria-label={t("history.original")}>
                          <Upload size={15} aria-hidden="true" />
                        </button>
                      ) : null}
                      {item.hasExport ? (
                        <button type="button" onClick={() => bulkProductApi.downloadFile(item.id, "export")} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition hover:bg-row-hover" aria-label={t("history.exported")}>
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
          showingLabel={`${pagination.total} records`}
          page={pagination.page}
          pages={pagination.pages}
          onPage={setPage}
          prevLabel="Previous"
          nextLabel="Next"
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
                <p className="mt-1 text-[12px] text-fg-muted">{new Date(detail.created_at).toLocaleString(locale)}</p>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted hover:bg-row-hover" aria-label="Close">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["history.total", detail.totalRows], ["history.success", detail.successCount + detail.updatedCount],
                ["history.failed", detail.failedCount], ["result.skipped", detail.skippedCount],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-input p-3">
                  <p className="text-[12px] text-fg-muted">{t(label)}</p>
                  <p className="text-[18px] font-semibold tabular-nums text-fg">{value || 0}</p>
                </div>
              ))}
            </div>
            {detail.rowErrors?.length ? (
              <ul className="mt-4 max-h-52 space-y-1 overflow-y-auto rounded-lg bg-danger-soft p-3 text-[12px] text-fg">
                {detail.rowErrors.map((error, index) => <li key={index}>#{error.row} · {error.field}: {error.message}</li>)}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
