"use client";

// ==========================================
// LANGUAGE SWITCHER — dropdown for the user storefront header
// ==========================================
// Writes the shared `lang` cookie and switches the whole site instantly.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Languages, Check } from "lucide-react";
import { useTranslation } from "@/i18n/LanguageProvider";
import LanguageTransition from "@/components/common/LanguageTransition";

export default function LanguageSwitcher({ className = "", triggerProps = null }) {
  const { locale, locales, changeLocale, t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState(null);
  // Target locale while a switch is in flight — the curtain is mounted for it.
  const [switchingTo, setSwitchingTo] = useState(null);
  const ref = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = 190;
    const isRtl = trigger.closest("[dir='rtl']") || document.documentElement.dir === "rtl";
    const alignedLeft = isRtl ? rect.left : rect.right - width;
    setMenuPosition({
      left: Math.max(8, Math.min(alignedLeft, window.innerWidth - width - 8)),
      top: rect.bottom + 8,
    });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!ref.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleViewportChange = () => updateMenuPosition();
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [open, updateMenuPosition]);

  const current = locales.find((l) => l.code === locale) || locales[0];

  return (
    <div
      className={`relative ${className}`}
      ref={ref}
    >
      <button
        type="button"
        // Store editor part (data-sf-part="language") — wahi button style hota hai
        {...triggerProps}
        ref={triggerRef}
        onClick={() => {
          const nextOpen = !open;
          if (nextOpen) updateMenuPosition();
          setOpen(nextOpen);
        }}
        title={t("switcher.title")}
        aria-label={t("switcher.label")}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-9 shrink-0 items-center justify-center gap-2 rounded-full border border-user-line px-2.5 text-[13px] font-medium transition-all duration-200 hover:border-user-line-hover hover:bg-user-hover active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-user-accent focus-visible:ring-offset-2 focus-visible:ring-offset-user-card pointer-coarse:h-10 sm:h-10"
        style={{ color: "var(--user-text)" }}
      >
        <Languages size={16} strokeWidth={1.8} style={{ color: "var(--user-text-muted)" }} />
        <span className="hidden sm:inline">
          {current.nativeLabel}
        </span>
      </button>

      {open && menuPosition && typeof document !== "undefined" && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          className="fixed z-[10000] min-w-[190px] overflow-hidden rounded-lg border py-1 shadow-xl"
          style={{
            left: menuPosition.left,
            top: menuPosition.top,
            maxHeight: `calc(100vh - ${menuPosition.top}px - 8px)`,
            backgroundColor: "var(--user-bg-elevated)",
            borderColor: "var(--user-border)",
          }}
        >
          {locales.map((l) => {
            const isActive = l.code === locale;
            return (
              <button
                key={l.code}
                type="button"
                role="option"
                aria-selected={isActive}
                onClick={() => {
                  setOpen(false);
                  if (l.code === locale) return;
                  setSwitchingTo(l.code);
                }}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-[13px] transition-colors duration-150"
                style={{
                  color: isActive ? "var(--user-accent)" : "var(--user-text)",
                  backgroundColor: isActive ? "var(--user-accent-soft)" : "transparent",
                }}
                onMouseEnter={(e) => {
                  if (!isActive) e.currentTarget.style.backgroundColor = "var(--user-bg-hover)";
                }}
                onMouseLeave={(e) => {
                  if (!isActive) e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">{l.nativeLabel}</span>
                  {l.nativeLabel !== l.label && (
                    <span className="text-[11px]" style={{ color: "var(--user-text-muted)" }}>
                      {l.label}
                    </span>
                  )}
                </span>
                {isActive && <Check size={14} strokeWidth={2.5} className="shrink-0" />}
              </button>
            );
          })}
        </div>,
        document.body
      )}

      {switchingTo && (
        <LanguageTransition
          locale={switchingTo}
          variant="user"
          onSwitch={() => changeLocale(switchingTo)}
          onComplete={() => setSwitchingTo(null)}
        />
      )}
    </div>
  );
}
