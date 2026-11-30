"use client";

/* ==========================================================
   STORE EDITOR — sidebar panels
   SectionList (drag reorder + badges) · SectionSettings (Content /
   blocks / Style groups) · ThemeSettings (search + collapsible groups)
   · MenuEditor · VersionsPanel
   Drag: framer-motion Reorder (pehle se dependency).
   ========================================================== */

import { useEffect, useMemo, useRef, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  History,
  Loader2,
  Monitor,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { useThemeEditorStore, defaultsOf, randomId } from "../useThemeEditorStore";
import { SettingField, LinkInput, inputCls, humanize, linkTypeLabel } from "./fields";
import { menuItemErrors } from "../draftIssues";
import { catalogOf, sectionLabel, blockTitle } from "./sectionCatalog";

// Schema `showIf: { key, equals }` — dependent field sirf tab dikhe (value missing → field default)
function isVisible(field, values, fields) {
  if (!field?.showIf) return true;
  const dep = fields.find((f) => f.key === field.showIf.key);
  const current = values?.[field.showIf.key] ?? dep?.default;
  return current === field.showIf.equals;
}

const iconBtn =
  "inline-flex h-7 w-7 items-center justify-center rounded-md text-fg-muted transition hover:bg-subtle hover:text-fg disabled:opacity-30";

/** Collapsible group (Content / Style / theme groups) */
export function Collapsible({ title, subtitle, open, onToggle, children, badge }) {
  return (
    <section className="rounded-xl border border-line bg-card">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-start"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-fg-secondary">
            {title}
            {badge}
          </span>
          {subtitle ? <span className="mt-0.5 block truncate text-[11px] font-normal normal-case tracking-normal text-fg-muted">{subtitle}</span> : null}
        </span>
        <ChevronDown size={15} className={`shrink-0 text-fg-muted transition-transform ${open ? "" : "-rotate-90 rtl:rotate-90"}`} />
      </button>
      {open ? <div className="space-y-4 border-t border-line px-3 pb-4 pt-3">{children}</div> : null}
    </section>
  );
}

// Local open/closed state — har group alag
function useOpenGroups(initial = {}) {
  const [open, setOpen] = useState(initial);
  const toggle = (key) => setOpen((o) => ({ ...o, [key]: !o[key] }));
  return [open, toggle, setOpen];
}

function VisibilityBadges({ section }) {
  const vis = section.style?.visibility;
  return (
    <>
      {section.disabled ? (
        <span className="inline-flex items-center gap-0.5 rounded bg-subtle px-1 py-0.5 text-[10px] font-semibold text-fg-muted" title="Hidden">
          <EyeOff size={10} /> Hidden
        </span>
      ) : null}
      {!section.disabled && vis === "desktop" ? (
        <span className="inline-flex items-center rounded bg-info-soft px-1 py-0.5 text-info" title="Desktop only">
          <Monitor size={10} />
        </span>
      ) : null}
      {!section.disabled && vis === "mobile" ? (
        <span className="inline-flex items-center rounded bg-info-soft px-1 py-0.5 text-info" title="Mobile only">
          <Smartphone size={10} />
        </span>
      ) : null}
    </>
  );
}

// ───────────────────────── Section list ─────────────────────────
function SectionRow({ id, section, label, selected, isFirst, isLast }) {
  const controls = useDragControls();
  // Duplicate / remove section settings panel me hain (row compact rehti hai)
  const select = useThemeEditorStore((s) => s.select);
  const toggleSection = useThemeEditorStore((s) => s.toggleSection);
  const moveSection = useThemeEditorStore((s) => s.moveSection);
  const Icon = catalogOf(section.type).icon;
  return (
    <Reorder.Item
      value={id}
      dragListener={false}
      dragControls={controls}
      className={`group flex items-center gap-1 rounded-lg border px-1 py-1 text-sm transition ${
        selected ? "border-accent bg-accent-soft" : "border-transparent bg-card hover:border-line hover:bg-card-alt"
      }`}
    >
      <button
        type="button"
        onPointerDown={(e) => controls.start(e)}
        className="cursor-grab touch-none rounded p-1 text-fg-muted opacity-60 hover:opacity-100 active:cursor-grabbing"
        aria-label="Drag to reorder"
      >
        <GripVertical size={14} />
      </button>
      <button
        type="button"
        onClick={() => select({ kind: "section", id })}
        className="flex min-w-0 flex-1 items-center gap-2 py-0.5 text-start"
      >
        <Icon size={14} className={`shrink-0 ${selected ? "text-accent" : "text-fg-muted"}`} />
        <span className={`min-w-0 flex-1 truncate font-medium ${section.disabled ? "text-fg-muted" : "text-fg"}`}>{label}</span>
        <VisibilityBadges section={section} />
      </button>
      <div className="flex shrink-0 items-center opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        <button type="button" className={iconBtn} disabled={isFirst} onClick={() => moveSection(id, -1)} aria-label="Move up">
          <ArrowUp size={13} />
        </button>
        <button type="button" className={iconBtn} disabled={isLast} onClick={() => moveSection(id, 1)} aria-label="Move down">
          <ArrowDown size={13} />
        </button>
        <button type="button" className={iconBtn} onClick={() => toggleSection(id)} aria-label={section.disabled ? "Show" : "Hide"} title={section.disabled ? "Show" : "Hide"}>
          {section.disabled ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      </div>
    </Reorder.Item>
  );
}

// Header / footer / announcement — theme settings me hain; list me shortcut rows
const FIXED_ROWS_TOP = [
  { group: "announcement", label: "Announcement bar" },
  { group: "header", label: "Header" },
  { group: "navigation", label: "Navigation bar" },
];
const FIXED_ROWS_BOTTOM = [{ group: "footer", label: "Footer" }];

function FixedRow({ label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg border border-transparent px-2.5 py-1.5 text-start text-sm text-fg-secondary transition hover:border-line hover:bg-card-alt hover:text-fg"
    >
      <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      <ChevronRight size={14} className="text-fg-muted rtl:rotate-180" />
    </button>
  );
}

export function SectionList({ schema, onAddSection, onOpenGlobal }) {
  const draft = useThemeEditorStore((s) => s.draft);
  const selected = useThemeEditorStore((s) => s.selected);
  const setOrder = useThemeEditorStore((s) => s.setOrder);
  if (!draft) return null;

  const full = draft.order.length >= schema.limits.maxSections;
  const visibleOrder = draft.order.filter((id) => draft.sections[id]);
  const hasGlobal = (g) => Boolean(schema.globalSettings?.[g]);

  return (
    <div className="space-y-3">
      {onOpenGlobal ? (
        <div className="space-y-0.5">
          {FIXED_ROWS_TOP.filter((r) => hasGlobal(r.group)).map((r) => (
            <FixedRow key={r.group} label={r.label} onClick={() => onOpenGlobal(r.group)} />
          ))}
        </div>
      ) : null}

      <div className="flex items-center justify-between px-1">
        <p className="text-[11px] font-bold uppercase tracking-wider text-fg-muted">Homepage sections</p>
        <span className="text-[11px] tabular-nums text-fg-muted">
          {draft.order.length}/{schema.limits.maxSections}
        </span>
      </div>

      {visibleOrder.length ? (
        <Reorder.Group axis="y" values={draft.order} onReorder={setOrder} className="space-y-0.5">
          {visibleOrder.map((id, index) => (
            <SectionRow
              key={id}
              id={id}
              section={draft.sections[id]}
              label={sectionLabel(schema, draft.sections[id])}
              selected={selected?.kind === "section" && selected.id === id}
              isFirst={index === 0}
              isLast={index === visibleOrder.length - 1}
            />
          ))}
        </Reorder.Group>
      ) : (
        <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-xs text-fg-muted">No sections yet. Add your first one.</p>
      )}

      <button
        type="button"
        disabled={full}
        onClick={() => onAddSection?.()}
        className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-line text-sm font-semibold text-accent transition hover:border-accent hover:bg-accent-soft disabled:opacity-50"
      >
        <Plus size={15} /> Add section
      </button>

      {onOpenGlobal ? (
        <div className="space-y-0.5 border-t border-line pt-3">
          {FIXED_ROWS_BOTTOM.filter((r) => hasGlobal(r.group)).map((r) => (
            <FixedRow key={r.group} label={r.label} onClick={() => onOpenGlobal(r.group)} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ───────────────────────── Section settings ─────────────────────────
const swap = (list, i, j) => {
  const copy = [...list];
  [copy[i], copy[j]] = [copy[j], copy[i]];
  return copy;
};

function BlocksEditor({ id, section, def, maxBlocks }) {
  const setBlocks = useThemeEditorStore((s) => s.setBlocks);
  const blocks = section.blocks || [];
  // Ek waqt me ek block khula (lambi list chhoti rehti hai); naya block khud khulta hai
  const [openId, setOpenId] = useState(blocks.length === 1 ? blocks[0].id : null);
  const update = (i, key, value) =>
    setBlocks(id, blocks.map((b, j) => (j === i ? { ...b, settings: { ...b.settings, [key]: value } } : b)));
  const add = () => {
    const block = { id: randomId("b"), settings: defaultsOf(def.settings) };
    setBlocks(id, [...blocks, block]);
    setOpenId(block.id);
  };
  const duplicate = (i) => {
    const copy = { ...JSON.parse(JSON.stringify(blocks[i])), id: randomId("b") };
    setBlocks(id, [...blocks.slice(0, i + 1), copy, ...blocks.slice(i + 1)]);
    setOpenId(copy.id);
  };
  return (
    <div className="space-y-2">
      {blocks.length === 0 ? <p className="text-xs text-fg-muted">No {def.label.toLowerCase()}s yet.</p> : null}
      {blocks.map((block, i) => {
        const open = openId === block.id;
        return (
          <div key={block.id} className={`rounded-lg border ${open ? "border-accent/40 bg-card-alt" : "border-line bg-card-alt"}`}>
            <div className="flex items-center gap-1 px-2 py-1.5">
              <button
                type="button"
                onClick={() => setOpenId(open ? null : block.id)}
                aria-expanded={open}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-start"
              >
                <ChevronDown size={13} className={`shrink-0 text-fg-muted transition-transform ${open ? "" : "-rotate-90 rtl:rotate-90"}`} />
                <span className="truncate text-xs font-semibold text-fg">{blockTitle(def, block, i)}</span>
              </button>
              <button type="button" className={iconBtn} disabled={i === 0} onClick={() => setBlocks(id, swap(blocks, i, i - 1))} aria-label="Move up">
                <ArrowUp size={13} />
              </button>
              <button type="button" className={iconBtn} disabled={i === blocks.length - 1} onClick={() => setBlocks(id, swap(blocks, i, i + 1))} aria-label="Move down">
                <ArrowDown size={13} />
              </button>
              <button type="button" className={iconBtn} disabled={blocks.length >= maxBlocks} onClick={() => duplicate(i)} aria-label="Duplicate" title="Duplicate">
                <Copy size={12} />
              </button>
              <button type="button" className={`${iconBtn} hover:text-danger`} onClick={() => setBlocks(id, blocks.filter((_, j) => j !== i))} aria-label="Remove" title="Remove">
                <Trash2 size={13} />
              </button>
            </div>
            {open ? (
              <div className="space-y-3 border-t border-line px-3 pb-3 pt-3">
                {def.settings
                  .filter((field) => isVisible(field, block.settings, def.settings))
                  .map((field) => (
                    <SettingField key={field.key} field={field} value={block.settings?.[field.key]} onChange={(v) => update(i, field.key, v)} />
                  ))}
              </div>
            ) : null}
          </div>
        );
      })}
      <button
        type="button"
        disabled={blocks.length >= maxBlocks}
        onClick={add}
        className="inline-flex h-8 items-center gap-1.5 text-xs font-semibold text-accent disabled:opacity-50"
      >
        <Plus size={13} /> Add {def.label.toLowerCase()}
        <span className="font-normal text-fg-muted">
          ({blocks.length}/{maxBlocks})
        </span>
      </button>
    </div>
  );
}

const hasStyle = (style) => Boolean(style && Object.values(style).some((v) => v !== null && v !== undefined && v !== "" && v !== "none" && v !== "all"));

export function SectionSettings({ schema, id, onBack }) {
  const draft = useThemeEditorStore((s) => s.draft);
  const setSectionSetting = useThemeEditorStore((s) => s.setSectionSetting);
  const updateDraft = useThemeEditorStore((s) => s.update);
  const setSectionStyle = useThemeEditorStore((s) => s.setSectionStyle);
  const duplicateSection = useThemeEditorStore((s) => s.duplicateSection);
  const removeSection = useThemeEditorStore((s) => s.removeSection);
  const toggleSection = useThemeEditorStore((s) => s.toggleSection);
  const section = draft?.sections?.[id];
  const [open, toggle] = useOpenGroups({ content: true, blocks: true, style: hasStyle(section?.style) });
  if (!section) return null;
  const def = schema.sectionTypes[section.type];
  const counts = draft.order.filter((x) => draft.sections[x]?.type === section.type).length;
  const Icon = catalogOf(section.type).icon;
  const contentFields = def ? def.settings.filter((field) => isVisible(field, section.settings, def.settings)) : [];
  // Setting badalne se blocks dikhne lagein (jaise Featured products → "My own tabs") aur list khali ho →
  // schema ke `blocks.defaults` se shuru karo (khali list nahi). Ek hi undo step.
  const changeSetting = (key, value) => {
    const next = { ...section.settings, [key]: value };
    const seed = def?.blocks?.defaults?.length && !(section.blocks || []).length && isVisible(def.blocks, next, def.settings);
    if (!seed) {
      setSectionSetting(id, key, value);
      return;
    }
    updateDraft((d) => {
      const s = d.sections[id];
      if (!s) return;
      s.settings = { ...(s.settings || {}), [key]: value };
      s.blocks = def.blocks.defaults.map((values) => ({ id: randomId("b"), settings: { ...defaultsOf(def.blocks.settings), ...values } }));
    });
  };
  const showBlocks = def?.blocks && isVisible(def.blocks, section.settings, def.settings);

  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-semibold text-fg-muted hover:text-fg">
        <ChevronLeft size={14} className="rtl:rotate-180" /> Sections
      </button>
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <Icon size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-bold text-fg">{def?.label || section.type}</h2>
          <div className="flex items-center gap-1">
            <VisibilityBadges section={section} />
          </div>
        </div>
        <div className="flex items-center">
          <button type="button" className={iconBtn} onClick={() => toggleSection(id)} title={section.disabled ? "Show" : "Hide"}>
            {section.disabled ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
          <button
            type="button"
            className={iconBtn}
            disabled={!def || counts >= def.limit}
            onClick={() => duplicateSection(id, def?.limit)}
            title="Duplicate"
          >
            <Copy size={14} />
          </button>
        </div>
      </div>

      {!def ? (
        <p className="text-sm text-warning">This section type is no longer supported and will be removed when you save.</p>
      ) : (
        <>
          <Collapsible title="Content" open={open.content} onToggle={() => toggle("content")}>
            {contentFields.length === 0 && !def.blocks ? (
              <p className="text-xs text-fg-muted">This section uses your store data automatically. Reorder or hide it from the list, or style it below.</p>
            ) : null}
            {contentFields.map((field) => (
              <SettingField
                key={field.key}
                field={field}
                value={section.settings?.[field.key]}
                onChange={(v) => changeSetting(field.key, v)}
                linkTypes={schema.linkTypes}
              />
            ))}
            {section.type === "hero_banners" && def.blocks && !showBlocks ? (
              <p className="rounded-lg bg-info-soft px-3 py-2 text-xs text-info">
                Slides come from{" "}
                <a href="/admin/banners" target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                  Admin / Banners
                </a>
                . Switch &quot;Slides from&quot; to Custom to build slides here.
              </p>
            ) : null}
          </Collapsible>

          {showBlocks ? (
            <Collapsible
              title={`${def.blocks.label}s`}
              open={open.blocks}
              onToggle={() => toggle("blocks")}
              badge={<span className="rounded bg-subtle px-1.5 text-[10px] tabular-nums text-fg-muted">{(section.blocks || []).length}</span>}
            >
              <BlocksEditor id={id} section={section} def={def.blocks} maxBlocks={schema.limits.maxBlocks} />
            </Collapsible>
          ) : null}

          {schema.sectionStyle?.length ? (
            <Collapsible title="Style" subtitle="Background, spacing, show on mobile / desktop" open={open.style} onToggle={() => toggle("style")}>
              {schema.sectionStyle.map((field) => (
                <SettingField key={field.key} field={field} value={section.style?.[field.key]} onChange={(v) => setSectionStyle(id, field.key, v)} />
              ))}
            </Collapsible>
          ) : null}
        </>
      )}

      <button
        type="button"
        onClick={() => {
          if (window.confirm("Remove this section?")) {
            removeSection(id);
            onBack();
          }
        }}
        className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold text-danger transition hover:bg-danger-soft"
      >
        <Trash2 size={14} /> Remove section
      </button>
    </div>
  );
}

// ───────────────────────── Theme settings ─────────────────────────
const GROUP_LABELS = {
  colors: "Colors",
  darkColors: "Dark mode colors",
  navigation: "Navigation bar",
  buttons: "Buttons",
  cards: "Product cards",
  badges: "Product badges",
  animations: "Animations",
  typography: "Typography",
  layout: "Layout",
  branding: "Branding",
  announcement: "Announcement bar",
  header: "Header",
  footer: "Footer",
  conversion: "Conversion boosters",
  popup: "Popup",
};
const GROUP_HINTS = {
  colors: "Accent, background, text and borders",
  darkColors: "Used when a shopper switches to dark mode",
  navigation: "Categories shown, alignment, mega menu, color",
  buttons: "Shape, outline, uppercase, hover effect",
  cards: "Card style, image shape, what each card shows",
  badges: "Deal and stock badges on product cards",
  animations: "Sections fade or slide in while scrolling",
  typography: "Fonts, heading weight and size, text size",
  layout: "Corner radius",
  branding: "Favicon",
  announcement: "Message bar above the header",
  header: "Logo position, color, search, icons",
  footer: "Text, columns, newsletter, color",
  conversion: "WhatsApp button, low stock",
  popup: "Newsletter / promo popup",
};
const COLOR_LABELS = {
  accent: "Accent (buttons, links)",
  accentHover: "Accent hover",
  accentText: "Text on accent",
  background: "Page background (light mode)",
  card: "Cards (light mode)",
  text: "Text (light mode)",
  border: "Borders (light mode)",
};

function PresetCard({ preset, active, onApply }) {
  const c = preset.settings?.colors || {};
  const swatches = [c.background || "#eff0f5", c.card || "#ffffff", c.accent || "#f97316", c.text || "#0a0a0a"];
  const font = preset.settings?.typography?.headingFont;
  return (
    <button
      type="button"
      onClick={onApply}
      className={`flex flex-col gap-2 rounded-lg border p-2.5 text-start transition hover:border-accent ${active ? "border-accent bg-accent-soft" : "border-line bg-card-alt"}`}
    >
      <span className="flex overflow-hidden rounded-md border border-line">
        {swatches.map((color, i) => (
          <span key={i} className="h-6 flex-1" style={{ backgroundColor: color }} />
        ))}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-bold text-fg" style={font ? { fontFamily: `"${font}", system-ui` } : undefined}>
          {preset.name}
        </span>
        <span className="block truncate text-[10px] text-fg-muted">{preset.description}</span>
      </span>
    </button>
  );
}

const sameValues = (a = {}, b = {}) => Object.keys(b).every((k) => (a[k] ?? null) === (b[k] ?? null));
const fieldLabel = (group, field) => (group === "colors" ? COLOR_LABELS[field.key] || field.label : field.label) || humanize(field.key);

export function ThemeSettings({ schema, focusGroup = null, onFocusHandled }) {
  const draft = useThemeEditorStore((s) => s.draft);
  const setGlobalSetting = useThemeEditorStore((s) => s.setGlobalSetting);
  const applyPreset = useThemeEditorStore((s) => s.applyPreset);
  const [query, setQuery] = useState("");
  const [open, toggle, setOpen] = useOpenGroups({ presets: true });
  const groupRefs = useRef({});

  // Section list ke "Header / Footer" row se aaye → wo group khol kar scroll
  useEffect(() => {
    if (!focusGroup) return;
    setOpen((o) => ({ ...o, [focusGroup]: true }));
    const t = setTimeout(() => {
      groupRefs.current[focusGroup]?.scrollIntoView({ block: "start", behavior: "smooth" });
      onFocusHandled?.();
    }, 30);
    return () => clearTimeout(t);
  }, [focusGroup, setOpen, onFocusHandled]);

  const q = query.trim().toLowerCase();
  const groups = useMemo(
    () =>
      Object.entries(schema.globalSettings).map(([group, fields]) => {
        const title = GROUP_LABELS[group] || humanize(group);
        const groupMatch = q && title.toLowerCase().includes(q);
        const matches = !q || groupMatch ? fields : fields.filter((f) => fieldLabel(group, f).toLowerCase().includes(q));
        return { group, fields, title, matches };
      }),
    [schema, q],
  );
  if (!draft) return null;

  const presets = schema.presets || [];
  const activePreset = presets.find((p) =>
    Object.entries(p.settings || {}).every(([group, values]) => sameValues(draft.settings?.[group], values)),
  );
  const visibleGroups = groups.filter((g) => g.matches.length);
  const showPresets = presets.length && (!q || "theme styles presets".includes(q));

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search settings (e.g. font, sticky, WhatsApp)"
          className={`${inputCls} ps-8 pe-8`}
        />
        {query ? (
          <button type="button" onClick={() => setQuery("")} className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-fg-muted hover:text-fg" aria-label="Clear search">
            <X size={13} />
          </button>
        ) : null}
      </div>

      {showPresets ? (
        <Collapsible title="Theme styles" subtitle="One click sets colors, fonts and corners" open={Boolean(q) || open.presets} onToggle={() => toggle("presets")}>
          <p className="text-[11px] text-fg-muted">Your sections and content stay the same, and you can undo anytime.</p>
          <div className="grid grid-cols-2 gap-2">
            {presets.map((preset) => (
              <PresetCard key={preset.id} preset={preset} active={activePreset?.id === preset.id} onApply={() => applyPreset(preset)} />
            ))}
          </div>
        </Collapsible>
      ) : null}

      {visibleGroups.map(({ group, fields, title, matches }) => (
        <div key={group} ref={(el) => (groupRefs.current[group] = el)} className="scroll-mt-2">
          <Collapsible title={title} subtitle={GROUP_HINTS[group]} open={Boolean(q) || Boolean(open[group])} onToggle={() => toggle(group)}>
            {group === "colors" ? <p className="text-[11px] text-fg-muted">Empty = built-in color. Background, card, text and border apply to light mode; set dark mode in “Dark mode colors”.</p> : null}
            {group === "darkColors" ? <p className="text-[11px] text-fg-muted">Empty = built-in dark colors. Accent empty = same accent as light mode.</p> : null}
            {group === "animations" ? <p className="text-[11px] text-fg-muted">Works in Chrome, Edge and Safari. Shoppers who turn off motion in their device settings never see it.</p> : null}
            {matches
              .filter((field) => isVisible(field, draft.settings?.[group], fields))
              .map((field) => (
                <SettingField
                  key={field.key}
                  field={{ ...field, label: fieldLabel(group, field) }}
                  value={draft.settings?.[group]?.[field.key]}
                  onChange={(v) => setGlobalSetting(group, field.key, v)}
                  linkTypes={schema.linkTypes}
                />
              ))}
          </Collapsible>
        </div>
      ))}

      {q && !visibleGroups.length && !showPresets ? (
        <p className="py-8 text-center text-sm text-fg-muted">No settings match &ldquo;{query}&rdquo;.</p>
      ) : null}
    </div>
  );
}

// ───────────────────────── Menus ─────────────────────────
const MENU_IMAGE_FIELD = { key: "image", type: "image", label: "Image (mega menu tile)", default: "" };

const newMenuItem = () => ({ id: randomId("m"), label: "", link: { type: "home" }, children: [] });

// Label input + "required" message (khali label backend reject karta hai)
function MenuLabelInput({ value, onChange, placeholder, autoFocus, error }) {
  return (
    <div className="min-w-0 flex-1">
      <input
        className={`${inputCls} ${error ? "border-warning focus:border-warning focus:ring-warning/20" : ""}`}
        placeholder={placeholder}
        maxLength={60}
        value={value}
        autoFocus={autoFocus}
        aria-invalid={Boolean(error)}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? <p className="mt-1 text-[11px] font-medium text-warning">{error}</p> : null}
    </div>
  );
}

function MenuItemCard({ item, index, count, open, onToggle, onPatch, onMove, onRemove, allowChildren, childImages, childLabel, canAdd, autoFocusId, onAdded }) {
  const errors = menuItemErrors(item);
  const children = item.children || [];
  const childErrors = children.filter((c) => Object.keys(menuItemErrors(c)).length).length;
  const problems = Object.keys(errors).length + childErrors;
  const patchChild = (j, next) => onPatch({ children: children.map((c, k) => (k === j ? { ...c, ...next } : c)) });
  const moveChild = (j, d) => {
    const k = j + d;
    if (k < 0 || k >= children.length) return;
    const copy = [...children];
    [copy[j], copy[k]] = [copy[k], copy[j]];
    onPatch({ children: copy });
  };

  return (
    <li className={`overflow-hidden rounded-xl border bg-card transition ${problems ? "border-warning/60" : "border-line"} ${open ? "shadow-sm" : ""}`}>
      {/* Summary row — click = khol/band */}
      <div className="flex items-center gap-1 pe-1.5">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-start">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-subtle text-[11px] font-bold text-fg-secondary">{index + 1}</span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-sm font-semibold ${item.label?.trim() ? "text-fg" : "italic text-fg-muted"}`}>
              {item.label?.trim() || "Untitled link"}
            </span>
            <span className="block truncate text-[11px] text-fg-muted">
              {linkTypeLabel(item.link?.type || "none")}
              {children.length ? ` · ${children.length} sub-link${children.length > 1 ? "s" : ""}` : ""}
            </span>
          </span>
          {problems ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-bold text-warning">
              <CircleAlert size={11} /> {problems}
            </span>
          ) : null}
          <ChevronDown size={15} className={`shrink-0 text-fg-muted transition ${open ? "rotate-180" : ""}`} />
        </button>
        <button type="button" className={iconBtn} onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move up" title="Move up">
          <ArrowUp size={13} />
        </button>
        <button type="button" className={iconBtn} onClick={() => onMove(1)} disabled={index === count - 1} aria-label="Move down" title="Move down">
          <ArrowDown size={13} />
        </button>
        <button type="button" className={`${iconBtn} hover:text-danger`} onClick={onRemove} aria-label="Remove link" title="Remove link">
          <Trash2 size={13} />
        </button>
      </div>

      {open ? (
        <div className="space-y-3 border-t border-line bg-card-alt px-3 py-3">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-fg-secondary">Label</span>
            <MenuLabelInput
              value={item.label}
              placeholder="e.g. Shop all"
              autoFocus={autoFocusId === item.id}
              error={errors.label}
              onChange={(label) => onPatch({ label })}
            />
          </label>
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-fg-secondary">Links to</span>
            <LinkInput value={item.link} onChange={(link) => onPatch({ link })} />
          </div>

          {allowChildren ? (
            <div className="space-y-2">
              {children.length ? <span className="block text-xs font-semibold text-fg-secondary">Sub-links</span> : null}
              {children.map((child, j) => {
                const ce = menuItemErrors(child);
                return (
                  <div key={child.id} className={`space-y-2 rounded-lg border bg-card p-2.5 ${Object.keys(ce).length ? "border-warning/60" : "border-line"}`}>
                    <div className="flex items-start gap-1">
                      <MenuLabelInput
                        value={child.label}
                        placeholder="Sub-link label"
                        autoFocus={autoFocusId === child.id}
                        error={ce.label}
                        onChange={(label) => patchChild(j, { label })}
                      />
                      <button type="button" className={`${iconBtn} mt-1`} onClick={() => moveChild(j, -1)} disabled={j === 0} aria-label="Move sub-link up">
                        <ArrowUp size={12} />
                      </button>
                      <button type="button" className={`${iconBtn} mt-1`} onClick={() => moveChild(j, 1)} disabled={j === children.length - 1} aria-label="Move sub-link down">
                        <ArrowDown size={12} />
                      </button>
                      <button
                        type="button"
                        className={`${iconBtn} mt-1 hover:text-danger`}
                        onClick={() => onPatch({ children: children.filter((_, k) => k !== j) })}
                        aria-label="Remove sub-link"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <LinkInput value={child.link} onChange={(link) => patchChild(j, { link })} />
                    {childImages ? (
                      <SettingField field={MENU_IMAGE_FIELD} value={child.image || ""} onChange={(image) => patchChild(j, { image })} />
                    ) : null}
                  </div>
                );
              })}
              <button
                type="button"
                disabled={!canAdd}
                onClick={() => {
                  const child = newMenuItem();
                  onPatch({ children: [...children, child] });
                  onAdded(child.id);
                }}
                className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-line text-[11px] font-semibold text-fg-secondary transition hover:border-accent hover:text-accent disabled:opacity-50"
              >
                <Plus size={12} /> {childLabel}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function MenuList({ menuKey, title, hint, emptyText, maxItems, allowChildren = false, childImages = false, childLabel = "Add sub-link (dropdown)" }) {
  const draft = useThemeEditorStore((s) => s.draft);
  const setMenu = useThemeEditorStore((s) => s.setMenu);
  const items = draft?.menus?.[menuKey] || [];
  // Validator har menu item (children bhi) gin-ta hai — yahan bhi wahi
  const countItems = (list) => (list || []).reduce((n, it) => n + 1 + countItems(it.children), 0);
  const totalItems = Object.values(draft?.menus || {}).reduce((n, list) => n + countItems(list), 0);
  const canAdd = totalItems < maxItems;
  // Khule cards; adhoore items hamesha khule (error dikhe)
  const [openIds, setOpenIds] = useState({});
  const [autoFocusId, setAutoFocusId] = useState(null);

  const patch = (i, next) => setMenu(menuKey, items.map((it, j) => (j === i ? { ...it, ...next } : it)));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const copy = [...items];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    setMenu(menuKey, copy);
  };
  const isOpen = (item) =>
    openIds[item.id] ??
    (Object.keys(menuItemErrors(item)).length > 0 || (item.children || []).some((c) => Object.keys(menuItemErrors(c)).length));

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-bold text-fg">{title}</h3>
        <p className="text-[11px] leading-relaxed text-fg-muted">{hint}</p>
      </div>

      {items.length ? (
        <ul className="space-y-2">
          {items.map((item, i) => (
            <MenuItemCard
              key={item.id}
              item={item}
              index={i}
              count={items.length}
              open={isOpen(item)}
              onToggle={() => setOpenIds((o) => ({ ...o, [item.id]: !isOpen(item) }))}
              onPatch={(next) => patch(i, next)}
              onMove={(d) => move(i, d)}
              onRemove={() => setMenu(menuKey, items.filter((_, j) => j !== i))}
              allowChildren={allowChildren}
              childImages={childImages}
              childLabel={childLabel}
              canAdd={canAdd}
              autoFocusId={autoFocusId}
              onAdded={setAutoFocusId}
            />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[11px] text-fg-muted">{emptyText}</p>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!canAdd}
          onClick={() => {
            const item = newMenuItem();
            setMenu(menuKey, [...items, item]);
            setOpenIds((o) => ({ ...o, [item.id]: true }));
            setAutoFocusId(item.id);
          }}
          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-dashed border-line text-xs font-semibold text-accent transition hover:border-accent hover:bg-accent-soft disabled:opacity-50"
        >
          <Plus size={13} /> Add link
        </button>
      </div>
    </section>
  );
}

export function MenuEditor({ schema }) {
  const draft = useThemeEditorStore((s) => s.draft);
  const countItems = (list) => (list || []).reduce((n, it) => n + 1 + countItems(it.children), 0);
  const used = Object.values(draft?.menus || {}).reduce((n, list) => n + countItems(list), 0);
  const max = schema.limits.maxMenuItems;
  return (
    <div className="space-y-6">
      <p className={`text-[11px] ${used >= max ? "font-semibold text-warning" : "text-fg-muted"}`}>
        {used} of {max} links used (both menus, sub-links included)
      </p>
      <MenuList
        menuKey="main"
        allowChildren
        childImages
        title="Main menu"
        hint="Shown in the navigation bar under the header. Sub-link images show when Theme settings → Navigation → dropdown style is Mega."
        emptyText="No links yet. The default links (Home, Best offers, New) are shown."
        maxItems={schema.limits.maxMenuItems}
      />
      <MenuList
        menuKey="footer"
        allowChildren
        childLabel="Add link to this column"
        title="Footer menu"
        hint="Links without sub-links go in the Help column. Add sub-links under a link to make it its own footer column (the link's label becomes the column title)."
        emptyText="No links yet. The Help column shows its default links."
        maxItems={schema.limits.maxMenuItems}
      />
    </div>
  );
}

// ───────────────────────── Versions ─────────────────────────
export function VersionsPanel({ versions, loading, onRestore, restoring }) {
  if (loading) {
    return (
      <div className="flex justify-center py-8 text-fg-muted">
        <Loader2 className="animate-spin" size={18} />
      </div>
    );
  }
  if (!versions?.length) {
    return (
      <div className="py-8 text-center text-sm text-fg-muted">
        <History className="mx-auto mb-2" size={20} />
        No published versions yet.
      </div>
    );
  }
  return (
    <ul className="space-y-2">
      {versions.map((v) => (
        <li key={v.version} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-card-alt px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-fg">Version {v.version}</p>
            <p className="truncate text-[11px] text-fg-muted">
              {new Date(v.createdAt).toLocaleString()}
              {v.publishedBy?.name ? ` · ${v.publishedBy.name}` : ""}
              {v.note ? ` · ${v.note}` : ""}
            </p>
          </div>
          <button
            type="button"
            disabled={restoring}
            onClick={() => onRestore(v.version)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-accent hover:bg-accent-soft disabled:opacity-50"
          >
            <RotateCcw size={12} /> Restore
          </button>
        </li>
      ))}
    </ul>
  );
}
