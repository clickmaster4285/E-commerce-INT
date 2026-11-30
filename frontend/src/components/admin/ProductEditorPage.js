"use client";

import FallbackImage from "@/components/common/FallbackImage";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { toUserMessage } from "@/lib/toUserMessage";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Image as ImageIcon,
  Layers,
  Package,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useTranslation } from "@/i18n/LanguageProvider";
import { productApi } from "@/apis/admin/productApi";
import { variantApi } from "@/apis/admin/variantApi";
import { categoryApi } from "@/apis/admin/categoryApi";
import { brandApi } from "@/apis/admin/brandApi";
import { attributeApi } from "@/apis/admin/attributeApi";
import CategoryFormModal from "@/components/admin/CategoryFormModal";

const API_ORIGIN = process.env.NEXT_PUBLIC_SERVERURL?.replace(/\/api\/?$/, "");

const getImageUrl = (url) => {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("blob:") || url.startsWith("data:")) return url;
  return `${API_ORIGIN}${url}`;
};

let localKeyCounter = 0;
const nextLocalKey = () => {
  localKeyCounter += 1;
  return `local-${Date.now()}-${localKeyCounter}`;
};

const cardStyle = {
  backgroundColor: "var(--bg-card)",
  border: "1px solid var(--border-color)",
  boxShadow: "var(--shadow-sm)",
};
const modalCardStyle = {
  backgroundColor: "var(--bg-card)",
  border: "1px solid var(--border-color)",
  boxShadow: "var(--shadow-lg)",
};
const fieldClass = "input-field h-10 text-[13px]";
const selectClass = "input-field select-field h-10 text-[13px]";
const textareaClass = "input-field resize-none text-[13px] leading-5";

const blankProduct = () => ({
  category_id: "",
  brand_id: "",
  name: "",
  description: "",
  tax: "0",
  status: "active",
  tag_names: [],
  isPerishable: false,
  expiryDuration: "",
  expiryUnit: "days",
});

const blankVariant = (sku = "") => ({
  localKey: nextLocalKey(),
  _id: null,
  sku,
  title: "",
  description: "",
  cost_price: "",
  selling_price: "",
  quantity: "0",
  attributes: {},
  images: [],
});

function normalizeVariantAttributes(rawAttributes, tree) {
  if (!rawAttributes || typeof rawAttributes !== "object" || Array.isArray(rawAttributes)) return {};

  const entries = Object.entries(rawAttributes);
  if (!entries.length) return rawAttributes;

  const isHierarchical = entries.every(
    ([, value]) =>
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.values(value).every((inner) => inner && typeof inner === "object" && !Array.isArray(inner))
  );
  if (isHierarchical) return rawAttributes;

  const flat = [];
  const collect = (nodes) => {
    (nodes || []).forEach((node) => {
      flat.push(node);
      if (node?.sub_attributes?.length) collect(node.sub_attributes);
    });
  };
  collect(tree);

  const byId = new Map(flat.map((attr) => [String(attr._id), attr]));
  const next = {};

  entries.forEach(([key, raw]) => {
    const value = raw && typeof raw === "object" ? raw.value : raw;
    const idHint = raw && typeof raw === "object" ? raw.id : null;
    const attr = byId.get(String(idHint || key));
    if (!attr) return;
    const mainName = attr.parent_attribute_id ? byId.get(String(attr.parent_attribute_id))?.name : attr.name;
    if (!mainName) return;
    if (!next[mainName]) next[mainName] = {};
    next[mainName][attr.name] = value;
  });

  return Object.keys(next).length ? next : rawAttributes;
}

function handlePermissionError(error, defaultMessage, resource, t) {
  const message = error?.response?.data?.message || error?.response?.data?.error || error?.message || "";
  const normalized = String(message).toLowerCase();
  if (normalized.includes("permission") || normalized.includes("access denied") || normalized.includes("forbidden") || error?.response?.status === 403) {
    toast.error(t("errors.noPermission", { resource }), {
      duration: 6000,
      description: t("errors.contactAdmin"),
    });
    return;
  }
  toast.error(toUserMessage(error, defaultMessage));
}

