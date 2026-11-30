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
  Pencil,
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
  borderRadius: 12,
  boxShadow: "var(--shadow-sm)",
};
const modalCardStyle = {
  backgroundColor: "var(--bg-card)",
  border: "1px solid var(--border-color)",
  borderRadius: 12,
  boxShadow: "var(--shadow-lg)",
};
const fieldClass = "input-field h-10 text-[13px]";
const selectClass = "input-field select-field h-10 text-[13px]";
const textareaClass = "input-field min-h-[112px] resize-y text-[13px] leading-6";
const variantTextareaClass = "input-field min-h-[96px] resize-y text-[13px] leading-6";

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

function Field({ label, required, hint, error, tight = false, children, className = "" }) {
  return (
    <div className={`flex flex-col ${tight ? "gap-1.5" : "gap-2"} ${className}`}>
      <label className="block text-[13px] font-medium leading-5" style={{ color: "var(--text-secondary)" }}>
        {label}
        {required ? <span className="ms-1" style={{ color: "var(--danger-text)" }}>*</span> : null}
      </label>
      {children}
      {error ? (
        <p className="text-[12px] leading-4" style={{ color: "var(--danger-text)" }}>
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12px] leading-4" style={{ color: "var(--text-muted)" }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function CurrencyInput({ prefix = "Rs", inputRef, className = "", ...inputProps }) {
  return (
    <div className="input-affix">
      <input {...inputProps} ref={inputRef} className={`${fieldClass} input-affixed no-spin ${className}`} />
      <span className="input-affix-icon" aria-hidden="true">
        {prefix}
      </span>
    </div>
  );
}

function SectionCard({ title, description, icon, badge, actions, children, compact = false, className = "" }) {
  return (
    <section className={`overflow-visible rounded-xl ${className}`} style={cardStyle}>
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 ${compact ? "py-3" : "py-4"}`}
        style={{ borderColor: "var(--border-color)" }}
      >
        <div className="flex min-w-0 items-center gap-3">
          {icon ? (
            <span
              className={`flex shrink-0 items-center justify-center rounded-lg ${compact ? "h-9 w-9" : "h-10 w-10"}`}
              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
            >
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-semibold leading-5 tracking-tight" style={{ color: "var(--text-primary)" }}>
                {title}
              </h2>
              {badge ? (
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4"
                  style={{ backgroundColor: "var(--bg-tertiary)", color: "var(--text-secondary)" }}
                >
                  {badge}
                </span>
              ) : null}
            </div>
            {description ? (
              <p className="mt-0.5 text-[12px] leading-4" style={{ color: "var(--text-muted)" }}>
                {description}
              </p>
            ) : null}
          </div>
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      <div className="p-5">{children}</div>
    </section>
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
      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 disabled:opacity-40"
      style={{ color: "var(--text-muted)" }}
      onMouseEnter={(event) => {
        event.currentTarget.style.backgroundColor = danger ? "var(--danger-soft)" : "var(--bg-tertiary)";
        event.currentTarget.style.color = danger ? "var(--danger-text)" : "var(--text-primary)";
      }}
      onMouseLeave={(event) => {
        event.currentTarget.style.backgroundColor = "transparent";
        event.currentTarget.style.color = "var(--text-muted)";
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
          <span
            className="h-3.5 w-3.5 animate-spin rounded-full border-2"
            style={{ borderColor: "var(--accent-text)", borderTopColor: "transparent" }}
          />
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

function VariantGroupLabel({ children, count }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <span
        className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.08em]"
        style={{ color: "var(--text-muted)" }}
      >
        {children}
        {count ? <span className="ms-1 normal-case tracking-normal">({count})</span> : null}
      </span>
      <span className="h-px flex-1" style={{ backgroundColor: "var(--border-color)" }} />
    </div>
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
          className="absolute z-[120] mt-1 w-full overflow-hidden p-2"
          style={{
            backgroundColor: "var(--bg-card)",
            border: "1px solid var(--border-color)",
            borderRadius: 10,
            boxShadow: "var(--shadow-lg)",
          }}
        >
          <div className="pb-2" style={{ borderBottom: "1px solid var(--border-color)" }}>
            <div className="input-affix">
              <Search className="input-affix-icon h-4 w-4" aria-hidden="true" />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={searchPlaceholder}
                className="input-field h-10 input-affixed--search pe-2 text-[13px]"
              />
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto pt-2" style={{ scrollbarWidth: "thin" }}>
            {filtered.length === 0 ? (
              <p className="p-3 text-center text-[12px]" style={{ color: "var(--text-muted)" }}>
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
                    className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-[13px] transition-colors"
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
            <div className="border-t pt-2" style={{ borderColor: "var(--border-color)" }}>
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
                          {active ? <Check className="h-2.5 w-2.5" style={{ color: "var(--accent-text)" }} /> : null}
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
      {addError ? (
        <p className="mt-2 text-[12px]" style={{ color: "var(--danger-text)" }}>
          {addError}
        </p>
      ) : null}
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
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 backdrop-blur-sm"
      style={{ backgroundColor: "var(--sidebar-overlay)" }}
    >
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
                    className="absolute -end-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full"
                    style={{ backgroundColor: "var(--danger)", color: "var(--text-inverse)" }}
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
  const [expandedVariantKey, setExpandedVariantKey] = useState(() => variants[0]?.localKey);
  const [initialized, setInitialized] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showBrandModal, setShowBrandModal] = useState(false);
  const [removedVariantIds, setRemovedVariantIds] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [dragVariantKey, setDragVariantKey] = useState(null);
  const [errorKeys, setErrorKeys] = useState([]);
  const [savedKey, setSavedKey] = useState(null);
  const createdProductIdRef = useRef(null);
  const normalizedTreeRef = useRef(null);
  const fieldRefs = useRef({});
  const variantRefs = useRef({});
  const editSnapshotRef = useRef(null);
  const scrollToEditingRef = useRef(false);
  const focusSkuRef = useRef(false);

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

  const getVariantErrors = (variant) => {
    const errors = {};
    if (!(variant.sku || "").trim()) errors.sku = t("skuRequired");
    if (!(variant.title || "").trim()) errors.title = t("titleRequired");
    if (variant.selling_price === "") errors.selling_price = t("priceRequired");
    else if (Number(variant.selling_price) <= (Number(variant.cost_price) || 0)) errors.selling_price = t("priceGreaterThanCost");
    return errors;
  };

  const snapshotVariant = (variant) => ({
    localKey: variant.localKey,
    values: {
      sku: variant.sku,
      title: variant.title,
      description: variant.description,
      cost_price: variant.cost_price,
      selling_price: variant.selling_price,
      quantity: variant.quantity,
      attributes: JSON.parse(JSON.stringify(variant.attributes || {})),
      images: [...(variant.images || [])],
    },
  });

  const revealVariantErrors = (variant, focus) => {
    setErrorKeys((previous) => (previous.includes(variant.localKey) ? previous : [...previous, variant.localKey]));
    if (!focus) return;
    const errors = getVariantErrors(variant);
    const first = ["title", "sku", "selling_price"].find((field) => errors[field]);
    const element = first ? fieldRefs.current[`${variant.localKey}-${first}`] : null;
    if (element) {
      element.focus();
      element.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const handleSaveVariant = (variant) => {
    if (Object.keys(getVariantErrors(variant)).length) {
      revealVariantErrors(variant, true);
      return;
    }
    setErrorKeys((previous) => previous.filter((key) => key !== variant.localKey));
    setSavedKey(variant.localKey);
    setExpandedVariantKey("");
  };

  const handleAddVariant = () => {
    scrollToEditingRef.current = true;
    focusSkuRef.current = true;
    addVariant();
  };

  const handleEditVariant = (variant) => {
    const editing = variants.find((item) => item.localKey === expandedVariantKey);
    if (editing && editing.localKey === variant.localKey) {
      const element = fieldRefs.current[`${variant.localKey}-title`] || fieldRefs.current[`${variant.localKey}-sku`];
      if (element) {
        element.focus();
        element.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }
    if (variant._id && editSnapshotRef.current?.localKey !== variant.localKey) {
      editSnapshotRef.current = snapshotVariant(variant);
    }
    scrollToEditingRef.current = true;
    setExpandedVariantKey(variant.localKey);
  };

  const handleToggleVariant = (variant) => {
    setExpandedVariantKey(expandedVariantKey === variant.localKey ? "" : variant.localKey);
  };

  const handleCancelVariantEdits = (variant) => {
    const snapshot = editSnapshotRef.current;
    if (snapshot?.localKey === variant.localKey) {
      setVariants((previous) =>
        previous.map((item) => (item.localKey === variant.localKey ? { ...item, ...snapshot.values } : item))
      );
    }
    editSnapshotRef.current = null;
    setErrorKeys((previous) => previous.filter((key) => key !== variant.localKey));
    setExpandedVariantKey("");
  };

  const handleProductSubmit = () => {
    const error = validate();
    if (error) {
      const invalidVariants = variants.filter((variant) => Object.keys(getVariantErrors(variant)).length > 0);
      if (invalidVariants.length) {
        setErrorKeys((previous) => [...new Set([...previous, ...invalidVariants.map((variant) => variant.localKey)])]);
        setExpandedVariantKey(invalidVariants[0].localKey);
        scrollToEditingRef.current = true;
      }
      toast.error(error);
      return;
    }
    handleSave();
  };

  useEffect(() => {
    if (!savedKey) return undefined;
    const timer = setTimeout(() => setSavedKey(null), 1400);
    return () => clearTimeout(timer);
  }, [savedKey]);

  useEffect(() => {
    if (!expandedVariantKey) return;
    const variant = variants.find((item) => item.localKey === expandedVariantKey);
    if (variant?._id && editSnapshotRef.current?.localKey !== expandedVariantKey) {
      editSnapshotRef.current = snapshotVariant(variant);
    }
  }, [expandedVariantKey, variants]);

  useEffect(() => {
    if (!scrollToEditingRef.current || !expandedVariantKey) return;
    scrollToEditingRef.current = false;
    const element = variantRefs.current[expandedVariantKey];
    if (element) element.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [expandedVariantKey]);

  useEffect(() => {
    if (!focusSkuRef.current || !expandedVariantKey) return;
    focusSkuRef.current = false;
    const element = fieldRefs.current[`${expandedVariantKey}-sku`];
    if (element) {
      element.focus();
      element.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [expandedVariantKey]);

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
          <AlertTriangle className="mx-auto mb-3 h-8 w-8" style={{ color: "var(--danger-text)" }} />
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
      <div
        className="product-editor-page flex flex-col overflow-hidden"
        style={{ height: "calc(100dvh - var(--admin-topbar-height))", color: "var(--text-primary)" }}
      >
        <header
          className="flex h-16 shrink-0 items-center justify-between gap-4 border-b px-6"
          style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={handleCancel}
              aria-label={tp("backToProducts")}
              title={tp("backToProducts")}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 hover:bg-subtle"
              style={{ border: "1px solid var(--border-color)", color: "var(--text-secondary)" }}
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="hidden items-center gap-2 text-[12px] leading-4 md:flex" style={{ color: "var(--text-muted)" }}>
                <span className="font-semibold uppercase tracking-[0.06em]">{tp("products")}</span>
                <ChevronRight className="h-3 w-3 shrink-0" />
                <span className="truncate font-medium normal-case tracking-normal" style={{ color: "var(--text-secondary)" }}>
                  {isEdit ? t("title.edit") : t("title.create")}
                </span>
              </div>
              <h1
                className="truncate text-[18px] font-semibold leading-7 tracking-tight md:text-[22px]"
                style={{ color: "var(--text-primary)" }}
              >
                {isEdit ? t("title.edit") : t("title.create")}
              </h1>
            </div>
          </div>

          <div className="ms-auto flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              disabled={isSaving}
              className="btn-secondary header-action-btn h-10 cursor-pointer px-3 md:px-4"
            >
              {ts("action.cancel")}
            </button>
            <SaveButton
              onClick={handleProductSubmit}
              disabled={isSaving}
              saving={isSaving}
              savingLabel={ts("state.saving")}
              idleLabel={
                <>
                  <span className="hidden md:inline">{isEdit ? t("form.update") : t("form.create")}</span>
                  <span className="md:hidden">{isEdit ? ts("action.save") : ts("action.create")}</span>
                </>
              }
              className="header-action-btn h-10 cursor-pointer px-3 md:px-4"
            />
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-8 pt-4">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
          <div className="flex flex-col gap-6">
            <SectionCard
              title={t("section.productInformation")}
              description={t("section.productInformationHint")}
              icon={<Package className="h-[18px] w-[18px]" />}
            >
              <div className="flex flex-col gap-5">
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
              compact
              title={t("section.variants")}
              description={t("section.variantsHint")}
              icon={<Layers className="h-[18px] w-[18px]" />}
              badge={`${variants.length}`}
              actions={
                <button type="button" onClick={handleAddVariant} className="btn-primary h-10 cursor-pointer px-4 text-[13px]">
                  <Plus className="h-4 w-4" /> {tp("addVariant")}
                </button>
              }
            >
              {variants.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed px-4 py-8 text-center"
                  style={{ borderColor: "var(--border-color)", backgroundColor: "var(--bg-input)" }}
                >
                  <span
                    className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg"
                    style={{ backgroundColor: "var(--bg-card)", color: "var(--text-muted)" }}
                  >
                    <Layers className="h-5 w-5" />
                  </span>
                  <p className="text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>{t("section.noVariants")}</p>
                  <p className="mt-2 text-[12px]" style={{ color: "var(--text-muted)" }}>{t("section.noVariantsHint")}</p>
                  <button type="button" onClick={handleAddVariant} className="btn-primary mx-auto mt-4 h-10 cursor-pointer px-4 text-[13px]">
                    <Plus className="h-4 w-4" /> {tp("addVariant")}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {variants.map((variant, index) => {
                    const editing = expandedVariantKey === variant.localKey;
                    const showErrors = errorKeys.includes(variant.localKey);
                    const errors = showErrors ? getVariantErrors(variant) : {};
                    const invalid = Object.keys(getVariantErrors(variant)).length > 0;
                    const priceWarning = variant.selling_price !== "" && Number(variant.selling_price) <= (Number(variant.cost_price) || 0);
                    const outOfStock = Number(variant.quantity || 0) <= 0;
                    const stockLabel = outOfStock ? ts("status.outOfStock") : `${ts("status.inStock")}: ${variant.quantity || 0}`;
                    const firstImage = variant.images?.[0];
                    const priceSet = variant.selling_price !== "";
                    const priceLabel = priceSet ? `Rs ${Number(variant.selling_price).toLocaleString(locale)}` : t("notSet");
                    return (
                      <div
                        key={variant.localKey}
                        ref={(element) => {
                          if (element) variantRefs.current[variant.localKey] = element;
                        }}
                        className="overflow-visible rounded-xl"
                        style={{
                          border: `1px solid ${showErrors ? "var(--danger)" : "var(--border-color)"}`,
                          backgroundColor: "var(--bg-card)",
                          boxShadow: "var(--shadow-sm)",
                          scrollMarginTop: 16,
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && event.target.tagName === "INPUT") event.preventDefault();
                        }}
                      >
                        <div
                          className="flex min-h-16 cursor-pointer items-center justify-between gap-3 border-b px-4 py-2"
                          style={{
                            backgroundColor: savedKey === variant.localKey ? "var(--success-soft)" : "var(--bg-card-alt)",
                            borderColor: "var(--border-color)",
                            borderTopLeftRadius: 12,
                            borderTopRightRadius: 12,
                          }}
                          onClick={() => handleToggleVariant(variant)}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
                              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)", border: "1px solid color-mix(in srgb, var(--accent) 25%, transparent)" }}
                            >
                              {index + 1}
                            </span>
                            <span
                              className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg"
                              style={{ border: "1px solid var(--border-color)", backgroundColor: "var(--bg-input)" }}
                            >
                              {firstImage ? (
                                <FallbackImage
                                  src={firstImage.preview || getImageUrl(firstImage.metadata?.img_url)}
                                  alt=""
                                  className="h-10 w-10 object-cover"
                                />
                              ) : (
                                <ImageIcon className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="truncate text-[14px] font-semibold leading-5" style={{ color: "var(--text-primary)" }}>
                                  {variant.title || t("untitledVariant")}
                                </p>
                                {showErrors ? (
                                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: "var(--danger)" }} aria-hidden="true" />
                                ) : null}
                                {savedKey === variant.localKey ? (
                                  <Check className="h-4 w-4 shrink-0" style={{ color: "var(--success-text)" }} />
                                ) : null}
                              </div>
                              <p className="truncate text-[12px] leading-4" style={{ color: "var(--text-muted)" }}>
                                SKU: {variant.sku || "—"}
                              </p>
                              <p
                                className="mt-0.5 truncate text-[12px] font-semibold leading-4 md:hidden"
                                style={{ color: priceSet ? "var(--text-primary)" : "var(--text-muted)" }}
                              >
                                {priceLabel}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <div className="me-2 hidden shrink-0 flex-col items-end md:flex">
                              <span className="text-[11px] font-medium uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
                                {tp("sellingPrice")}
                              </span>
                              <span
                                className="text-[14px] font-bold"
                                style={{ color: priceSet ? "var(--text-primary)" : "var(--text-muted)" }}
                              >
                                {priceLabel}
                              </span>
                            </div>
                            <span
                              className="rounded-full px-2 py-1 text-[11px] font-semibold"
                              style={{
                                backgroundColor: outOfStock ? "var(--danger-soft)" : "var(--success-soft)",
                                color: outOfStock ? "var(--danger-text)" : "var(--success-text)",
                              }}
                            >
                              {stockLabel}
                            </span>
                            <IconButton title={t("editVariant")} onClick={() => handleEditVariant(variant)}>
                              <Pencil className="h-4 w-4" />
                            </IconButton>
                            <IconButton title={t("deleteVariant")} danger onClick={() => requestRemoveVariant(variant)}>
                              <Trash2 className="h-4 w-4" />
                            </IconButton>
                            <button
                              type="button"
                              title={editing ? t("collapseVariant") : t("expandVariant")}
                              aria-label={editing ? t("collapseVariant") : t("expandVariant")}
                              aria-expanded={editing}
                              aria-controls={`variant-body-${variant.localKey}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                handleToggleVariant(variant);
                              }}
                              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 hover:bg-row-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                              style={{ color: "var(--text-muted)" }}
                            >
                              <ChevronDown className={`h-4 w-4 transition-transform duration-150 ${editing ? "rotate-180" : ""}`} />
                            </button>
                          </div>
                        </div>

                        {editing ? (
                          <div
                            id={`variant-body-${variant.localKey}`}
                            style={{ backgroundColor: "var(--bg-card-alt)", animation: "slideUp 180ms ease" }}
                          >
                            <div className="flex flex-col gap-5 p-5">
                              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <Field label="SKU" required hint={variant._id ? t("section.skuLocked") : undefined} error={errors.sku} tight>
                                  <input
                                    ref={(element) => {
                                      if (element) fieldRefs.current[`${variant.localKey}-sku`] = element;
                                    }}
                                    type="text"
                                    value={variant.sku}
                                    readOnly={!!variant._id}
                                    onChange={(event) => updateVariant(variant.localKey, "sku", event.target.value)}
                                    placeholder={t("skuPlaceholder")}
                                    className={`${fieldClass} font-mono ${variant._id ? "cursor-not-allowed opacity-60" : ""}`}
                                    style={errors.sku ? { borderColor: "var(--danger)" } : undefined}
                                  />
                                </Field>
                                <Field label={tp("variantTitle")} required error={errors.title} tight>
                                  <input
                                    ref={(element) => {
                                      if (element) fieldRefs.current[`${variant.localKey}-title`] = element;
                                    }}
                                    type="text"
                                    value={variant.title}
                                    onChange={(event) => updateVariant(variant.localKey, "title", event.target.value)}
                                    placeholder={t("titlePlaceholder")}
                                    className={fieldClass}
                                    style={errors.title ? { borderColor: "var(--danger)" } : undefined}
                                  />
                                </Field>
                                <Field
                                  label={tp("sellingPrice")}
                                  required
                                  error={errors.selling_price || (priceWarning ? t("priceGreaterThanCost") : undefined)}
                                  tight
                                >
                                  <CurrencyInput
                                    inputRef={(element) => {
                                      if (element) fieldRefs.current[`${variant.localKey}-selling_price`] = element;
                                    }}
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    inputMode="decimal"
                                    value={variant.selling_price}
                                    onChange={(event) => updateVariant(variant.localKey, "selling_price", event.target.value)}
                                    placeholder="0.00"
                                    style={errors.selling_price || priceWarning ? { borderColor: "var(--danger)" } : undefined}
                                  />
                                </Field>
                                <Field label={tp("quantity")} tight>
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
                                <Field label={tp("variantDescription")} className="md:col-span-2" tight>
                                  <textarea
                                    rows={2}
                                    value={variant.description}
                                    onChange={(event) => updateVariant(variant.localKey, "description", event.target.value)}
                                    placeholder={t("descPlaceholder")}
                                    className={variantTextareaClass}
                                  />
                                </Field>
                              </div>

                          {attributeTree.length > 0 ? (
                            <div>
                              <VariantGroupLabel count={attributeTree.length} className="mb-3">
                                {t("categoryAttributes")}
                              </VariantGroupLabel>
                              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
                                        <div
                                          key={`${mainAttribute._id}-${subAttribute._id}`}
                                          className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4"
                                        >
                                          <span
                                            className="w-full shrink-0 text-[13px] font-medium leading-5 sm:w-[40%]"
                                            style={{ color: "var(--text-secondary)" }}
                                          >
                                            {subAttribute.name}
                                          </span>
                                          <div className="min-w-0 flex-1">
                                            <AttributeValueSelect
                                              attribute={subAttribute}
                                              values={values}
                                              selectedValue={group?.[subAttribute.name] || ""}
                                              onChange={(value) => updateVariantAttribute(variant.localKey, mainAttribute.name, subAttribute.name, value)}
                                            />
                                          </div>
                                        </div>
                                      );
                                    });
                                  }

                                  if (directValues.length) {
                                    return (
                                      <div
                                        key={mainAttribute._id}
                                        className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4"
                                      >
                                        <span
                                          className="w-full shrink-0 text-[13px] font-medium leading-5 sm:w-[40%]"
                                          style={{ color: "var(--text-secondary)" }}
                                        >
                                          {mainAttribute.name}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <AttributeValueSelect
                                            attribute={{ _id: mainAttribute._id, name: mainAttribute.name }}
                                            values={directValues}
                                            selectedValue={group?.[mainAttribute.name] || ""}
                                            onChange={(value) => updateVariantAttribute(variant.localKey, mainAttribute.name, mainAttribute.name, value)}
                                          />
                                        </div>
                                      </div>
                                    );
                                  }

                                  return null;
                                })}
                              </div>
                            </div>
                          ) : null}

                          <div>
                            <VariantGroupLabel count={variant.images.length}>{t("productImages")}</VariantGroupLabel>
                            <div className="flex flex-col gap-4">
                              <div
                                className="flex min-h-[112px] flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 text-center transition-colors duration-150"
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
                                <label className="flex cursor-pointer flex-col items-center gap-2">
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
                                  <span
                                    className="flex h-10 w-10 items-center justify-center rounded-lg"
                                    style={{ backgroundColor: "var(--bg-card)", color: "var(--text-muted)" }}
                                  >
                                    <Upload className="h-5 w-5" />
                                  </span>
                                  <span className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
                                    {ts("media.upload")}
                                  </span>
                                  <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                                    {t("section.imageFormats")}
                                  </span>
                                </label>
                              </div>
                              {variant.images.length > 0 ? (
                                <div className="flex flex-wrap gap-2">
                                  {variant.images.map((image, imageIndex) => (
                                    <div
                                      key={`${image.file?.name || image.metadata?.img_url || "image"}-${imageIndex}`}
                                      className="group relative h-20 w-20 overflow-hidden rounded-lg"
                                      style={{ border: "1px solid var(--border-color)", boxShadow: "var(--shadow-sm)" }}
                                    >
                                      <FallbackImage
                                        src={image.preview || getImageUrl(image.metadata?.img_url)}
                                        alt={image.file?.name || ts("label.image")}
                                        className="h-20 w-20 object-cover"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => removeVariantImage(variant.localKey, imageIndex)}
                                        className="absolute end-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full opacity-0 shadow transition-opacity duration-150 group-hover:opacity-100"
                                        style={{ backgroundColor: "var(--danger)", color: "var(--text-inverse)" }}
                                        aria-label={ts("media.remove")}
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4"
                          style={{
                            backgroundColor: "var(--bg-card-alt)",
                            borderColor: "var(--border-color)",
                            borderBottomLeftRadius: 12,
                            borderBottomRightRadius: 12,
                          }}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {showErrors && invalid ? (
                              <>
                                <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: "var(--text-muted)" }} />
                                <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                                  {t("fillRequiredToSave")}
                                </span>
                              </>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2">
                            {variant._id ? (
                              <button
                                type="button"
                                onClick={() => handleCancelVariantEdits(variant)}
                                className="btn-secondary h-10 cursor-pointer px-4"
                              >
                                {ts("action.cancel")}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => handleSaveVariant(variant)}
                              className="btn-primary h-10 cursor-pointer px-4"
                            >
                              <Check className="h-4 w-4" /> {t("saveVariant")}
                            </button>
                          </div>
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

          <div className="flex flex-col gap-6">
            <SectionCard title={t("section.organization")} description={t("section.organizationHint")} icon={<Tag className="h-[18px] w-[18px]" />}>
              <div className="flex flex-col gap-4">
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

            <SectionCard title={t("section.status")} description={t("section.statusHint")} icon={<Check className="h-[18px] w-[18px]" />}>
              <div className="flex flex-col gap-4">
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
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={productForm.tax}
                      onChange={(event) => updateProduct("tax", event.target.value)}
                      placeholder="0"
                      className={`${fieldClass} pe-8`}
                    />
                    <span
                      className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[13px] font-medium"
                      style={{ color: "var(--text-muted)" }}
                    >
                      %
                    </span>
                  </div>
                </Field>
              </div>
            </SectionCard>

            <SectionCard title={t("section.tags")} description={t("section.tagsHint")} icon={<Tag className="h-[18px] w-[18px]" />}>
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
                  className="btn-primary h-10 w-10 shrink-0 cursor-pointer rounded-lg px-0"
                  style={{ opacity: tagInput.trim() ? undefined : 0.55 }}
                  aria-label={ts("action.add")}
                >
                  <Plus className="h-[18px] w-[18px]" strokeWidth={2.25} style={{ color: "var(--accent-text)" }} />
                </button>
              </div>
              {productForm.tag_names.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {productForm.tag_names.map((tagName) => (
                    <span
                      key={tagName}
                      className="inline-flex items-center gap-2 rounded-full py-1 ps-3 pe-2 text-[12px] font-medium"
                      style={{ backgroundColor: "var(--accent-soft)", border: "1px solid color-mix(in srgb, var(--accent) 20%, transparent)", color: "var(--accent)" }}
                    >
                      {tagName}
                      <button
                        type="button"
                        onClick={() => removeTag(tagName)}
                        className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full transition-colors duration-150"
                        style={{ color: "var(--accent)" }}
                        onMouseEnter={(event) => {
                          event.currentTarget.style.backgroundColor = "color-mix(in srgb, var(--accent) 16%, transparent)";
                        }}
                        onMouseLeave={(event) => {
                          event.currentTarget.style.backgroundColor = "transparent";
                        }}
                        aria-label={`${ts("action.remove")} ${tagName}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-[12px]" style={{ color: "var(--text-muted)" }}>{t("section.noTags")}</p>
              )}
            </SectionCard>

            <SectionCard title={t("form.perishable")} description={t("form.perishableHint")} icon={<Clock3 className="h-[18px] w-[18px]" />}>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg p-3 transition-colors duration-150 hover:bg-row-hover" style={{ border: "1px solid var(--border-color)", backgroundColor: "var(--bg-input)" }}>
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
                <span className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>{t("form.perishable")}</span>
              </label>
              <div
                aria-hidden={!productForm.isPerishable}
                className={`overflow-hidden transition-[max-height,opacity,margin] duration-200 ease-in-out ${productForm.isPerishable ? "mt-3 max-h-72 opacity-100" : "mt-0 max-h-0 opacity-0"}`}
              >
                <div className="rounded-lg border p-3" style={{ borderColor: "color-mix(in srgb, var(--accent) 22%, var(--border-color))", backgroundColor: "var(--bg-input)" }}>
                  <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-3">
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
                  <p className="mt-2 text-[12px] leading-4" style={{ color: "var(--text-muted)" }}>{t("form.expiryHint")}</p>
                </div>
              </div>
            </SectionCard>
          </div>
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
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 backdrop-blur-sm"
          style={{ backgroundColor: "var(--sidebar-overlay)" }}
        >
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
              <button type="button" onClick={() => setDeleteTarget(null)} className="btn-secondary h-10 flex-1 cursor-pointer">
                {ts("action.cancel")}
              </button>
              <button type="button" onClick={confirmRemoveVariant} className="btn-danger h-10 flex-1 cursor-pointer">
                {ts("action.delete")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
