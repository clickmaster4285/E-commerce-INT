"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "@/i18n/LanguageProvider";
import { bulkProductApi } from "@/apis/admin/bulkProductApi";
import { Button } from "@/components/admin/ui";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Info,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";

const REQUIRED_COLUMNS = [
  "Product Name",
  "Category",
  "Brand",
  "SKU",
  "Variant name",
  "Price",
  "Stock",
];

const formatBytes = (bytes = 0) => {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
};

const errMessage = (error, fallback) =>
  error?.userMessage || error?.response?.data?.message || fallback;

function ModalShell({ open, onClose, children, label, width = "max-w-lg" }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div className={`w-full ${width} overflow-hidden rounded-xl border border-line bg-card shadow-xl`}>
        {children}
      </div>
    </div>
  );
}

export function ImportProductsModal({ open, onClose }) {
  const { t: __t } = useTranslation();
  const t = (key, params) => __t(`admin.bulkProducts.${key}`, params);
  const router = useRouter();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    if (open) return;
    setFile(null);
    setLocalError("");
    setDragActive(false);
  }, [open]);

  const templateMutation = useMutation({
    mutationFn: () => bulkProductApi.downloadTemplate("xlsx"),
    onError: (error) => toast.error(errMessage(error, t("error.failed"))),
  });

  const previewMutation = useMutation({
    mutationFn: (selected) => bulkProductApi.preview(selected, { importMode: "create_update", matchField: "sku" }),
    onSuccess: (data) => {
      const jobId = data?.jobId || data?.job?.id;
      if (!jobId) {
        toast.error(t("error.failed"));
        return;
      }
      onClose?.();
      router.push(`/admin/products/bulk?job=${jobId}`);
    },
    onError: (error) => toast.error(errMessage(error, t("error.failed"))),
  });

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
  };

  const busy = previewMutation.isPending;
  const canContinue = Boolean(file) && !busy;

  return (
    <ModalShell open={open} onClose={busy ? undefined : onClose} label={t("import.title")}>
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <Upload size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold text-fg">{t("import.title")}</h2>
          <p className="mt-0.5 text-[13px] text-fg-muted">{t("import.description")}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-muted transition hover:bg-row-hover hover:text-fg disabled:opacity-50"
          aria-label={t("action.cancel")}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 px-5 py-4">
        <section className="rounded-lg border border-line bg-input/40 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-fg">{t("import.requiredTitle")}</p>
              <p className="mt-0.5 text-[12px] text-fg-muted">{t("import.supportedFormats")}</p>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {REQUIRED_COLUMNS.map((column) => (
              <span
                key={column}
                className="inline-flex h-6 items-center rounded-full border border-line bg-card px-2.5 text-[11px] font-medium text-fg-secondary"
              >
                {column}
              </span>
            ))}
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[12px] text-fg-muted">
            <Info size={13} className="shrink-0" aria-hidden="true" />
            {t("import.skuHint")}
          </p>
          <Button
            variant="secondary"
            icon={templateMutation.isPending ? undefined : Download}
            className="mt-3 h-9"
            disabled={templateMutation.isPending}
            onClick={() => templateMutation.mutate()}
          >
            {templateMutation.isPending ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : null}
            {t("import.downloadTemplate")}
          </Button>
        </section>

        <section>
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              pickFile(event.dataTransfer.files?.[0]);
            }}
            className={`flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed px-5 py-6 text-center transition-colors ${
              file
                ? "border-success/50 bg-success-soft/60"
                : dragActive
                  ? "border-accent bg-accent/10"
                  : "border-line bg-input/30 hover:border-accent/50 hover:bg-accent/5"
            }`}
          >
            {file ? (
              <>
                <span className="flex h-11 w-11 items-center justify-center rounded-full border border-success/40 bg-card text-success">
                  <CheckCircle2 size={20} aria-hidden="true" />
                </span>
                <p className="w-full max-w-full truncate text-[14px] font-medium text-fg" title={file.name}>
                  {file.name}
                </p>
                <p className="text-[12px] text-fg-muted">
                  {file.name.split(".").pop()?.toUpperCase()} · {formatBytes(file.size)}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="secondary"
                    icon={RefreshCw}
                    className="h-8 px-3 text-[12px]"
                    disabled={busy}
                    onClick={() => inputRef.current?.click()}
                  >
                    {t("upload.change")}
                  </Button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setFile(null)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-[12px] font-semibold text-danger transition hover:border-danger/30 hover:bg-danger-soft disabled:opacity-50"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    {t("upload.remove")}
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-card text-accent shadow-sm">
                  <Upload size={20} aria-hidden="true" />
                </span>
                <p className="text-[14px] font-medium text-fg">{t("import.dropTitle")}</p>
                <p className="text-[12px] text-fg-muted">{t("import.dropHint")}</p>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                  <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-card px-2.5 text-[11px] font-medium text-fg-muted">
                    <FileText size={12} aria-hidden="true" />
                    {t("upload.csv")}
                  </span>
                  <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-card px-2.5 text-[11px] font-medium text-fg-muted">
                    <FileSpreadsheet size={12} aria-hidden="true" />
                    {t("upload.xlsx")}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="mt-2 inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-semibold text-accent-fg transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                >
                  <Upload size={15} aria-hidden="true" />
                  {t("upload.browse")}
                </button>
              </>
            )}
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.xlsx"
              className="hidden"
              onChange={(event) => {
                pickFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
          {localError ? (
            <p className="mt-2 flex items-center gap-1.5 text-[12px] text-danger-text">
              <AlertTriangle size={13} aria-hidden="true" />
              {localError}
            </p>
          ) : null}
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
        <Link
          href="/admin/products/bulk/history"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-fg-muted transition hover:text-fg"
        >
          <History size={14} aria-hidden="true" />
          {t("import.historyLink")}
        </Link>
        <div className="flex items-center gap-2">
          <Button variant="secondary" className="h-9" disabled={busy} onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            className="h-9 min-w-[92px]"
            disabled={!canContinue}
            onClick={() => file && previewMutation.mutate(file)}
          >
            {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
            {t("action.next")}
          </Button>
        </div>
      </div>
    </ModalShell>
  );
}

export function ExportProductsModal({ open, onClose }) {
  const { t: __t } = useTranslation();
  const t = (key, params) => __t(`admin.bulkProducts.${key}`, params);
  const [format, setFormat] = useState("xlsx");
  const [jobId, setJobId] = useState(null);
  const [phase, setPhase] = useState("idle");
  const downloadedRef = useRef(false);

  useEffect(() => {
    if (open) return;
    setFormat("xlsx");
    setJobId(null);
    setPhase("idle");
    downloadedRef.current = false;
  }, [open]);

  const exportMutation = useMutation({
    mutationFn: () =>
      bulkProductApi.exportProducts({
        format,
        columns: JSON.stringify([]),
        filters: JSON.stringify({}),
      }),
    onSuccess: (data) => {
      const id = data?.jobId;
      if (!id) {
        setPhase("failed");
        return;
      }
      setJobId(id);
      setPhase("preparing");
      downloadedRef.current = false;
    },
    onError: (error) => {
      setPhase("idle");
      toast.error(errMessage(error, t("error.failed")));
    },
  });

  const jobQuery = useQuery({
    queryKey: ["bulk-export-job", jobId],
    queryFn: () => bulkProductApi.getJob(jobId),
    enabled: Boolean(open && jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.job?.status;
      return !status || ["pending", "processing"].includes(status) ? 1200 : false;
    },
  });
  const job = jobQuery.data?.job || null;

  useEffect(() => {
    if (!job || !jobId) return;
    if (job.status === "completed" && !downloadedRef.current) {
      downloadedRef.current = true;
      setPhase("ready");
      bulkProductApi.downloadFile(jobId, "export").catch((error) => {
        downloadedRef.current = false;
        setPhase("failed");
        toast.error(errMessage(error, t("error.failed")));
      });
    } else if (job.status === "completed_with_errors" && !job.successCount) {
      setPhase("empty");
    } else if (job.status === "failed") {
      setPhase("failed");
    }
  }, [job, jobId, t]);

  const busy = exportMutation.isPending || phase === "preparing";

  return (
    <ModalShell
      open={open}
      onClose={busy ? undefined : onClose}
      label={t("exportModal.title")}
      width="max-w-md"
    >
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <Download size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold text-fg">{t("exportModal.title")}</h2>
          <p className="mt-0.5 text-[13px] text-fg-muted">{t("exportModal.description")}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-muted transition hover:bg-row-hover hover:text-fg disabled:opacity-50"
          aria-label={t("action.cancel")}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 px-5 py-4">
        {phase === "ready" ? (
          <div className="flex flex-col items-center gap-2 py-2 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-success bg-success-soft text-success">
              <CheckCircle2 size={22} aria-hidden="true" />
            </span>
            <p className="text-[14px] font-semibold text-fg">{t("exportModal.ready")}</p>
            <p className="text-[12px] text-fg-muted">{t("exportModal.readyHint")}</p>
            <Button
              variant="secondary"
              icon={Download}
              className="mt-1 h-9"
              onClick={() =>
                bulkProductApi
                  .downloadFile(jobId, "export")
                  .catch((error) => toast.error(errMessage(error, t("error.failed"))))
              }
            >
              {t("exportModal.downloadAgain")}
            </Button>
          </div>
        ) : phase === "failed" ? (
          <div className="flex flex-col items-center gap-2 py-2 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-danger bg-danger-soft text-danger">
              <AlertTriangle size={21} aria-hidden="true" />
            </span>
            <p className="text-[14px] font-semibold text-fg">{t("exportModal.failed")}</p>
            <Button
              variant="secondary"
              icon={RefreshCw}
              className="mt-1 h-9"
              onClick={() => {
                setJobId(null);
                setPhase("idle");
                exportMutation.mutate();
              }}
            >
              {t("exportModal.tryAgain")}
            </Button>
          </div>
        ) : phase === "empty" ? (
          <div className="flex flex-col items-center gap-2 py-2 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-subtle text-fg-muted">
              <FileSpreadsheet size={21} aria-hidden="true" />
            </span>
            <p className="text-[14px] font-semibold text-fg">{t("export.empty")}</p>
          </div>
        ) : phase === "preparing" ? (
          <div className="flex flex-col items-center gap-2 py-3 text-center">
            <Loader2 size={24} className="animate-spin text-accent" aria-hidden="true" />
            <p className="text-[14px] font-semibold text-fg">{t("exportModal.preparing")}</p>
            <p className="text-[12px] text-fg-muted">{t("exportModal.preparingHint")}</p>
          </div>
        ) : (
          <>
            <p className="text-[13px] font-medium text-fg">{t("exportModal.format")}</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { value: "xlsx", label: t("exportModal.excel"), icon: FileSpreadsheet },
                { value: "csv", label: t("exportModal.csv"), icon: FileText },
              ].map(({ value, label, icon: Icon }) => {
                const active = format === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setFormat(value)}
                    aria-pressed={active}
                    className={`flex h-[70px] flex-col items-center justify-center gap-1.5 rounded-lg border text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      active
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-line bg-input/40 text-fg-secondary hover:border-accent/40 hover:bg-accent/5"
                    }`}
                  >
                    <Icon size={18} aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
        {phase === "idle" ? (
          <>
            <Button variant="secondary" className="h-9" onClick={onClose}>
              {t("action.cancel")}
            </Button>
            <Button
              className="h-9"
              icon={Download}
              disabled={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
            >
              {exportMutation.isPending ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : null}
              {t("exportModal.start")}
            </Button>
          </>
        ) : phase === "failed" ? (
          <Button variant="secondary" className="h-9" onClick={onClose}>
            {t("action.cancel")}
          </Button>
        ) : (
          <Button className="h-9" disabled={phase === "preparing"} onClick={onClose}>
            {phase === "preparing" ? t("exportModal.pleaseWait") : t("action.done")}
          </Button>
        )}
      </div>
    </ModalShell>
  );
}
