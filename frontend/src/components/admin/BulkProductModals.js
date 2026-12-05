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
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Upload,
  X,
} from "lucide-react";

const REQUIRED_COLUMNS = [
  "Product Name",
  "Category",
  "Brand",
  "SKU",
  "Variant Title",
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
    <ModalShell open={open} onClose={busy ? undefined : onClose} label={t("import.title")} width="max-w-[460px]">
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <Upload size={16} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-semibold tracking-tight text-fg">{t("import.title")}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-fg-secondary">{t("import.description")}</p>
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

      <div className="space-y-3 px-5 py-4">
        <section className="space-y-1.5 text-[12px] leading-5 text-fg-secondary">
          <p><span className="font-semibold text-fg-secondary">{t("import.supportedLabel")}:</span> XLSX, CSV</p>
          <p><span className="font-semibold text-fg-secondary">{t("import.requiredLabel")}:</span> {REQUIRED_COLUMNS.join(", ")}.</p>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 pt-0.5 text-[13px] font-medium text-accent transition hover:underline disabled:opacity-60"
            disabled={templateMutation.isPending}
            onClick={() => templateMutation.mutate()}
          >
            {templateMutation.isPending ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Download size={13} aria-hidden="true" />}
            {t("import.downloadTemplate")}
          </button>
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
            className={`flex min-h-[150px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-5 py-5 text-center transition-colors duration-150 ${
              file
                ? "border-line bg-card"
                : dragActive
                  ? "border-accent bg-accent/10"
                  : "border-line bg-subtle/30 hover:border-accent/50 hover:bg-accent/5"
            }`}
          >
            {file ? (
              <div className="flex w-full items-center gap-3 text-left">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  {file.name.toLowerCase().endsWith(".csv") ? <FileText size={17} aria-hidden="true" /> : <FileSpreadsheet size={17} aria-hidden="true" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-fg" title={file.name}>{file.name}</p>
                  <p className="mt-0.5 text-[12px] text-fg-secondary">{file.name.split(".").pop()?.toUpperCase()} · {formatBytes(file.size)}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setFile(null)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-muted transition hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                  aria-label={t("upload.remove")}
                  title={t("upload.remove")}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <>
                <span className="mb-1 flex h-8 w-8 items-center justify-center rounded-lg bg-card text-accent">
                  <Upload size={17} aria-hidden="true" />
                </span>
                <p className="text-[13px] font-semibold text-fg">{t("import.dropTitle")}</p>
                <p className="text-[12px] text-fg-secondary">{t("import.dropHint")}</p>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="mt-1 inline-flex h-8 items-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-semibold text-accent-fg transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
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
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-fg-secondary transition hover:text-fg"
        >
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
  const [jobId, setJobId] = useState(null);
  const [phase, setPhase] = useState("idle");
  const downloadedRef = useRef(false);

  useEffect(() => {
    if (open) return;
    setJobId(null);
    setPhase("idle");
    downloadedRef.current = false;
  }, [open]);

  const exportMutation = useMutation({
    mutationFn: () =>
      bulkProductApi.exportProducts({
        format: "xlsx",
        columns: JSON.stringify([]),
        filters: JSON.stringify({}),
      }),
    onSuccess: (data) => {
      const id = data?.jobId;
      if (!id) {
        setPhase("idle");
        toast.error(t("error.failed"));
        return;
      }
      setJobId(id);
      downloadedRef.current = false;
    },
    onError: (error) => {
      setJobId(null);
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
      bulkProductApi.downloadFile(jobId, "export").then(() => {
        toast.success(t("exportModal.ready"));
        setJobId(null);
        setPhase("idle");
        onClose?.();
      }).catch((error) => {
        downloadedRef.current = false;
        setJobId(null);
        setPhase("idle");
        toast.error(errMessage(error, t("error.failed")));
      });
    } else if (job.status === "completed_with_errors" && !job.successCount) {
      downloadedRef.current = true;
      setJobId(null);
      setPhase("idle");
      toast.info(job.message || t("export.empty"));
    } else if (job.status === "failed") {
      downloadedRef.current = true;
      setJobId(null);
      setPhase("idle");
      toast.error(job.message || t("exportModal.failed"));
    }
  }, [job, jobId, onClose, t]);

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

      <div className="px-5 py-4">
        <div className="flex items-start gap-3 rounded-lg border border-line bg-subtle/40 px-3.5 py-3">
          <FileSpreadsheet size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
          <div>
            <p className="text-[12px] font-semibold text-fg">{t("exportModal.fileFormat")}: {t("exportModal.excel")}</p>
            <p className="mt-1 text-[12px] leading-5 text-fg-secondary">{t("exportModal.includedInfo")}</p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
        <Button variant="secondary" className="h-9" disabled={busy} onClick={onClose}>
          {t("action.cancel")}
        </Button>
        <Button
          className="h-9"
          icon={busy ? undefined : Download}
          disabled={busy}
          onClick={() => {
            setPhase("preparing");
            downloadedRef.current = false;
            exportMutation.mutate();
          }}
        >
          {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
          {busy ? t("exportModal.preparing") : t("exportModal.start")}
        </Button>
      </div>
    </ModalShell>
  );
}
