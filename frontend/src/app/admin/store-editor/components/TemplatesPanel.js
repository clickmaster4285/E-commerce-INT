"use client";

/* ==========================================================
   STORE EDITOR — Templates (storefront ka design chuno)
   ----------------------------------------------------------
   List backend GET /theme/schema → storeTemplates se (config/storeTemplates.js).
   Template badalna sirf draft.templateId badalta hai → preview foran naya
   design dikhata hai, Publish ke baad customers ko. Colors, fonts, menus,
   content wahi rehte hain.
   ========================================================== */

import { Check } from "lucide-react";
import { useThemeEditorStore } from "../useThemeEditorStore";

const DEFAULT_ID = "default";

// Chhota wireframe thumbnail (images ke bina) — header, banner, product grid
function TemplateThumb() {
  return (
    <div aria-hidden="true" className="space-y-1.5 rounded-lg border border-line bg-page p-2">
      <div className="flex items-center gap-1">
        <span className="h-2 w-6 rounded-sm bg-accent/60" />
        <span className="h-1.5 flex-1 rounded-sm bg-line" />
      </div>
      <div className="h-8 rounded-md bg-accent-soft" />
      <div className="grid grid-cols-4 gap-1">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className="h-5 rounded-sm bg-subtle" />
        ))}
      </div>
    </div>
  );
}

export function TemplatesPanel({ schema }) {
  const draft = useThemeEditorStore((s) => s.draft);
  const setTemplate = useThemeEditorStore((s) => s.setTemplate);
  const templates = schema?.storeTemplates || [];
  if (!draft) return null;
  const activeId = draft.templateId || DEFAULT_ID;

  const choose = (template) => {
    if (template.id === activeId) return;
    const allowed = Array.isArray(template.sectionTypes) ? template.sectionTypes : null;
    const dropped = allowed ? (draft.order || []).filter((id) => !allowed.includes(draft.sections?.[id]?.type)).length : 0;
    const note = dropped ? `\n\n${dropped} homepage section(s) aren't available in this template and will be removed.` : "";
    if (!window.confirm(`Switch to the "${template.name}" template?${note}\n\nYour colors, fonts, menus and content stay the same. You can undo this.`)) return;
    setTemplate(template);
  };

  return (
    <div className="space-y-3">
      <p className="px-1 text-[11px] text-fg-muted">
        A template sets your store&apos;s overall design. Everything you customize (colors, fonts, sections, menus) is applied on top of it.
      </p>
      {templates.map((template) => {
        const active = template.id === activeId;
        return (
          <div
            key={template.id}
            className={`rounded-xl border p-3 transition ${active ? "border-accent bg-accent-soft/40" : "border-line bg-card hover:border-fg-muted"}`}
          >
            <TemplateThumb />
            <div className="mt-2.5 flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-fg">{template.name}</p>
                {template.description ? <p className="mt-0.5 text-xs text-fg-muted">{template.description}</p> : null}
              </div>
              {active ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-fg">
                  <Check size={12} /> Current
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => choose(template)}
                  className="inline-flex h-8 shrink-0 items-center rounded-lg border border-line px-3 text-xs font-semibold text-fg hover:bg-subtle"
                >
                  Use template
                </button>
              )}
            </div>
          </div>
        );
      })}
      {templates.length <= 1 ? <p className="px-1 text-[11px] text-fg-muted">More templates are coming soon.</p> : null}
    </div>
  );
}
