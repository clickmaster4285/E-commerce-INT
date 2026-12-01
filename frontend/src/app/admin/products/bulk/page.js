"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { toast } from "sonner";
import { useTranslation } from "@/i18n/LanguageProvider";
import { bulkProductApi } from "@/apis/admin/bulkProductApi";
import { categoryApi } from "@/apis/admin/categoryApi";
import { brandApi } from "@/apis/admin/brandApi";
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
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleMinus,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  HardDrive,
  Info,
  Lightbulb,
  Loader2,
  PlusCircle,
  RefreshCw,
  Rows3,
  Save,
  Search,
  Settings2,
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
const labelClass = "mb-2 block text-[14px] font-medium text-fg-secondary";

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
  "h-10 w-full rounded-lg border border-line bg-input px-3 text-[13px] text-fg outline-none transition focus-visible:ring-2 focus-visible:ring-accent";
const NUMERIC_FIELDS = new Set(["selling_price", "cost_price", "compare_at_price", "quantity", "tax", "weight"]);
const INTEGER_FIELDS = new Set(["quantity"]);

export default function BulkProductsPage() {
  const { t: __t, locale } = useTranslation();
  const t = (key, params) => __t(`admin.bulkProducts.${key}`, params);
  const [tab, setTab] = useState("import");

  return (
    <div className="space-y-4 sm:-mt-2 sm:mb-4">
      <header className="space-y-3">
        <Link href="/admin/products" className="inline-flex items-center gap-2 text-[12px] text-fg-muted transition hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <ArrowLeft size={14} className="rtl:rotate-180" aria-hidden="true" />
          {__t("admin.productDetail.page.backToProducts")}
        </Link>
        <div className="flex items-center gap-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <FileSpreadsheet size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold leading-7 tracking-tight text-fg">{t("title")}</h1>
            <p className="mt-0.5 text-[13px] leading-5 text-fg-muted">{t("description")}</p>
          </div>
        </div>
      </header>

      <div role="tablist" className="flex w-full gap-6 overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map(({ key, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            aria-label={t(`tab.${key}`)}
            onClick={() => setTab(key)}
            className={`relative flex h-11 shrink-0 items-center gap-2 px-1 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent after:absolute after:inset-x-0 after:bottom-[-1px] after:h-0.5 after:rounded-full after:content-[''] ${
              tab === key
                ? "font-medium text-accent after:bg-accent"
                : "text-fg-muted hover:bg-accent-soft/30 hover:text-fg"
            }`}
          >
            <Icon size={16} aria-hidden="true" />
            <span className="whitespace-nowrap">{t(`tab.${key}`)}</span>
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
    <ol className="flex items-center border-b border-line px-6 py-4">
      {steps.map((key, index) => {
        const number = index + 1;
        const active = step === number;
        const done = step > number;
        return (
          <li key={key} className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${
                done
                  ? "bg-accent text-accent-fg"
                  : active
                    ? "bg-accent/10 text-accent border border-accent"
                    : "bg-subtle text-fg-muted"
              }`}
            >
              {done ? (
                <CheckCircle2 size={18} aria-hidden="true" />
              ) : (
                <span className="flex items-center justify-center w-4 h-4">{number}</span>
              )}
            </span>
            <span className={`${active ? "inline" : "hidden sm:inline"} whitespace-nowrap text-[12px] ${active ? "font-medium text-fg" : "text-fg-muted"} ${done ? "opacity-100" : active ? "" : "opacity-75"}`}>
              {t(`step.${key}`)}
            </span>
            {index < steps.length - 1 ? (
              <span
                className={`mx-3 h-[2px] min-w-2 flex-1 rounded-full ${
                  done
                    ? "bg-accent"
                    : "bg-line"
                }`}
                aria-hidden="true"
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function NewBadge({ label }) {
  return (
    <span className="ms-1.5 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
      {label}
    </span>
  );
}

function ImportPanel({ t }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState(1);
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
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
  const [resultErrorSearch, setResultErrorSearch] = useState("");
  const [resultErrorType, setResultErrorType] = useState("all");
  const [resultErrorPage, setResultErrorPage] = useState(1);
  const [resultErrorLimit, setResultErrorLimit] = useState(20);
  const [expandedResultError, setExpandedResultError] = useState(null);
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
  const resultErrorsQuery = useQuery({
    queryKey: ["bulk-job-errors", currentJob?.id, resultErrorSearch, resultErrorType, resultErrorPage, resultErrorLimit],
    queryFn: () => bulkProductApi.getJobErrors(currentJob.id, {
      search: resultErrorSearch,
      type: resultErrorType === "all" ? "" : resultErrorType,
      page: resultErrorPage,
      limit: resultErrorLimit,
    }),
    enabled: step === 4 && Boolean(currentJob?.id),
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
    setResultErrorSearch("");
    setResultErrorType("all");
    setResultErrorPage(1);
    setResultErrorLimit(20);
    setExpandedResultError(null);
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
  const modeLabel = t("settings.createUpdate");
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
    <Card className="overflow-hidden rounded-xl shadow-sm">
      <Stepper t={t} step={step} />
      {localError ? <p className="px-5 pt-4 text-[12px] text-danger-text">{localError}</p> : null}

      {step === 1 ? (
        <div className="space-y-6 p-6">
          <div
            onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              pickFile(event.dataTransfer.files?.[0]);
            }}
            role="group"
            aria-label={file ? file.name : t("upload.title")}
            className={`flex h-auto min-h-[312px] flex-col items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed px-6 py-[clamp(24px,4.5vh,40px)] text-center outline-none transition-colors duration-150 focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-card md:h-[310px] md:min-h-0 ${
              file
                ? dragActive
                  ? "border-success bg-success-soft"
                  : "border-success/50 bg-success-soft/70 hover:border-success hover:bg-success-soft"
                : dragActive
                  ? "border-accent bg-accent/10"
                  : "border-accent/40 bg-accent/5 hover:border-accent/70 hover:bg-accent/10"
            }`}
          >
            {file ? (
              <>
                <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full border border-success/40 bg-card text-success">
                  <CheckCircle2 size={22} aria-hidden="true" />
                </span>
                <p className="w-full max-w-full truncate text-[16px] font-medium text-fg" title={file.name}>{file.name}</p>
                <p className="text-[14px] text-fg-muted">
                  {file.name.split(".").pop()?.toUpperCase()} · {formatBytes(file.size)} · Ready to validate
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button
                    variant="secondary"
                    icon={RefreshCw}
                    className="h-9"
                    onClick={() => document.getElementById("bulk-replace-input")?.click()}
                  >
                    Replace file
                  </Button>
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-line bg-card px-4 text-[13px] font-semibold text-danger transition hover:border-danger/30 hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    aria-label="Remove file"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    Remove
                  </button>
                </div>
                <input
                  id="bulk-replace-input"
                  type="file"
                  accept=".csv,.xlsx"
                  className="hidden"
                  onChange={(event) => pickFile(event.target.files?.[0])}
                />
                {dragActive ? <p className="text-[13px] font-medium text-success">Drop to replace file</p> : null}
              </>
            ) : (
              <>
                <span className="flex h-[52px] w-[52px] items-center justify-center rounded-xl border border-line bg-card text-accent shadow-sm">
                  <Upload size={22} aria-hidden="true" />
                </span>
                <p className="text-[16px] font-medium text-fg">{t("upload.title")}</p>
                <p className="-mt-0.5 text-[14px] text-fg-muted">{t("upload.hint")}</p>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-card px-2.5 text-[12px] font-medium text-fg-muted">
                    <FileText size={14} aria-hidden="true" />
                    {t("upload.csv")}
                  </span>
                  <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-card px-2.5 text-[12px] font-medium text-fg-muted">
                    <FileSpreadsheet size={14} aria-hidden="true" />
                    {t("upload.xlsx")}
                  </span>
                  <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-card px-2.5 text-[12px] font-medium text-fg-muted">
                    <HardDrive size={14} aria-hidden="true" />
                    {t("upload.maxSize", { size: "10 MB" })}
                  </span>
                  <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-card px-2.5 text-[12px] font-medium text-fg-muted">
                    <Rows3 size={14} aria-hidden="true" />
                    {t("upload.maxRows", { count: "5,000" })}
                  </span>
                </div>
                <label className="mt-2 inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-accent px-5 text-[13px] font-semibold text-accent-fg focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-card">
                  <input
                    type="file"
                    accept=".csv,.xlsx"
                    className="hidden"
                    onChange={(event) => pickFile(event.target.files?.[0])}
                  />
                  {t("upload.browse")}
                </label>
              </>
            )}
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-end">
            {(!file || previewMutation.isPending) && (
              <span className="flex w-full items-center gap-1.5 text-[13px] text-fg-muted sm:w-auto">
                <Info size={14} aria-hidden="true" />
                Upload a file to continue
              </span>
            )}
            <Button
              className="h-10 min-w-[112px] disabled:cursor-not-allowed disabled:opacity-70"
              disabled={!file || previewMutation.isPending}
              onClick={() => file && previewMutation.mutate({ selected: file, settings: { importMode: "create_update", matchField: "sku" } })}
            >
              {previewMutation.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
              {t("action.next")}
              <ArrowRight size={16} aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      {step === 2 && preview ? (
        <div className="space-y-6 p-6">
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

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["dashboard.total", liveSummary.totalRows],
              ["dashboard.valid", liveSummary.validRows],
              ["dashboard.needsFix", liveSummary.invalidRows],
              ["dashboard.updated", liveSummary.productsToUpdate],
            ].map(([label, value]) => (
              <div key={label} className="rounded-[10px] border border-line bg-card px-3 py-2.5">
                <p className="text-[12px] font-medium text-fg-muted">{t(label)}</p>
                <p className={`mt-1 text-[22px] font-semibold tabular-nums ${label === "dashboard.needsFix" && Number(value) > 0 ? "text-danger-text" : "text-fg"}`}>{value ?? 0}</p>
              </div>
            ))}
          </div>

          {needsFix > 0 ? (
            <p className="flex items-center gap-3 rounded-lg border-s-2 border-warning bg-warning-soft/50 px-4 py-3 text-[13px] text-fg-secondary">
              <AlertTriangle size={17} className="shrink-0 text-warning" aria-hidden="true" />
              {t("dashboard.attention", { rows: needsFix, errors: totalErrors })}
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-[12px] text-success">
              <CheckCircle2 size={14} aria-hidden="true" />
              {t("dashboard.allGood")}
            </p>
          )}

          <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {missingColumns.length ? (
            <div className="flex min-w-0 gap-3 rounded-lg border-s-2 border-warning bg-warning-soft/40 px-3 py-3 text-[12px] text-warning">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold">{t("validation.missingColumnsTitle")}</p>
                <p className="mt-1 text-[12px] text-fg-muted">Enter the value inline for each row below.</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {missingColumns.map((field) => (
                    <li key={field.key} title={field.label} className="rounded-full border border-warning/20 bg-card px-2 py-1">
                      <span className="font-medium">{field.label}</span>
                      {" · "}
                      {t("validation.missingColumnRow", { count: field.affectedRows })}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          {unmatchedColumns.length ? (
            <div className="flex min-w-0 gap-3 rounded-lg border-s-2 border-info bg-info-soft/40 px-3 py-3 text-[12px] text-fg-secondary">
              <Info size={15} className="mt-0.5 shrink-0 text-info" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-fg">{t("validation.unmatchedTitle")}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {unmatchedColumns.map((column) => (
                    <span key={column} title={column} className="rounded-full border border-line bg-card px-2 py-1 text-[11px] text-fg-secondary">{column}</span>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-fg-muted">{t("validation.unmatchedHint")}</p>
              </div>
            </div>
          ) : null}

          {duplicateColumns.length ? (
            <div className="flex min-w-0 gap-3 rounded-lg border-s-2 border-line bg-input/60 px-3 py-3 text-[12px] text-fg-secondary">
              <Info size={15} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-fg">{t("validation.duplicateTitle")}</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {duplicateColumns.map((item) => (
                    <li key={`${item.column}-${item.target}`} className="rounded-full border border-line bg-card px-2 py-1">{item.column} → {fieldLabel(item.target)} ({t("preview.duplicateFrom")}: {item.mappedFrom})</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          {newCategoryCount || newBrandCount ? (
            <div className="flex min-w-0 gap-3 rounded-lg border-s-2 border-accent bg-accent-soft/40 px-3 py-3 text-[12px] text-fg-secondary">
              <PlusCircle size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-fg">{t("validation.autoCreateTitle")}</p>
                <p className="mt-1 text-[11px]">{t("validation.autoCreateHint", { categories: newCategoryCount, brands: newBrandCount })}</p>
                {[...(autoCreateSummary.categoryNames || []), ...(autoCreateSummary.brandNames || [])].length ? (
                  <p
                    className="mt-2 text-[11px] text-fg-muted"
                    title={[...(autoCreateSummary.categoryNames || []), ...(autoCreateSummary.brandNames || [])].join(", ")}
                  >
                    {[...(autoCreateSummary.categoryNames || []), ...(autoCreateSummary.brandNames || [])].slice(0, 8).join(", ")}
                    {[...(autoCreateSummary.categoryNames || []), ...(autoCreateSummary.brandNames || [])].length > 8 ? "…" : ""}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 lg:flex-nowrap">
            <div className="flex flex-wrap gap-1 rounded-lg bg-input p-1" role="group" aria-label={t("corrections.filterLabel")}>
              {["errors", "valid", "all"].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => { setRowsFilter(key); setRowsPage(1); }}
                  className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    rowsFilter === key ? "bg-accent text-accent-fg" : "bg-input text-fg-secondary hover:bg-row-hover"
                  }`}
                >
                  {t(`corrections.filter.${key}`)}
                  <span className="inline-flex h-[18px] min-w-[20px] items-center justify-center rounded-full bg-subtle/80 px-1.5 text-[11px] tabular-nums text-fg-muted">
                    {({ errors: needsFix, valid: liveSummary.validRows, all: liveSummary.totalRows })[key] ?? 0}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2 lg:flex-nowrap">
              <div className="relative min-w-[170px] flex-1 sm:max-w-[260px]">
                <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
                <input
                  className={`${inputClass} ps-9`}
                  aria-label={t("corrections.search")}
                  placeholder={t("corrections.search")}
                  value={rowsSearch}
                  onChange={(event) => { setRowsSearch(event.target.value); setRowsPage(1); }}
                />
              </div>
            </div>
          </div>

          {selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-input/60 px-3 py-2">
              <span className="text-[12px] font-semibold text-fg-secondary">{selected.size} selected · {t("corrections.bulkTitle")}</span>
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
            <p className="flex items-center gap-2 py-3 text-[13px] text-fg-muted">
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              {t("corrections.loading")}
            </p>
          ) : rowItems.length ? (
            <div className="w-full min-w-0 rounded-lg border border-line">
            <TableScroll>
              <table className="w-full min-w-[900px] table-fixed border-collapse [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_th]:normal-case [&_th]:tracking-normal">
                <TableHead>
                  <Th className="w-10 normal-case tracking-normal">
                    <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} aria-label={t("corrections.selectAll")} />
                  </Th>
                  <Th className="w-12 normal-case tracking-normal">#</Th>
                  <Th className="normal-case tracking-normal">{t("table.productName")}</Th>
                  <Th className="normal-case tracking-normal">{t("table.sku")}</Th>
                  <Th className="normal-case tracking-normal">{t("table.category")}</Th>
                  <Th className="normal-case tracking-normal">{t("table.brand")}</Th>
                  <Th className="normal-case tracking-normal">{t("table.errorSummary")}</Th>
                  <Th className="normal-case tracking-normal">{t("table.status")}</Th>
                  <Th className="normal-case tracking-normal">{t("table.action")}</Th>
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
                        <Tr className="!h-[54px]">
                          <Td className="w-10">
                            <input type="checkbox" checked={selected.has(row.row)} onChange={() => toggleSelect(row.row)} aria-label={`${t("corrections.selectRow")} ${row.row}`} />
                          </Td>
                          <Td className="w-12 tabular-nums text-fg-muted">{row.row}</Td>
                          <Td className="max-w-[240px] truncate font-medium" title={name}>{name || "—"}</Td>
                          <Td className="max-w-[150px] truncate">
                            {sku ? (
                              <>
                                <span className="font-medium truncate" title={sku}>
                                  {sku}
                                </span>
                                {row.rawValues?.sku === "" || row.rawValues?.sku === undefined ? (
                                  <NewBadge size={10} className="ms-1">
                                    {t("table.autoGenerated")}
                                  </NewBadge>
                                ) : null}
                              </>
                            ) : (
                              <span className="inline-flex rounded-full bg-subtle px-2 py-0.5 text-[11px] font-medium text-fg-muted">Missing</span>
                            )}</Td>
                          <Td className="max-w-[170px] min-w-0 overflow-hidden">
                            <span className="inline-flex min-w-0 max-w-full items-center gap-1 overflow-hidden whitespace-nowrap" title={displayTextOf(row, "category") || "—"}>
                              <span className="min-w-0 truncate">{displayTextOf(row, "category") || "—"}</span>
                              {row.autoCreate?.category ? <span className="shrink-0 whitespace-nowrap"><NewBadge label={t("table.willCreate")} /></span> : null}
                            </span>
                          </Td>
                          <Td className="max-w-[170px] min-w-0 overflow-hidden">
                            <span className="inline-flex min-w-0 max-w-full items-center gap-1 overflow-hidden whitespace-nowrap" title={displayTextOf(row, "brand") || "—"}>
                              <span className="min-w-0 truncate">{displayTextOf(row, "brand") || "—"}</span>
                              {row.autoCreate?.brand ? <span className="shrink-0 whitespace-nowrap"><NewBadge label={t("table.willCreate")} /></span> : null}
                            </span>
                          </Td>
                          <Td className="max-w-[260px]">
                            {errors.length ? (
                              <div className="space-y-0.5">
                                {errors.slice(0, 2).map((error, index) => (
                                  <p key={`${error.field}-${index}`} className="flex min-w-0 items-center gap-1 truncate text-[11px] text-danger-text" title={error.message}>
                                    <AlertTriangle size={12} className="shrink-0" aria-hidden="true" />
                                    <span className="truncate"><span className="font-medium">{error.fieldLabel || fieldLabel(error.field)}</span> · {error.message}</span>
                                  </p>
                                ))}
                                {errors.length > 2 ? <p className="inline-flex rounded-full bg-danger-soft px-2 py-0.5 text-[10px] font-medium text-danger">{t("table.moreErrors", { count: errors.length - 2 })}</p> : null}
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
                                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-line bg-card px-2.5 py-1.5 text-[12px] font-semibold text-accent transition hover:border-accent/40 hover:bg-accent-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                                aria-expanded={isExpanded}
                              >
                                {isExpanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                                {isExpanded ? t("table.collapse") : t("table.fixErrors")}
                              </button>
                            ) : (
                              <span className="text-[12px] text-fg-muted">—</span>
                            )}
                          </Td>
                        </Tr>
                        {isExpanded ? (
                          <tr className="!h-auto w-full border-b border-line transition-colors hover:bg-row-hover motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
                            <td colSpan={9} className="!h-auto !w-full min-w-0 border-b border-line border-s-[3px] border-accent bg-input/60 px-6 pb-5 pt-4 align-top text-[13px] text-fg">
                              {/* Header: row label, product name/SKU, error count, actions - full width */}
                              <div className="mb-3 flex w-full min-w-0 flex-wrap items-center justify-between gap-3">
                                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                  <span className="shrink-0 rounded-full bg-card px-2.5 py-1 text-[11px] font-semibold text-fg-secondary">
                                    {t("editor.rowLabel", { row: row.row })}
                                  </span>
                                  <p className="min-w-0 max-w-full truncate text-[14px] font-medium text-fg" title={name}>{name || "—"}</p>
                                  {fields.length > 0 && (
                                    <p className="whitespace-nowrap rounded-full bg-danger-soft px-2.5 py-1 text-[11px] font-semibold text-danger">
                                      {fields.length === 1 ? "1 field needs correction" : `${fields.length} fields need correction`}
                                    </p>
                                  )}
                                </div>
                                <div className="flex shrink-0 flex-wrap items-center gap-2">
                                  <Button variant="ghost" onClick={() => cancelRow(row.row)} aria-label={t("editor.cancel")} className="h-9 whitespace-nowrap rounded-lg border bg-transparent px-2 hover:bg-input/30">
                                    {t("editor.cancel")}
                                  </Button>
                                  <Button className="h-9 whitespace-nowrap" onClick={() => toggleExpanded(row.row)}>{t("editor.done")}</Button>
                                </div>
                              </div>
                              {fields.length > 0 && (
                                <p className="mb-4 w-full whitespace-normal text-[13px] leading-relaxed text-fg-muted">{t("editor.hint")}</p>
                              )}

                              {/* Fields grid: responsive layout, labels above inputs, messages below each field */}
                              <div className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
                                {fields.map((field) => {
                                  const fieldErrors = errorsForField(row, field.key);
                                  const hasError = fieldErrors.length > 0;
                                  return (
                                    <div key={field.key} className={`min-w-0 space-y-2 ${hasError ? "[&_input]:border-danger [&_select]:border-danger" : ""}`}>
                                      <label className={`${labelClass} flex items-center gap-1`}>
                                        {field.label}
                                        {field.required ? <span className="text-danger-text" aria-hidden="true">*</span> : null}
                                      </label>
                                      {renderEditor(row, field)}
                                      {hasError ? (
                                        <p className="mt-1 min-w-0 space-y-1 text-[11px] text-danger-text">
                                          {fieldErrors.map((err, i) => (
                                            <span key={i} className="flex min-w-0 items-start gap-1 whitespace-normal break-words text-[12px] leading-snug text-danger-text [overflow-wrap:anywhere]">
                                              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                                              <span className="min-w-0 [overflow-wrap:anywhere]">{err.message}</span>
                                            </span>
                                          ))}
                                        </p>
                                      ) : null}
                                      {hasError && fieldErrors.find((e) => e.suggested) ? (
                                        <p className="mt-0.5 flex min-w-0 items-start gap-1.5 whitespace-normal text-[11px] text-fg-muted">
                                          <Lightbulb size={13} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden="true" />
                                          <span className="min-w-0 [overflow-wrap:anywhere]">{t("editor.suggestion", { text: fieldErrors.find((e) => e.suggested)?.suggested })}</span>
                                        </p>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Actions at bottom-right */}
                              <div className="hidden mt-3 flex items-end justify-end gap-2">
                                <Button variant="ghost" onClick={() => cancelRow(row.row)} aria-label={t("editor.cancel")} className="rounded-lg border bg-transparent hover:bg-input/30 px-2">
                                  {t("editor.cancel")}
                                </Button>
                                <Button onClick={() => toggleExpanded(row.row)}>{t("editor.done")}</Button>
                              </div>
                              <p className="mt-3 w-full flex items-start gap-2 whitespace-normal text-[12px] text-fg-muted">
                                <Info size={14} className="shrink-0" aria-hidden="true" />
                                {t("editor.saveHint")}
                              </p>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
            </div>
          ) : (
          <div className="border-y border-line py-8 text-center">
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

          <div className="border-t border-line pt-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[16px] font-medium text-fg">{t("confirm.reviewTitle")}</p>
                <p className="mt-1 text-[13px] text-fg-muted">{t("confirm.summary")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-fg-muted">{t("settings.mode")}</span>
                <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-[12px] font-semibold text-accent">
                  <Settings2 size={14} aria-hidden="true" />
                  {modeLabel}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ["confirm.newProducts", liveSummary.newProducts],
                ["confirm.toUpdate", liveSummary.productsToUpdate],
                ["confirm.invalidProductsSummary", liveSummary.invalidRows],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-line bg-card px-3 py-2">
                  <p className="text-[12px] text-fg-muted">{t(label)}</p>
                  <p className="mt-1 text-[18px] font-semibold tabular-nums text-fg">{value ?? 0}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" className="h-10" onClick={() => setStep(1)}>{t("action.back")}</Button>
              {totalErrors > 0 ? (
                <Button
                  variant="secondary"
                  icon={Download}
                  className="h-10"
                  disabled={!previewJobId}
                  onClick={() => bulkProductApi.downloadErrorReport(previewJobId).catch(() => toast.error(t("error.failed")))}
                >
                  {t("preview.downloadErrors")}
                </Button>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {dirty ? <span className="text-[12px] text-warning">{t("corrections.unsavedCount", { count: dirtyCount })}</span> : null}
              {dirty ? (
                <Button
                  variant="secondary"
                  icon={Save}
                  className="h-10"
                  disabled={!dirty || saveMutation.isPending || jobProcessed}
                  onClick={() => saveMutation.mutate()}
                >
                  {saveMutation.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
                  {t("corrections.saveValidate")}
                </Button>
              ) : null}
              {!canConfirm && !busy ? (
                <span className="text-[12px] text-fg-muted">
                  {dirty ? t("confirm.blockedDirty") : jobProcessed ? t("confirm.blockedProcessed") : t("confirm.blockedNoValid")}
                </span>
              ) : null}
              <Button
                className="h-10"
                disabled={!canConfirm}
                onClick={() => confirmMutation.mutate({ jobId: previewJobId, importMode: "create_update", matchField: "sku" })}
              >
                {confirmMutation.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
                {t("confirm.start")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {step === 3 && (
        <div className="space-y-6 p-6">
          <div className="space-y-4">
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <p className="text-[16px] font-medium text-fg">{t("confirm.reviewTitle")}</p>
                <p className="mt-1 text-[13px] text-fg-muted">{t("confirm.summary")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-fg-muted">{t("settings.mode")}</span>
                <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-[12px] font-semibold text-accent">
                  <Settings2 size={14} aria-hidden="true" />
                  {t("settings.createUpdate")}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
              {[
                ["confirm.totalRows", liveSummary.totalRows, FileSpreadsheet, "bg-subtle text-fg-muted"],
                ["confirm.newProducts", liveSummary.newProducts, PlusCircle, "bg-accent-soft text-accent"],
                ["confirm.toUpdate", liveSummary.productsToUpdate, RefreshCw, "bg-info-soft text-info"],
                ["confirm.validProducts", liveSummary.validRows, CheckCircle2, "bg-success-soft text-success"],
                ["confirm.invalidRows", liveSummary.invalidRows, AlertTriangle, liveSummary.invalidRows > 0 ? "bg-danger-soft text-danger" : "bg-subtle text-fg-muted"],
              ].map(([label, value, Icon, iconTone]) => (
                <div key={label} className="min-w-0 rounded-[10px] border border-line bg-card px-4 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[13px] text-fg-muted">{t(label)}</p>
                    <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${iconTone}`}>
                      <Icon size={16} aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-2 text-[24px] font-medium tabular-nums text-fg">{value ?? 0}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-line" />

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2" aria-live="polite">
                <p className="text-[14px] font-medium text-fg">{t("confirm.progress")}</p>
                <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-info-soft px-2.5 text-[12px] font-medium text-info">
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span className="capitalize">{(currentJob?.status || "pending").replace("_", " ")}</span>
                </span>
              </div>
              <span className="shrink-0 text-[14px] font-medium tabular-nums text-fg">{currentJob?.progress ?? 0}%</span>
            </div>
            <div
              role="progressbar"
              aria-label="Import progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={currentJob?.progress ?? 0}
              className="h-[10px] overflow-hidden rounded-full bg-subtle"
            >
              <div className="h-full overflow-hidden rounded-full bg-accent transition-[width] duration-[400ms] ease-out" style={{ width: `${currentJob?.progress ?? 0}%` }}>
                <span className={`block h-full w-1/3 bg-gradient-to-r from-transparent via-accent-fg/20 to-transparent ${currentJob?.status === "processing" ? "bulk-import-progress-shimmer" : "opacity-0"}`} aria-hidden="true" />
              </div>
            </div>
            <p className="flex items-center gap-2 text-[13px] text-fg-muted">
              <Info size={15} className="shrink-0 text-info" aria-hidden="true" />
              Please keep this page open until the import finishes.
            </p>
          </div>
          <style>{`@keyframes bulkImportProgressShimmer { from { transform: translateX(-100%); } to { transform: translateX(100%); } } .bulk-import-progress-shimmer { animation: bulkImportProgressShimmer 1800ms ease-in-out infinite; } @media (prefers-reduced-motion: reduce) { .bulk-import-progress-shimmer { animation: none !important; } }`}</style>
        </div>
      )}

      {step === 4 && currentJob ? (
        <div className="space-y-6 p-6">
          <div className="bulk-import-result-hero flex flex-col items-center gap-3 text-center" role="status" aria-live="polite">
            <span className={`flex h-14 w-14 items-center justify-center rounded-full border ${currentJob.status === "completed" ? "border-success bg-success-soft text-success" : currentJob.status === "completed_with_errors" ? "border-warning bg-warning-soft text-warning" : "border-danger bg-danger-soft text-danger"}`}>
              {currentJob.status === "completed" ? <CheckCircle2 size={30} aria-hidden="true" /> : <AlertTriangle size={28} aria-hidden="true" />}
            </span>
            <div className="max-w-2xl">
              <h2 className="text-[20px] font-medium text-fg">{`Import ${currentJob.status.replace(/_/g, " ")}`}</h2>
              <p className="mt-1 text-[14px] text-fg-muted">{t("result.summary", { created: currentJob.successCount ?? 0, updated: currentJob.updatedCount ?? 0 })}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
            {[
              ["total", currentJob.totalRows, Rows3, "bg-subtle text-fg-muted"],
              ["created", currentJob.successCount, CheckCircle2, "bg-success-soft text-success"],
              ["updated", currentJob.updatedCount, RefreshCw, "bg-accent-soft text-accent"],
              ["failed", currentJob.failedCount, AlertTriangle, "bg-subtle text-fg-muted"],
              ["skipped", currentJob.skippedCount, CircleMinus, "bg-subtle text-fg-muted"],
            ].map(([label, value, Icon, iconTone]) => (
              <div key={label} className="min-w-0 rounded-[10px] border border-line bg-card px-4 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] text-fg-muted">{t(`result.${label}`)}</p>
                  <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${iconTone}`}>
                    <Icon size={15} aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-2 text-[24px] font-medium tabular-nums text-fg">{value ?? 0}</p>
              </div>
            ))}
          </div>

          <section className="space-y-4 border-t border-line pt-5" aria-labelledby="bulk-result-errors-title">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 id="bulk-result-errors-title" className="text-[16px] font-semibold text-fg">{t("result.failedProducts")}</h3>
                <p className="mt-1 text-[13px] text-fg-muted">{t("result.issueCount", { count: resultErrorsQuery.data?.pagination?.total ?? currentJob.rowErrorCount ?? 0 })}</p>
              </div>
            </div>

            {(resultErrorsQuery.data?.errorSummary || currentJob.errorSummary || []).length ? (
              <div className="flex flex-wrap gap-2" aria-label={t("result.errorSummary")}>
                {(resultErrorsQuery.data?.errorSummary || currentJob.errorSummary || []).map(({ type, count }) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => { setResultErrorType(type); setResultErrorPage(1); }}
                    className={`inline-flex min-h-8 items-center gap-2 rounded-full border px-3 text-[12px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${resultErrorType === type ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-fg-secondary hover:bg-subtle"}`}
                    aria-pressed={resultErrorType === type}
                  >
                    <span>{t(`result.errorType.${type}`)}</span>
                    <span className="tabular-nums text-fg-muted">{count}</span>
                  </button>
                ))}
              </div>
            ) : null}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
                <input
                  className={`${inputClass} ps-9`}
                  value={resultErrorSearch}
                  onChange={(event) => { setResultErrorSearch(event.target.value); setResultErrorPage(1); }}
                  placeholder={t("result.search")}
                  aria-label={t("result.search")}
                />
              </div>
              <select
                className={`${inputClass} sm:w-52`}
                value={resultErrorType}
                onChange={(event) => { setResultErrorType(event.target.value); setResultErrorPage(1); }}
                aria-label={t("result.filterType")}
              >
                <option value="all">{t("result.allTypes")}</option>
                {(resultErrorsQuery.data?.errorSummary || currentJob.errorSummary || []).map(({ type }) => (
                  <option key={type} value={type}>{t(`result.errorType.${type}`)}</option>
                ))}
              </select>
              <select
                className="h-9 rounded-lg border border-line bg-input px-3 text-[13px] text-fg sm:w-28"
                value={resultErrorLimit}
                onChange={(event) => { setResultErrorLimit(Number(event.target.value)); setResultErrorPage(1); }}
                aria-label={t("result.pageSize")}
              >
                {[20, 50, 100].map((limit) => <option key={limit} value={limit}>{limit}</option>)}
              </select>
            </div>

            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[920px] border-collapse text-start text-[13px]">
                <thead className="bg-subtle/60 text-[12px] text-fg-muted">
                  <tr>
                    {["row", "product", "sku", "field", "reason", "suggestedFix", "status"].map((column) => (
                      <th key={column} className="whitespace-nowrap px-3 py-2.5 font-medium">{t(`result.column.${column}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {resultErrorsQuery.isLoading ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-fg-muted">{t("result.loadingErrors")}</td></tr>
                  ) : resultErrorsQuery.isError ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-danger">{t("result.errorsUnavailable")}</td></tr>
                  ) : resultErrorsQuery.data?.items?.length ? resultErrorsQuery.data.items.map((item) => (
                    <Fragment key={item._id}>
                      <tr className="border-t border-line align-top hover:bg-row-hover">
                        <td className="whitespace-nowrap px-3 py-3 tabular-nums text-fg-muted">
                          <button type="button" onClick={() => setExpandedResultError(expandedResultError === item._id ? null : item._id)} className="inline-flex items-center gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-expanded={expandedResultError === item._id} aria-label={t("result.toggleDetails", { row: item.row })}>
                            <span>#{item.row || "—"}</span>
                            {expandedResultError === item._id ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                          </button>
                        </td>
                        <td className="max-w-56 px-3 py-3 font-medium text-fg"><span className="block truncate" title={item.name || "—"}>{item.name || "—"}</span></td>
                        <td className="whitespace-nowrap px-3 py-3 font-mono text-[12px] text-fg-secondary">{item.sku || "—"}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-fg-secondary">{item.fieldLabel || item.field || "—"}</td>
                        <td className="min-w-56 px-3 py-3 text-fg">{item.message}</td>
                        <td className="min-w-52 px-3 py-3 text-fg-muted">{item.suggested || "—"}</td>
                        <td className="whitespace-nowrap px-3 py-3">
                          <span className={`inline-flex h-6 items-center rounded-full px-2 text-[11px] font-medium ${item.status === "failed" ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning"}`}>
                            {item.status === "failed" ? t("result.failed") : t("result.skipped")}
                          </span>
                        </td>
                      </tr>
                      {expandedResultError === item._id ? (
                        <tr className="border-t border-line bg-subtle/30">
                          <td colSpan={7} className="px-4 py-3 text-[12px] text-fg-secondary">
                            <div className="flex flex-wrap gap-x-5 gap-y-2">
                              <span><span className="font-medium text-fg">{t("result.detailField")}:</span> {item.fieldLabel || item.field || "—"}</span>
                              {item.errorType ? <span><span className="font-medium text-fg">{t("result.detailType")}:</span> {t(`result.errorType.${item.errorType}`)}</span> : null}
                              {item.code ? <span><span className="font-medium text-fg">{t("result.errorCode")}:</span> <code className="rounded bg-subtle px-1.5 py-0.5">{item.code}</code></span> : null}
                              {item.kind ? <span><span className="font-medium text-fg">{t("result.detailKind")}:</span> {item.kind}</span> : null}
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  )) : (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-fg-muted">{t("result.noErrors")}</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-2 text-[12px] text-fg-muted sm:flex-row sm:items-center sm:justify-between">
              <span>{t("result.page", { page: resultErrorsQuery.data?.pagination?.page ?? resultErrorPage, pages: resultErrorsQuery.data?.pagination?.pages ?? 1 })} · {resultErrorsQuery.data?.pagination?.total ?? 0}</span>
              <div className="flex gap-2">
                <Button variant="secondary" className="h-8 px-3 text-[12px]" disabled={resultErrorPage <= 1} onClick={() => setResultErrorPage((page) => Math.max(1, page - 1))}>{t("result.previous")}</Button>
                <Button variant="secondary" className="h-8 px-3 text-[12px]" disabled={resultErrorPage >= (resultErrorsQuery.data?.pagination?.pages || 1)} onClick={() => setResultErrorPage((page) => page + 1)}>{t("result.next")}</Button>
              </div>
            </div>
          </section>

          <div className="flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="secondary" icon={Download} className="h-10 w-full sm:w-auto" onClick={() => bulkProductApi.downloadErrorReport(currentJob.id).catch(() => toast.error(t("error.failed")))}>
                {t("result.failedRows")}
              </Button>
              <Button variant="secondary" icon={FileText} className="h-10 w-full sm:w-auto" onClick={() => setStep(2)}>{t("result.details")}</Button>
            </div>
            <Button icon={RefreshCw} className="h-10 w-full sm:w-auto" onClick={reset}>{t("result.another")}</Button>
          </div>
          <style>{`@keyframes bulkImportResultEnter { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: scale(1); } } .bulk-import-result-hero { animation: bulkImportResultEnter 300ms ease-out both; } @media (prefers-reduced-motion: reduce) { .bulk-import-result-hero { animation: none !important; } }`}</style>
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
    <Card className="overflow-hidden rounded-xl shadow-sm">
      <div className="space-y-6 p-6">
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

        <div className="flex flex-col gap-3 border-t border-line pt-5">
          <p className={labelClass}>{t("export.columns")}</p>
          <div className="flex flex-wrap gap-2">
            {EXPORT_COLUMNS.map((column) => (
              <label key={column} className="flex items-center gap-2 rounded-md px-3 py-1.5 text-[12px] text-fg-secondary transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                <input
                  type="checkbox"
                  checked={columns.includes(column)}
                  onChange={(event) => setColumns((previous) => event.target.checked ? [...previous, column] : previous.filter((item) => item !== column))}
                  className="h-3.5 w-3.5 rounded accordion"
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

        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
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
    <Card className="overflow-hidden rounded-xl shadow-sm">
      <div className="flex flex-wrap gap-3 border-b border-line p-6">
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

      {query.isLoading ? <div className="px-6 py-5 text-[13px] text-fg-muted"><Loader2 size={16} className="inline animate-spin" aria-hidden="true" /> …</div> : null}
      {!query.isLoading && !items.length ? <p className="px-6 py-8 text-center text-[13px] text-fg-muted">{t("history.empty")}</p> : null}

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