function Field({ label, required, hint, children, className = "" }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label className="block text-[12px] font-semibold leading-4" style={{ color: "var(--text-secondary)" }}>
        {label}
        {required ? <span style={{ color: "var(--danger-text)" }}> *</span> : null}
      </label>
      {children}
      {hint ? (
        <p className="text-[11px] leading-4" style={{ color: "var(--text-muted)" }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function SectionCard({ title, description, icon, badge, actions, children, className = "" }) {
  return (
    <section className={`overflow-visible rounded-xl ${className}`} style={cardStyle}>
      <div
        className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-5"
        style={{ borderColor: "var(--border-color)" }}
      >
        <div className="flex min-w-0 items-center gap-3">
          {icon ? (
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
            >
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[14px] font-bold leading-5 tracking-tight" style={{ color: "var(--text-primary)" }}>
                {title}
              </h2>
              {badge ? (
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-bold leading-4"
                  style={{ backgroundColor: "var(--bg-tertiary)", color: "var(--text-secondary)" }}
                >
                  {badge}
                </span>
              ) : null}
            </div>
            {description ? (
              <p className="mt-0.5 text-[11px] leading-4" style={{ color: "var(--text-muted)" }}>
                {description}
              </p>
            ) : null}
          </div>
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

function SubHeading({ children, className = "" }) {
  return (
    <p
      className={`text-[10px] font-bold uppercase tracking-[0.08em] ${className}`}
      style={{ color: "var(--text-muted)" }}
    >
      {children}
    </p>
  );
}

function IconButton({ onClick, title, children, danger = false, disabled = false }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.(event);
      }}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-40"
      style={{ color: danger ? "var(--danger-text)" : "var(--text-muted)" }}
      onMouseEnter={(event) => {
        event.currentTarget.style.backgroundColor = danger ? "var(--danger-soft)" : "var(--bg-tertiary)";
      }}
      onMouseLeave={(event) => {
        event.currentTarget.style.backgroundColor = "transparent";
      }}
    >
      {children}
    </button>
  );
}

function SaveButton({ onClick, disabled, saving, savingLabel, idleLabel, className = "" }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`btn-primary ${className}`}>
      {saving ? (
        <>
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          {savingLabel}
        </>
      ) : (
        <>
          {idleLabel}
          <Check className="h-4 w-4" />
        </>
      )}
    </button>
  );
}

function SearchPicker({ value, options, onChange, placeholder, searchPlaceholder, emptyLabel, footer, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef(null);
  const searchRef = useRef(null);

  const selected = options.find((option) => String(option.value) === String(value));

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return options;
    return options.filter((option) => String(option.label || "").toLowerCase().includes(term));
  }, [options, search]);

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => searchRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        className={`${fieldClass} flex items-center justify-between gap-2 text-start disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <span className="truncate" style={{ color: selected ? "var(--text-primary)" : "var(--text-muted)" }}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          style={{ color: "var(--text-muted)" }}
        />
      </button>

      {open ? (
        <div
          className="absolute z-[120] mt-1.5 w-full overflow-hidden rounded-xl"
          style={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-color)", boxShadow: "var(--shadow-lg)" }}
        >
          <div className="p-2" style={{ borderBottom: "1px solid var(--border-color)" }}>
            <div className="relative">
              <Search
                className="absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={searchPlaceholder}
                className="input-field h-9 ps-9 pe-2 text-[13px]"
              />
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto py-1" style={{ scrollbarWidth: "thin" }}>
            {filtered.length === 0 ? (
              <p className="px-3 py-5 text-center text-[12px]" style={{ color: "var(--text-muted)" }}>
                {emptyLabel}
              </p>
            ) : (
              filtered.map((option) => {
                const active = String(option.value) === String(value);
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      onChange(String(option.value));
                      setOpen(false);
                      setSearch("");
                    }}
                    className="mx-1 flex w-[calc(100%-8px)] items-center justify-between gap-2 rounded-md px-2.5 py-2 text-start text-[13px] transition-colors"
                    style={{
                      color: active ? "var(--accent)" : "var(--text-primary)",
                      fontWeight: active ? 600 : 400,
                      backgroundColor: active ? "var(--accent-soft)" : "transparent",
                    }}
                    onMouseEnter={(event) => {
                      if (!active) event.currentTarget.style.backgroundColor = "var(--bg-row-hover)";
                    }}
                    onMouseLeave={(event) => {
                      if (!active) event.currentTarget.style.backgroundColor = "transparent";
                    }}
                  >
                    <span className="truncate">{option.label}</span>
                    {active ? <Check className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent)" }} /> : null}
                  </button>
                );
              })
            )}
          </div>
          {footer ? (
            <div className="border-t p-1.5" style={{ borderColor: "var(--border-color)" }}>
              {footer}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function AttributeValueSelect({ attribute, values, selectedValue, onChange }) {
  const { t: __t } = useTranslation();
  const t = (key, params) => __t(`admin.productForm.${key}`, params);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [addText, setAddText] = useState("");
  const [addError, setAddError] = useState("");
  const [saving, setSaving] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const containerRef = useRef(null);

  const [valueObjects, setValueObjects] = useState(() => {
    if (attribute?.values && Array.isArray(attribute.values)) return attribute.values;
    if (Array.isArray(values) && values.length) return values.map((value, index) => ({ label: String(value), value: String(value), sort_order: index, is_active: true }));
    return [];
  });

  const [prevSubValues, setPrevSubValues] = useState(attribute?.values);
  if (prevSubValues !== attribute?.values) {
    setPrevSubValues(attribute?.values);
    if (attribute?.values && Array.isArray(attribute.values)) setValueObjects(attribute.values);
  }

  const stringValues = valueObjects.map((value) => String(value?.label || value?.value || value || "").trim()).filter(Boolean);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
        setShowAdd(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filtered = stringValues.filter((value) => String(value).toLowerCase().includes(search.toLowerCase()));

  const handleAddNew = async () => {
    const trimmed = addText.trim();
    if (!trimmed) {
      setAddError(t("enterValue"));
      return;
    }
    const exists = valueObjects.some((value) => String(value?.value || value?.label || value).trim().toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      setAddError(t("valueExists"));
      return;
    }

    setSaving(true);
    setAddError("");
    try {
      const updatedValues = [...valueObjects, { label: trimmed, value: trimmed, sort_order: valueObjects.length, is_active: true }];
      await attributeApi.update(attribute._id, { values: updatedValues });
      setValueObjects(updatedValues);
      setAddText("");
      setShowAdd(false);
      setOpen(false);
      onChange(trimmed);
    } catch {
      setAddError(t("saveValueFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={containerRef}>
      {!showAdd ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setOpen((current) => {
                const next = !current;
                if (next) {
                  setTimeout(() => {
                    const button = containerRef.current?.querySelector("button");
                    if (button) {
                      const rect = button.getBoundingClientRect();
                      setDropUp(window.innerHeight - rect.bottom < 300);
                    }
                  }, 0);
                }
                return next;
              });
            }}
            className={`${fieldClass} flex items-center justify-between gap-2 text-start`}
            style={{ color: selectedValue ? "var(--text-primary)" : "var(--text-muted)" }}
          >
            <span className="truncate">{selectedValue || __t("admin.shared.label.selectOption")}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
              style={{ color: "var(--text-muted)" }}
            />
          </button>

          {open ? (
            <div
              className={`absolute z-[80] w-full overflow-hidden rounded-xl ${dropUp ? "bottom-full mb-1.5" : "mt-1.5 top-full"}`}
              style={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-color)", boxShadow: "var(--shadow-lg)" }}
            >
              <div className="border-b p-2" style={{ borderColor: "var(--border-color)" }}>
                <input
                  autoFocus
                  type="text"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={`${__t("admin.shared.action.search")}...`}
                  className="input-field h-8 px-2.5 text-[12px]"
                />
              </div>
              <div className="max-h-56 overflow-y-auto py-1">
                {filtered.length === 0 ? (
                  <p className="px-3 py-3 text-center text-[12px]" style={{ color: "var(--text-muted)" }}>
                    {__t("admin.shared.state.noResults")}
                  </p>
                ) : (
                  filtered.map((value) => {
                    const active = String(selectedValue) === String(value);
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          onChange(active ? "" : value);
                          setOpen(false);
                          setSearch("");
                        }}
                        className="mx-1 flex w-[calc(100%-8px)] items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-[12px] transition-colors"
                        style={{
                          color: active ? "var(--accent)" : "var(--text-primary)",
                          backgroundColor: active ? "var(--accent-soft)" : "transparent",
                        }}
                        onMouseEnter={(event) => {
                          if (!active) event.currentTarget.style.backgroundColor = "var(--bg-row-hover)";
                        }}
                        onMouseLeave={(event) => {
                          if (!active) event.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        <span
                          className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border"
                          style={active ? { backgroundColor: "var(--accent)", borderColor: "var(--accent)" } : { borderColor: "var(--border-color)" }}
                        >
                          {active ? <Check className="h-2.5 w-2.5 text-white" /> : null}
                        </span>
                        <span className="truncate">{value}</span>
                      </button>
                    );
                  })
                )}
              </div>
              <div className="border-t p-1.5" style={{ borderColor: "var(--border-color)" }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowAdd(true);
                    setOpen(false);
                    setSearch("");
                    setAddError("");
                    setAddText("");
                    onChange("");
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-start text-[12px] font-semibold transition-colors hover:bg-row-hover"
                  style={{ color: "var(--accent)" }}
                >
                  <Plus className="h-3.5 w-3.5" /> {__t("admin.productDetail.page.addValue")}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <input
            type="text"
            autoFocus
            value={addText}
            onChange={(event) => {
              setAddText(event.target.value);
              setAddError("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setShowAdd(false);
                setAddText("");
                setAddError("");
              } else if (event.key === "Enter") {
                event.preventDefault();
                handleAddNew();
              }
            }}
            placeholder={t("enterNewValue")}
            className={`${fieldClass} flex-1`}
            style={{ borderColor: addError ? "var(--danger)" : "var(--border-color)" }}
          />
          <button
            type="button"
            onClick={handleAddNew}
            disabled={saving || !addText.trim()}
            className="btn-primary h-10 shrink-0 px-3 text-[12px]"
          >
            {saving ? "..." : __t("admin.shared.action.add")}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAdd(false);
              setAddText("");
              setAddError("");
            }}
            className="btn-secondary h-10 shrink-0 px-3 text-[12px]"
          >
            {__t("admin.shared.action.cancel")}
          </button>
        </div>
      )}
      {addError ? <p className="mt-1 text-[11px] text-red-500">{addError}</p> : null}
    </div>
  );
}

function BrandCreateModal({ open, onClose, onCreated, existingBrands = [] }) {
  const { t: __t } = useTranslation();
  const t = (key, params) => __t(`admin.productForm.${key}`, params);
  const ts = (key, params) => __t(`admin.shared.${key}`, params);
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ brand_code: "", name: "", description: "", country: "", is_active: true });
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState("");
  const [loadingCode, setLoadingCode] = useState(false);
  const [countries, setCountries] = useState([]);

  useEffect(() => {
    if (!open) return;
    setForm({ brand_code: "", name: "", description: "", country: "", is_active: true });
    setLogoFile(null);
    setLogoPreview("");
    import("country-state-city")
      .then((module) => {
        const list = module?.Country?.getAllCountries?.() || [];
        setCountries(list.map((country) => ({ name: country.name, isoCode: country.isoCode })));
      })
      .catch(() => setCountries([]));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const fetchCode = async () => {
      try {
        setLoadingCode(true);
        const response = await brandApi.getNextCode();
        const code = response?.nextCode || response?.data?.nextCode || response;
        if (!alive) return;
        if (typeof code === "string" && code.trim()) {
          setForm((previous) => ({ ...previous, brand_code: code }));
          return;
        }
        throw new Error("Invalid brand code");
      } catch {
        if (!alive) return;
        const numbers = existingBrands
          .filter((brand) => brand?.brand_code && /^BRD-\d+$/i.test(brand.brand_code))
          .map((brand) => parseInt(brand.brand_code.split("-")[1], 10))
          .filter(Number.isFinite);
        const next = numbers.length ? Math.max(...numbers) + 1 : 1;
        setForm((previous) => ({ ...previous, brand_code: `BRD-${String(next).padStart(3, "0")}` }));
      } finally {
        if (alive) setLoadingCode(false);
      }
    };
    fetchCode();
    return () => {
      alive = false;
    };
  }, [open, existingBrands]);

  const createMutation = useMutation({
    mutationFn: (data) => brandApi.create(data),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["brands"] });
      queryClient.invalidateQueries({ queryKey: ["brand-options"] });
      const created = response?.data || response;
      toast.success(t("toast.brandCreated"));
      onCreated?.(created);
      onClose?.();
    },
    onError: (error) => handlePermissionError(error, t("toast.brandCreateFailed"), t("entity.brand"), t),
  });

  const handleLogo = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error(t("validation.logoTooLarge"));
      event.target.value = "";
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error(t("validation.logoTypes"));
      event.target.value = "";
      return;
    }
    if (logoPreview?.startsWith("blob:")) URL.revokeObjectURL(logoPreview);
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!form.brand_code.trim()) {
      toast.error(t("validation.brandCodeRequired"));
      return;
    }
    if (!form.name.trim()) {
      toast.error(t("validation.brandNameRequired"));
      return;
    }
    const data = new FormData();
    data.append("brand_code", form.brand_code.trim());
    data.append("name", form.name.trim());
    data.append("description", form.description.trim());
    data.append("country", form.country || "");
    data.append("is_active", String(form.is_active));
    if (logoFile) data.append("logo", logoFile);
    createMutation.mutate(data);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-xl" style={modalCardStyle}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: "1px solid var(--border-color)" }}>
          <div>
            <h3 className="text-[15px] font-bold" style={{ color: "var(--text-primary)" }}>{t("brand.title")}</h3>
            <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>{ts("label.optional")}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={ts("action.cancel")}
            className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-subtle"
            style={{ color: "var(--text-muted)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t("brand.code")} required>
              <input
                type="text"
                value={form.brand_code}
                onChange={(event) => setForm((previous) => ({ ...previous, brand_code: event.target.value }))}
                required
                disabled={createMutation.isPending || loadingCode}
                className={`${fieldClass} font-mono`}
                placeholder={loadingCode ? t("brand.generating") : "BRD-001"}
              />
            </Field>
            <Field label={t("brand.name")} required>
              <input
                type="text"
                value={form.name}
                onChange={(event) => setForm((previous) => ({ ...previous, name: event.target.value }))}
                required
                disabled={createMutation.isPending}
                className={fieldClass}
                placeholder="Nike"
              />
            </Field>
          </div>
          <Field label={ts("label.description")}>
            <textarea
              value={form.description}
              onChange={(event) => setForm((previous) => ({ ...previous, description: event.target.value }))}
              rows={2}
              disabled={createMutation.isPending}
              className={textareaClass}
              placeholder={t("brand.descriptionPlaceholder")}
            />
          </Field>
          <Field label={t("brand.logo")}>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogo} className="hidden" id="brand-logo-input" disabled={createMutation.isPending} />
            <div
              className="flex min-h-[104px] cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-3 text-center transition-colors hover:border-accent"
              style={{ borderColor: "var(--border-color)", backgroundColor: "var(--bg-input)" }}
              onClick={() => !createMutation.isPending && document.getElementById("brand-logo-input")?.click()}
            >
              {logoPreview ? (
                <div className="relative">
                  <FallbackImage src={logoPreview} alt={t("brand.logoPreviewAlt")} className="max-h-20 max-w-full rounded object-contain" />
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      if (logoPreview?.startsWith("blob:")) URL.revokeObjectURL(logoPreview);
                      setLogoFile(null);
                      setLogoPreview("");
                    }}
                    className="absolute -end-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <>
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ backgroundColor: "var(--bg-card)", color: "var(--text-muted)" }}>
                    <Upload className="h-4 w-4" />
                  </span>
                  <p className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>{t("brand.clickOrDrag")}</p>
                  <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>{t("brand.logoFormats")}</p>
                </>
              )}
            </div>
          </Field>
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
            <Field label={t("brand.country")}>
              <select
                value={form.country}
                onChange={(event) => setForm((previous) => ({ ...previous, country: event.target.value }))}
                disabled={createMutation.isPending}
                className={selectClass}
              >
                <option value="">{t("country.select")}</option>
                {countries.map((country) => <option key={country.isoCode} value={country.name}>{country.name}</option>)}
              </select>
            </Field>
            <label className="flex h-10 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(event) => setForm((previous) => ({ ...previous, is_active: event.target.checked }))}
                disabled={createMutation.isPending}
                className="h-4 w-4 rounded"
                style={{ accentColor: "var(--accent)" }}
              />
              <span className="text-[13px]" style={{ color: "var(--text-secondary)" }}>{ts("status.active")}</span>
            </label>
          </div>
          <div className="flex gap-2 border-t pt-4" style={{ borderColor: "var(--border-color)" }}>
            <button type="button" onClick={onClose} disabled={createMutation.isPending} className="btn-secondary h-10 flex-1">
              {ts("action.cancel")}
            </button>
            <button type="submit" disabled={createMutation.isPending || loadingCode} className="btn-primary h-10 flex-1">
              {createMutation.isPending ? t("brand.creating") : t("brand.createAndSelect")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ProductEditorPage({ mode = "create", productId = null }) {
  const isEdit = mode === "edit";
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t: __t, locale } = useTranslation();
  const t = (key, params) => __t(`admin.productForm.${key}`, params);
  const tp = (key, params) => __t(`admin.productDetail.page.${key}`, params);
  const ts = (key, params) => __t(`admin.shared.${key}`, params);
  const tpr = (key, params) => __t(`admin.products.${key}`, params);

  const [productForm, setProductForm] = useState(blankProduct);
  const [variants, setVariants] = useState(() => [blankVariant()]);
  const [expandedVariantKey, setExpandedVariantKey] = useState(undefined);
  const [initialized, setInitialized] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showBrandModal, setShowBrandModal] = useState(false);
  const [removedVariantIds, setRemovedVariantIds] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [dragVariantKey, setDragVariantKey] = useState(null);
  const createdProductIdRef = useRef(null);
  const normalizedTreeRef = useRef(null);

  const { data: categories = [] } = useQuery({
    queryKey: ["category-options"],
    queryFn: () => categoryApi.getOptions(),
    retry: false,
  });

  const { data: brands = [] } = useQuery({
    queryKey: ["brand-options"],
    queryFn: () => brandApi.getOptions(),
    retry: false,
  });

  const { data: productData, isLoading: productLoading, isError: productError } = useQuery({
    queryKey: ["product", productId],
    queryFn: () => productApi.getById(productId),
    enabled: isEdit && !!productId,
    retry: false,
  });

  const product = productData?.product || productData;

  const { data: attributeTree = [] } = useQuery({
    queryKey: ["category-attributes-hierarchy", productForm.category_id],
    queryFn: () => categoryApi.getAttributesHierarchy(productForm.category_id),
    enabled: !!productForm.category_id,
    retry: false,
  });

  const categoryOptions = useMemo(
    () => categories.map((category) => ({ value: String(category._id), label: category.name })),
    [categories]
  );
  const brandOptions = useMemo(
    () => brands.map((brand) => ({ value: String(brand._id), label: brand.name })),
    [brands]
  );

  useEffect(() => {
    if (isEdit) return;
    let alive = true;
    variantApi
      .getNextSku()
      .then((response) => {
        const sku = response?.sku || response?.data?.sku || "";
        if (!alive || !sku) return;
        setVariants((previous) => previous.map((variant, index) => (index === 0 && !variant.sku ? { ...variant, sku } : variant)));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit || !product || initialized) return;
    const items = (product.variants || []).map((variant) => ({
      localKey: nextLocalKey(),
      _id: variant._id,
      sku: variant.sku || "",
      title: variant.title || "",
      description: variant.description || "",
      cost_price: String(variant.cost_price ?? ""),
      selling_price: String(variant.selling_price ?? ""),
      quantity: String(variant.quantity ?? 0),
      attributes: variant.attributes || {},
      images: (variant.images || []).map((image) => ({
        existing: true,
        metadata: image,
        preview: getImageUrl(image.img_url),
      })),
    }));

    setProductForm({
      category_id: product?.category_id?._id || product?.category_id || "",
      brand_id: product?.brand_id?._id || product?.brand_id || "",
      name: product?.name || "",
      description: product?.description || "",
      tax: String(product?.tax ?? 0),
      status: product?.status || "active",
      tag_names: (product.tag_ids || []).map((tag) => (typeof tag === "object" ? tag.name : tag)).filter(Boolean),
      isPerishable: product?.isPerishable === true,
      expiryDuration: product?.isPerishable === true ? String(product?.expiryDuration ?? "") : "",
      expiryUnit: product?.isPerishable === true ? product?.expiryUnit || "days" : "days",
    });

    if (items.length) {
      setVariants(items);
      setExpandedVariantKey(items[0].localKey);
    } else {
      const fresh = blankVariant();
      setVariants([fresh]);
      setExpandedVariantKey(fresh.localKey);
      variantApi
        .getNextSku()
        .then((response) => {
          const sku = response?.sku || response?.data?.sku || "";
          if (!sku) return;
          setVariants((previous) => previous.map((variant) => (variant.localKey === fresh.localKey ? { ...variant, sku } : variant)));
        })
        .catch(() => {});
    }
    setInitialized(true);
  }, [isEdit, product, initialized]);

  useEffect(() => {
    if (!isEdit || !product) return;
    if (expandedVariantKey === undefined && variants.length) setExpandedVariantKey(variants[0].localKey);
  }, [isEdit, product, expandedVariantKey, variants]);

  useEffect(() => {
    if (!attributeTree.length) return;
    const signature = attributeTree.map((item) => item._id).join("|");
    if (normalizedTreeRef.current === signature) return;
    normalizedTreeRef.current = signature;
    setVariants((previous) => {
      let changed = false;
      const next = previous.map((variant) => {
        const normalized = normalizeVariantAttributes(variant.attributes, attributeTree);
        if (normalized === variant.attributes) return variant;
        changed = true;
        return { ...variant, attributes: normalized };
      });
      return changed ? next : previous;
    });
  }, [attributeTree]);

  const updateProduct = (field, value) => {
    setProductForm((previous) => ({ ...previous, [field]: value }));
  };

  const updateVariant = (localKey, field, value) => {
    setVariants((previous) => previous.map((variant) => (variant.localKey === localKey ? { ...variant, [field]: value } : variant)));
  };

  const updateVariantAttribute = (localKey, mainName, subName, value) => {
    setVariants((previous) =>
      previous.map((variant) => {
        if (variant.localKey !== localKey) return variant;
        const nextAttributes = { ...(variant.attributes || {}) };
        const group = { ...(nextAttributes[mainName] || {}) };
        if (value === "" || value === null || value === undefined) delete group[subName];
        else group[subName] = value;
        if (Object.keys(group).length) nextAttributes[mainName] = group;
        else delete nextAttributes[mainName];
        return { ...variant, attributes: nextAttributes };
      })
    );
  };

  const addVariant = async () => {
    try {
      const response = await variantApi.getNextSku();
      const sku = response?.sku || response?.data?.sku || "";
      const variant = blankVariant(sku);
      setVariants((previous) => [...previous, variant]);
      setExpandedVariantKey(variant.localKey);
    } catch {
      toast.error(tpr("toast.skuGenerateFailed"));
    }
  };

  const duplicateVariant = async (variant) => {
    try {
      const response = await variantApi.getNextSku();
      const sku = response?.sku || response?.data?.sku || "";
      const copy = {
        ...variant,
        localKey: nextLocalKey(),
        _id: null,
        sku,
        images: [],
        attributes: JSON.parse(JSON.stringify(variant.attributes || {})),
      };
      setVariants((previous) => [...previous, copy]);
      setExpandedVariantKey(copy.localKey);
    } catch {
      toast.error(tpr("toast.skuGenerateFailed"));
    }
  };

  const requestRemoveVariant = (variant) => {
    if (variants.length <= 1) {
      toast.error(__t("admin.productDetail.variantRequired"));
      return;
    }
    if (!variant._id) {
      setVariants((previous) => previous.filter((item) => item.localKey !== variant.localKey));
      return;
    }
    setDeleteTarget(variant);
  };

  const confirmRemoveVariant = () => {
    if (!deleteTarget) return;
    setRemovedVariantIds((previous) => [...previous, deleteTarget._id]);
    setVariants((previous) => previous.filter((variant) => variant.localKey !== deleteTarget.localKey));
    setDeleteTarget(null);
  };

  const compressProductImage = (file) =>
    new Promise((resolve) => {
      const image = new Image();
      const imageUrl = URL.createObjectURL(file);
      image.onload = () => {
        const MAX = 1400;
        let width = image.width;
        let height = image.height;
        if (width > MAX || height > MAX) {
          const ratio = Math.min(MAX / width, MAX / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.drawImage(image, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(imageUrl);
            if (!blob) {
              resolve(file);
              return;
            }
            resolve(new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".webp", { type: "image/webp", lastModified: Date.now() }));
          },
          "image/webp",
          0.82
        );
      };
      image.onerror = () => {
        URL.revokeObjectURL(imageUrl);
        resolve(file);
      };
      image.src = imageUrl;
    });

  const processVariantImages = async (localKey, files) => {
    if (!files?.length) return;
    const fileArray = Array.from(files);
    const valid = fileArray.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type));
    if (valid.length !== fileArray.length) toast.error(ts("media.invalidType"));
    try {
      const compressed = await Promise.all(valid.map((file) => compressProductImage(file)));
      const images = compressed.map((file) => ({ file, existing: false, preview: URL.createObjectURL(file) }));
      if (!images.length) return;
      setVariants((previous) =>
        previous.map((variant) => (variant.localKey === localKey ? { ...variant, images: [...variant.images, ...images] } : variant))
      );
    } catch {
      toast.error(ts("media.tooLarge"));
    }
  };

  const removeVariantImage = (localKey, imageIndex) => {
    setVariants((previous) =>
      previous.map((variant) => {
        if (variant.localKey !== localKey) return variant;
        const image = variant.images[imageIndex];
        if (image?.preview?.startsWith("blob:")) URL.revokeObjectURL(image.preview);
        return { ...variant, images: variant.images.filter((_, index) => index !== imageIndex) };
      })
    );
  };

  const addTag = () => {
    const value = tagInput.trim().toLowerCase();
    if (!value) return;
    if (productForm.tag_names.includes(value)) {
      toast.info(tpr("toast.tagAlreadyAdded"));
      setTagInput("");
      return;
    }
    setProductForm((previous) => ({ ...previous, tag_names: [...previous.tag_names, value] }));
    setTagInput("");
  };

  const removeTag = (tagName) => {
    setProductForm((previous) => ({ ...previous, tag_names: previous.tag_names.filter((tag) => tag !== tagName) }));
  };

  const buildProductFormData = () => {
    const data = new FormData();
    data.append("category_id", productForm.category_id);
    data.append("brand_id", productForm.brand_id);
    data.append("name", productForm.name.trim());
    data.append("description", productForm.description || "");
    data.append("tax", productForm.tax || "0");
    data.append("status", productForm.status);
    data.append("tag_names", JSON.stringify(productForm.tag_names || []));
    data.append("isPerishable", String(productForm.isPerishable));
    data.append("expiryDuration", productForm.isPerishable ? String(productForm.expiryDuration) : "0");
    data.append("expiryUnit", productForm.isPerishable ? productForm.expiryUnit : "days");
    return data;
  };

  const buildVariantFormData = () => {
    const data = new FormData();
    data.append("category_id", productForm.category_id || "");
    data.append("brand_id", productForm.brand_id || "");
    data.append("name", (productForm.name || "").trim());
    data.append("description", productForm.description || "");
    data.append("tax", productForm.tax || "0");
    data.append("status", productForm.status || "active");

    const imageVariantIndexes = [];
    const payload = variants.map((variant, index) => {
      const existingImages = (variant.images || [])
        .filter((image) => image.existing)
        .map((image) => image.metadata);

      (variant.images || [])
        .filter((image) => !image.existing && image.file)
        .forEach((image) => {
          data.append("images", image.file);
          imageVariantIndexes.push(index);
        });

      return {
        _id: variant._id || undefined,
        sku: (variant.sku || "").trim(),
        title: (variant.title || "").trim(),
        description: variant.description || "",
        cost_price: Number(variant.cost_price || 0),
        selling_price: Number(variant.selling_price || 0),
        quantity: Number(variant.quantity || 0),
        attributes: variant.attributes || {},
        existing_images: existingImages,
      };
    });

    data.append("variants", JSON.stringify(payload));
    data.append("image_variant_indexes", JSON.stringify(imageVariantIndexes));
    return data;
  };

  const validate = () => {
    if (!productForm.name.trim()) return t("validation.nameRequired");
    if (!productForm.category_id) return tpr("validation.selectCategory");
    if (!productForm.brand_id) return tpr("validation.selectBrand");
    if (productForm.isPerishable && (!Number.isInteger(Number(productForm.expiryDuration)) || Number(productForm.expiryDuration) <= 0)) {
      return t("validation.expiryDuration");
    }
    if (!variants.length) return t("atLeastOne");

    const skusSeen = new Set();
    for (let index = 0; index < variants.length; index += 1) {
      const variant = variants[index];
      const label = variant.title || variant.sku || tp("variantNumber", { number: index + 1 });
      const sku = (variant.sku || "").trim();
      if (!sku) return t("skuRequired");
      if (skusSeen.has(sku.toLowerCase())) return t("validation.duplicateSku", { sku });
      skusSeen.add(sku.toLowerCase());
      if (!(variant.title || "").trim()) return t("titleRequired");
      if (variant.selling_price === "") return `${t("priceRequired")} (${label})`;
      if (Number(variant.selling_price) <= (Number(variant.cost_price) || 0)) {
        return `${t("priceGreaterThanCost")} (${label})`;
      }
    }
    return null;
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      let targetId = productId;
      if (isEdit) {
        await productApi.update(targetId, buildProductFormData());
      } else {
        const response = await productApi.create(buildProductFormData());
        targetId = response?.product?._id || response?.data?._id || response?._id;
        if (!targetId) throw new Error(t("productIdMissing"));
        createdProductIdRef.current = targetId;
      }

      try {
        if (variants.length) await productApi.update(targetId, buildVariantFormData());
      } catch (error) {
        error.createdProductId = createdProductIdRef.current;
        throw error;
      }

      if (removedVariantIds.length) {
        for (const id of removedVariantIds) {
          await variantApi.delete(id);
        }
      }

      return { id: targetId };
    },
    onSuccess: ({ id }) => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["product", id] });
      queryClient.invalidateQueries({ queryKey: ["category-attributes-hierarchy"] });
      toast.success(isEdit ? tpr("toast.updated") : tpr("toast.created"));
      router.push(`/admin/products/${id}`);
    },
    onError: (error) => {
      const createdId = error?.createdProductId;
      if (createdId) {
        toast.error(toUserMessage(error, t("saveFailed")));
        router.replace(`/admin/products/${createdId}/edit`);
        return;
      }
      handlePermissionError(error, isEdit ? t("toast.updateFailed") : t("toast.createFailed"), t("entity.product"), t);
    },
  });

  const handleSave = () => {
    const error = validate();
    if (error) {
      toast.error(error);
      return;
    }
    saveMutation.mutate();
  };

  const handleCancel = () => {
    router.push("/admin/products");
  };

  const isSaving = saveMutation.isPending;

  if (isEdit && productLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3 rounded-xl px-10 py-8" style={cardStyle}>
          <div
            className="h-5 w-5 animate-spin rounded-full border-2 border-t-transparent"
            style={{ borderColor: "var(--accent)", borderTopColor: "transparent" }}
          />
          <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>{ts("state.loading")}</span>
        </div>
      </div>
    );
  }

  if (isEdit && (productError || !product)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="max-w-sm rounded-xl p-6 text-center" style={cardStyle}>
          <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-red-500" />
          <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{tp("notFound")}</p>
          <p className="mt-1 text-[12px]" style={{ color: "var(--text-muted)" }}>{tp("notFoundBody")}</p>
          <button type="button" onClick={handleCancel} className="btn-primary mx-auto mt-4 h-10 px-4">
            {tp("backToProducts")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="mx-auto w-full max-w-[1360px] pb-4" style={{ color: "var(--text-primary)" }}>
        <header className="sticky top-0 z-40 mb-5 py-3.5" style={{ backgroundColor: "var(--bg-primary)" }}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={handleCancel}
                aria-label={tp("backToProducts")}
                title={tp("backToProducts")}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-subtle"
                style={{ border: "1px solid var(--border-color)", color: "var(--text-secondary)" }}
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  <span className="font-semibold uppercase tracking-[0.06em]">{tp("products")}</span>
                  <ChevronRight className="h-3 w-3 shrink-0" />
                  <span className="truncate">{isEdit ? t("title.edit") : t("title.create")}</span>
                </div>
                <h1 className="mt-0.5 truncate text-[20px] font-bold leading-7 tracking-tight" style={{ color: "var(--text-primary)" }}>
                  {isEdit ? t("title.edit") : t("title.create")}
                </h1>
                <p className="mt-0.5 truncate text-[12px]" style={{ color: "var(--text-muted)" }}>
                  {isEdit ? t("page.editSubtitle") : t("page.createSubtitle")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:justify-end">
              <button type="button" onClick={handleCancel} disabled={isSaving} className="btn-secondary h-9 px-4">
                {ts("action.cancel")}
              </button>
              <SaveButton onClick={handleSave} disabled={isSaving} saving={isSaving} savingLabel={ts("state.saving")} idleLabel={isEdit ? t("form.update") : t("form.create")} className="h-9 px-4" />
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
          <div className="space-y-5">
            <SectionCard
              title={t("section.productInformation")}
              description={t("section.productInformationHint")}
              icon={<Package className="h-4 w-4" />}
            >
              <div className="space-y-4">
                <Field label={t("form.name")} required hint={t("section.nameHint")}>
                  <input
                    type="text"
                    value={productForm.name}
                    onChange={(event) => updateProduct("name", event.target.value)}
                    placeholder={t("form.namePlaceholder")}
                    className={fieldClass}
                  />
                </Field>
                <Field label={ts("label.description")}>
                  <textarea
                    rows={4}
                    value={productForm.description}
                    onChange={(event) => updateProduct("description", event.target.value)}
                    placeholder={t("form.descriptionPlaceholder")}
                    className={textareaClass}
                  />
                </Field>
              </div>
            </SectionCard>

            <SectionCard
              title={t("section.variants")}
              description={t("section.variantsHint")}
              icon={<Layers className="h-4 w-4" />}
              badge={`${variants.length}`}
              actions={
                <button type="button" onClick={addVariant} className="btn-primary h-8 px-3 text-[12px]">
                  <Plus className="h-3.5 w-3.5" /> {tp("addVariant")}
                </button>
              }
            >
              {variants.length === 0 ? (
                <div className="rounded-lg border border-dashed px-4 py-10 text-center" style={{ borderColor: "var(--border-color)", backgroundColor: "var(--bg-input)" }}>
                  <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: "var(--bg-card)", color: "var(--text-muted)" }}>
                    <Layers className="h-5 w-5" />
                  </span>
                  <p className="text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>{t("section.noVariants")}</p>
                  <p className="mt-1 text-[11px]" style={{ color: "var(--text-muted)" }}>{t("section.noVariantsHint")}</p>
                  <button type="button" onClick={addVariant} className="btn-primary mx-auto mt-3 h-9 px-4 text-[12px]">
                    <Plus className="h-3.5 w-3.5" /> {tp("addVariant")}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {variants.map((variant, index) => {
                    const expanded = expandedVariantKey === variant.localKey;
                    const priceWarning = variant.selling_price !== "" && Number(variant.selling_price) <= (Number(variant.cost_price) || 0);
                    return (
                      <div
                        key={variant.localKey}
                        className="overflow-visible rounded-xl transition-colors"
                        style={{
                          border: `1px solid ${expanded ? "color-mix(in srgb, var(--accent) 40%, var(--border-color))" : "var(--border-color)"}`,
                          backgroundColor: "var(--bg-card)",
                        }}
                      >
                        <div
                          className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3.5 py-3 sm:flex-nowrap"
                          style={{
                            backgroundColor: expanded ? "var(--bg-card)" : "var(--bg-card-alt)",
                            borderRadius: expanded ? "12px 12px 0 0" : 12,
                            borderBottom: expanded ? "1px solid var(--border-color)" : "none",
                          }}
                          onClick={() => setExpandedVariantKey(expanded ? "" : variant.localKey)}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)", border: "1px solid color-mix(in srgb, var(--accent) 25%, transparent)" }}
                            >
                              {index + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-mono text-[12px] font-bold" style={{ color: "var(--text-primary)" }}>
                                {variant.sku || tp("variantNumber", { number: index + 1 })}
                              </p>
                              <p className="mt-0.5 truncate text-[11px]" style={{ color: "var(--text-muted)" }}>
                                {variant.title || tp("variantDetails")}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <span
                              className="mr-1 hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-flex"
                              style={{ backgroundColor: "var(--bg-tertiary)", color: "var(--text-secondary)" }}
                            >
                              {variant.selling_price !== "" ? Number(variant.selling_price).toLocaleString(locale) : "—"}
                            </span>
                            <span
                              className="mr-1 hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-flex"
                              style={{ backgroundColor: "var(--bg-tertiary)", color: "var(--text-muted)" }}
                            >
                              {t("section.stock")}: {variant.quantity || 0}
                            </span>
                            <IconButton title={ts("action.duplicate")} onClick={() => duplicateVariant(variant)}>
                              <Copy className="h-4 w-4" />
                            </IconButton>
                            <IconButton title={ts("action.delete")} danger onClick={() => requestRemoveVariant(variant)}>
                              <Trash2 className="h-4 w-4" />
                            </IconButton>
                            <ChevronDown
                              className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
                              style={{ color: "var(--text-muted)" }}
                            />
                          </div>
                        </div>

                        {expanded ? (
                          <div className="space-y-6 p-4 sm:p-5">
                            <div>
                              <SubHeading className="mb-2.5">{t("identification")}</SubHeading>
                              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                <Field label="SKU" required hint={variant._id ? t("section.skuLocked") : undefined}>
                                  <input
                                    type="text"
                                    value={variant.sku}
                                    readOnly={!!variant._id}
                                    onChange={(event) => updateVariant(variant.localKey, "sku", event.target.value)}
                                    placeholder={t("skuPlaceholder")}
                                    className={`${fieldClass} font-mono ${variant._id ? "cursor-not-allowed opacity-60" : ""}`}
                                  />
                                </Field>
                                <Field label={tp("variantTitle")} required>
                                  <input
                                    type="text"
                                    value={variant.title}
                                    onChange={(event) => updateVariant(variant.localKey, "title", event.target.value)}
                                    placeholder={t("titlePlaceholder")}
                                    className={fieldClass}
                                  />
                                </Field>
                              </div>
                              <div className="mt-3">
                                <Field label={tp("variantDescription")}>
                                  <textarea
                                    rows={2}
                                    value={variant.description}
                                    onChange={(event) => updateVariant(variant.localKey, "description", event.target.value)}
                                    placeholder={t("descPlaceholder")}
                                    className={textareaClass}
                                  />
                                </Field>
                              </div>
                            </div>

                            {attributeTree.length > 0 ? (
                              <div>
                                <SubHeading className="mb-2.5">{t("categoryAttributes")}</SubHeading>
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                  {attributeTree.map((mainAttribute) => {
                                    const subAttributes = Array.isArray(mainAttribute.sub_attributes) ? mainAttribute.sub_attributes : [];
                                    const directValues = Array.isArray(mainAttribute.values)
                                      ? mainAttribute.values.map((value) => (typeof value === "string" ? value : value?.label || value?.value)).filter(Boolean)
                                      : [];
                                    const group = variant.attributes?.[mainAttribute.name] || {};

                                    if (subAttributes.length) {
                                      return subAttributes.map((subAttribute) => {
                                        const values = Array.isArray(subAttribute.values)
                                          ? subAttribute.values.map((value) => (typeof value === "string" ? value : value?.label || value?.value)).filter(Boolean)
                                          : [];
                                        return (
                                          <Field key={`${mainAttribute._id}-${subAttribute._id}`} label={subAttribute.name}>
                                            <AttributeValueSelect
                                              attribute={subAttribute}
                                              values={values}
                                              selectedValue={group?.[subAttribute.name] || ""}
                                              onChange={(value) => updateVariantAttribute(variant.localKey, mainAttribute.name, subAttribute.name, value)}
                                            />
                                          </Field>
                                        );
                                      });
                                    }

                                    if (directValues.length) {
                                      return (
                                        <Field key={mainAttribute._id} label={mainAttribute.name}>
                                          <AttributeValueSelect
                                            attribute={{ _id: mainAttribute._id, name: mainAttribute.name }}
                                            values={directValues}
                                            selectedValue={group?.[mainAttribute.name] || ""}
                                            onChange={(value) => updateVariantAttribute(variant.localKey, mainAttribute.name, mainAttribute.name, value)}
                                          />
                                        </Field>
                                      );
                                    }

                                    return null;
                                  })}
                                </div>
                              </div>
                            ) : null}

                            <div>
                              <SubHeading className="mb-2.5">{tp("pricingAndStock")}</SubHeading>
                              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                                <Field label={tp("costPrice")}>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    inputMode="decimal"
                                    value={variant.cost_price}
                                    onChange={(event) => updateVariant(variant.localKey, "cost_price", event.target.value)}
                                    placeholder="0.00"
                                    className={fieldClass}
                                  />
                                </Field>
                                <Field label={tp("sellingPrice")} required>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    inputMode="decimal"
                                    value={variant.selling_price}
                                    onChange={(event) => updateVariant(variant.localKey, "selling_price", event.target.value)}
                                    placeholder="0.00"
                                    className={fieldClass}
                                  />
                                </Field>
                                <Field label={tp("quantity")} className="col-span-2 lg:col-span-1">
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    inputMode="numeric"
                                    value={variant.quantity}
                                    onKeyDown={(event) => {
                                      if ([".", ",", "-", "+", "e", "E"].includes(event.key)) event.preventDefault();
                                    }}
                                    onChange={(event) => {
                                      const nextValue = (event.target.value.includes(".") ? event.target.value.slice(0, event.target.value.indexOf(".")) : event.target.value).replace(/[^0-9]/g, "");
                                      updateVariant(variant.localKey, "quantity", nextValue);
                                    }}
                                    placeholder="0"
                                    className={fieldClass}
                                  />
                                </Field>
                              </div>
                              {priceWarning ? (
                                <div
                                  className="mt-2.5 flex items-center gap-2 rounded-lg px-3 py-2"
                                  style={{ backgroundColor: "var(--danger-soft)", border: "1px solid color-mix(in srgb, var(--danger) 24%, transparent)" }}
                                >
                                  <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: "var(--danger)" }} />
                                  <p className="text-[11px] font-medium" style={{ color: "var(--danger-text)" }}>{t("priceGreaterThanCost")}</p>
                                </div>
                              ) : null}
                            </div>

                            <div>
                              <div className="mb-2.5 flex items-center justify-between">
                                <SubHeading>{t("productImages")}</SubHeading>
                                <span className="text-[10px] font-medium" style={{ color: "var(--text-muted)" }}>
                                  {t("section.imageCount", { count: variant.images.length })}
                                </span>
                              </div>
                              <div
                                className="rounded-xl border-2 border-dashed p-4 text-center transition-colors"
                                style={{
                                  borderColor: dragVariantKey === variant.localKey ? "var(--accent)" : "var(--border-color)",
                                  backgroundColor: dragVariantKey === variant.localKey ? "var(--accent-soft)" : "var(--bg-input)",
                                }}
                                onDragEnter={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  setDragVariantKey(variant.localKey);
                                }}
                                onDragOver={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  setDragVariantKey(variant.localKey);
                                }}
                                onDragLeave={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  setDragVariantKey(null);
                                }}
                                onDrop={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  setDragVariantKey(null);
                                  processVariantImages(variant.localKey, event.dataTransfer.files);
                                }}
                              >
                                <label className="flex cursor-pointer flex-col items-center gap-1.5">
                                  <input
                                    type="file"
                                    multiple
                                    accept="image/jpeg,image/png,image/webp"
                                    className="hidden"
                                    onChange={(event) => {
                                      processVariantImages(variant.localKey, event.target.files);
                                      event.target.value = "";
                                    }}
                                  />
                                  <span className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ backgroundColor: "var(--bg-card)", color: "var(--text-muted)" }}>
                                    <Upload className="h-4 w-4" />
                                  </span>
                                  <span className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>{t("section.dropImages")}</span>
                                  <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>{t("section.imageFormats")}</span>
                                </label>
                              </div>
                              {variant.images.length > 0 ? (
                                <div className="mt-3 flex flex-wrap gap-2.5">
                                  {variant.images.map((image, imageIndex) => (
                                    <div
                                      key={`${image.file?.name || image.metadata?.img_url || "image"}-${imageIndex}`}
                                      className="group relative overflow-hidden rounded-lg"
                                      style={{ border: "1px solid var(--border-color)", boxShadow: "var(--shadow-sm)" }}
                                    >
                                      <FallbackImage
                                        src={image.preview || getImageUrl(image.metadata?.img_url)}
                                        alt={image.file?.name || ts("label.image")}
                                        className="h-[76px] w-[76px] object-cover"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => removeVariantImage(variant.localKey, imageIndex)}
                                        className="absolute end-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white opacity-0 shadow transition-opacity group-hover:opacity-100"
                                        aria-label={ts("media.remove")}
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="mt-2 flex items-center gap-1.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                                  <ImageIcon className="h-3.5 w-3.5" /> {tp("noImagesAvailable")}
                                </div>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          </div>

          <div className="space-y-5">
            <SectionCard title={t("section.organization")} description={t("section.organizationHint")} icon={<Tag className="h-4 w-4" />}>
              <div className="space-y-4">
                <Field label={t("form.category")} required>
                  <SearchPicker
                    value={productForm.category_id}
                    options={categoryOptions}
                    onChange={(value) => updateProduct("category_id", value)}
                    placeholder={t("form.selectCategory")}
                    searchPlaceholder={t("form.searchCategory")}
                    emptyLabel={t("form.noCategory")}
                    footer={
                      <button
                        type="button"
                        onClick={() => setShowCategoryModal(true)}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[12px] font-semibold transition-colors hover:bg-row-hover"
                        style={{ color: "var(--accent)" }}
                      >
                        <Plus className="h-3.5 w-3.5" /> {t("form.createNewCategory")}
                      </button>
                    }
                  />
                </Field>
                <Field label={t("form.brand")} required>
                  <SearchPicker
                    value={productForm.brand_id}
                    options={brandOptions}
                    onChange={(value) => updateProduct("brand_id", value)}
                    placeholder={t("form.selectBrand")}
                    searchPlaceholder={t("form.searchBrand")}
                    emptyLabel={t("form.noBrand")}
                    footer={
                      <button
                        type="button"
                        onClick={() => setShowBrandModal(true)}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[12px] font-semibold transition-colors hover:bg-row-hover"
                        style={{ color: "var(--accent)" }}
                      >
                        <Plus className="h-3.5 w-3.5" /> {t("form.createNewBrand")}
                      </button>
                    }
                  />
                </Field>
              </div>
            </SectionCard>

            <SectionCard title={t("section.status")} description={t("section.statusHint")} icon={<Check className="h-4 w-4" />}>
              <div className="space-y-4">
                <Field label={ts("label.status")}>
                  <select
                    value={productForm.status}
                    onChange={(event) => updateProduct("status", event.target.value)}
                    className={selectClass}
                  >
                    <option value="active">{ts("status.active")}</option>
                    <option value="inactive">{ts("status.inactive")}</option>
                  </select>
                </Field>
                <Field label={t("form.tax")} hint={t("section.taxHint")}>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={productForm.tax}
                    onChange={(event) => updateProduct("tax", event.target.value)}
                    placeholder="0"
                    className={fieldClass}
                  />
                </Field>
              </div>
            </SectionCard>

            <SectionCard title={t("section.tags")} description={t("section.tagsHint")} icon={<Tag className="h-4 w-4" />}>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(event) => setTagInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder={tp("tagInputPlaceholder")}
                  className={`${fieldClass} min-w-0 flex-1`}
                />
                <button
                  type="button"
                  onClick={addTag}
                  className="btn-secondary h-10 w-10 shrink-0 px-0"
                  aria-label={ts("action.add")}
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              {productForm.tag_names.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {productForm.tag_names.map((tagName) => (
                    <span
                      key={tagName}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium"
                      style={{ backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)", color: "var(--text-secondary)" }}
                    >
                      {tagName}
                      <button
                        type="button"
                        onClick={() => removeTag(tagName)}
                        className="flex h-4 w-4 items-center justify-center rounded transition-colors hover:bg-black/10"
                        aria-label={`${ts("action.remove")} ${tagName}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-[11px]" style={{ color: "var(--text-muted)" }}>{t("section.noTags")}</p>
              )}
            </SectionCard>

            <SectionCard title={t("form.perishable")} description={t("form.perishableHint")} icon={<Clock3 className="h-4 w-4" />}>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2.5 transition-colors hover:bg-row-hover" style={{ border: "1px solid var(--border-color)" }}>
                <input
                  type="checkbox"
                  checked={productForm.isPerishable}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setProductForm((previous) => ({
                      ...previous,
                      isPerishable: checked,
                      expiryDuration: checked ? previous.expiryDuration : "",
                      expiryUnit: checked ? previous.expiryUnit : "days",
                    }));
                  }}
                  className="h-4 w-4 rounded"
                  style={{ accentColor: "var(--accent)" }}
                />
                <span className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>{t("form.perishable")}</span>
              </label>
              <div
                aria-hidden={!productForm.isPerishable}
                className={`overflow-hidden transition-[max-height,opacity,margin] duration-200 ease-in-out ${productForm.isPerishable ? "mt-3 max-h-72 opacity-100" : "mt-0 max-h-0 opacity-0"}`}
              >
                <div className="rounded-lg border p-3" style={{ borderColor: "color-mix(in srgb, var(--accent) 22%, var(--border-color))", backgroundColor: "var(--bg-input)" }}>
                  <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-2">
                    <Field label={t("form.expiryTitle")} required>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        value={productForm.expiryDuration}
                        onChange={(event) => updateProduct("expiryDuration", event.target.value)}
                        placeholder={t("form.expiryDurationPlaceholder")}
                        className={fieldClass}
                      />
                    </Field>
                    <Field label={t("form.expiryUnitAria")}>
                      <select
                        value={productForm.expiryUnit}
                        onChange={(event) => updateProduct("expiryUnit", event.target.value)}
                        className={`${selectClass} text-[12px]`}
                      >
                        <option value="days">{t("form.unitDays")}</option>
                        <option value="months">{t("form.unitMonths")}</option>
                        <option value="years">{t("form.unitYears")}</option>
                      </select>
                    </Field>
                  </div>
                  <p className="mt-1.5 text-[10px] leading-4" style={{ color: "var(--text-muted)" }}>{t("form.expiryHint")}</p>
                </div>
              </div>
            </SectionCard>
          </div>
        </div>
      </div>

      <CategoryFormModal
        open={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        onCreated={(newCategory) => {
          queryClient.invalidateQueries({ queryKey: ["categories"] });
          queryClient.invalidateQueries({ queryKey: ["category-options"] });
          if (newCategory?._id) {
            updateProduct("category_id", String(newCategory._id));
            toast.success(t("toast.categoryCreatedSelected"));
          }
          setShowCategoryModal(false);
        }}
      />

      <BrandCreateModal
        open={showBrandModal}
        onClose={() => setShowBrandModal(false)}
        existingBrands={brands}
        onCreated={(newBrand) => {
          if (newBrand?._id) {
            updateProduct("brand_id", String(newBrand._id));
            toast.success(t("toast.brandCreatedSelected"));
          }
          setShowBrandModal(false);
        }}
      />

      {deleteTarget ? (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-xl p-5" style={modalCardStyle}>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: "var(--danger-soft)" }}>
                <Trash2 className="h-5 w-5" style={{ color: "var(--danger)" }} />
              </div>
              <div className="min-w-0">
                <h3 className="text-[14px] font-bold" style={{ color: "var(--text-primary)" }}>{t("section.deleteVariantTitle")}</h3>
                <p className="mt-1 text-[12px] leading-5" style={{ color: "var(--text-muted)" }}>
                  {t("section.deleteVariantBody", { sku: deleteTarget.sku || deleteTarget.title })}
                </p>
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="btn-secondary h-9 flex-1">
                {ts("action.cancel")}
              </button>
              <button type="button" onClick={confirmRemoveVariant} className="btn-danger h-9 flex-1">
                {ts("action.delete")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
