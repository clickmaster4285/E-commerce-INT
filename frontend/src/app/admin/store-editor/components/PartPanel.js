"use client";

/* ==========================================================
   STORE EDITOR — right sidebar (simple controls)
   Selected item (structure.js) ki controls: sliders, colors, dropdowns,
   text. Style → theme.elements (part keys), content → theme settings.
   ========================================================== */

import dynamic from "next/dynamic";
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, RotateCcw, Trash2 } from "lucide-react";
import { useThemeEditorStore, defaultsOf, randomId } from "../useThemeEditorStore";
import { SettingField, inputCls } from "./fields";
import { ELEMENT_RANGES, SHADOWS } from "@/storefront/elementStyles";
import { DEFAULT_ZONE, HEADER_ITEMS, HEADER_ZONES, resolveHeaderLayout, zoneOf } from "@/storefront/headerLayout";
import { AREAS, TAB_STYLE, controlKey } from "../structure";

const ColorPicker = dynamic(() => import("./ColorPicker"), { ssr: false });

/** Schema `showIf: { key, equals }` — field / blocks sirf tab dikhein */
export function isVisible(field, values, fields = []) {
  if (!field?.showIf) return true;
  const dep = fields.find((f) => f.key === field.showIf.key);
  const current = values?.[field.showIf.key] ?? dep?.default;
  return current === field.showIf.equals;
}

const DEFAULT_FALLBACK = { gapX: 12, gapY: 12, scale: 100, radius: 0, borderWidth: 0, padding: 0, fontSize: 14, width: 200, height: 40 };
const DEFAULT_RANGE = { scale: [50, 200], padding: [0, 120], x: [-200, 200], y: [-200, 200] };
const UNIT = { scale: "%", mx: "%" };
// Preview ka naap na mile to (dusra element selected) ye hadd
const MOVE_FALLBACK = { mx: [-50, 50], y: [-100, 100] };
const SHADOW_LABELS = { none: "No shadow", sm: "Small", md: "Medium", lg: "Large", xl: "Extra large" };
const ALIGN_LABELS = [["start", "Left"], ["center", "Center"], ["end", "Right"]];
const WEIGHT_LABELS = [["400", "Normal"], ["500", "Medium"], ["600", "Semi-bold"], ["700", "Bold"], ["800", "Extra bold"]];
const CASE_LABELS = [["none", "As typed"], ["uppercase", "UPPERCASE"], ["capitalize", "Capitalize"], ["lowercase", "lowercase"]];
const ZONE_LABELS = { left: "Left", center: "Middle", right: "Right" };

function Row({ label, onReset, children }) {
  return (
    <div className="space-y-1.5">
      <div className="flex min-h-5 items-center gap-2">
        <span className="flex-1 text-xs font-semibold text-fg-secondary">{label}</span>
        {onReset ? (
          <button type="button" onClick={onReset} title="Back to original" aria-label={`Reset ${label}`} className="rounded p-0.5 text-fg-muted hover:bg-subtle hover:text-fg">
            <RotateCcw size={11} />
          </button>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** Slider — khali = original (halka dikhta hai) */
function Slider({ label, value, fallback, range, unit = "px", step = 1, onChange }) {
  const set = value !== undefined && value !== null;
  const shown = set ? value : Math.min(range[1], Math.max(range[0], fallback));
  return (
    <Row label={label} onReset={set ? () => onChange(null) : null}>
      <div className="flex items-center gap-3">
        <input
          type="range"
          min={range[0]}
          max={range[1]}
          step={step}
          value={shown}
          onChange={(e) => onChange(Number(e.target.value))}
          // Poora drag = ek undo step
          onPointerDown={() => useThemeEditorStore.getState().beginBatch()}
          onPointerUp={() => useThemeEditorStore.getState().endBatch()}
          onPointerCancel={() => useThemeEditorStore.getState().endBatch()}
          className={`min-w-0 flex-1 accent-accent ${set ? "" : "opacity-50"}`}
          aria-label={label}
        />
        <span className={`w-12 shrink-0 text-end text-xs tabular-nums ${set ? "font-semibold text-fg" : "text-fg-muted"}`}>
          {set ? `${value}${unit}` : "Auto"}
        </span>
      </div>
    </Row>
  );
}

function Select({ label, value, options, onChange }) {
  return (
    <Row label={label} onReset={value ? () => onChange(null) : null}>
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={`${inputCls} h-8 text-xs`} aria-label={label}>
        <option value="">Original</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </Row>
  );
}

/** Ek style control (part key par) */
function StyleControl({ control, selection, pageScope }) {
  const key = controlKey(selection, control.part, pageScope);
  const style = useThemeEditorStore((s) => s.draft?.elements?.[key]) || {};
  const setElementStyle = useThemeEditorStore((s) => s.setElementStyle);
  const patch = (p) => setElementStyle(key, p);
  const room = useThemeEditorStore((s) => (s.moveRoom?.key === key ? s.moveRoom : null));
  const { prop, label } = control;
  if (prop === "mx" || prop === "y") {
    // Hadd = surface ke kinare (preview ne isi screen par naapa); mx % hai to har screen par same nisbat
    const range = room ? (prop === "mx" ? room.x : room.y) : MOVE_FALLBACK[prop];
    const value = style[prop];
    return (
      <Slider
        label={label}
        value={value}
        fallback={0}
        range={range}
        unit={prop === "mx" ? "%" : "px"}
        step={prop === "mx" ? 0.1 : 1}
        // Purana px move (x) naye % ke saath jama na ho
        onChange={(v) => patch(prop === "mx" ? { mx: v === null ? null : Math.min(range[1], Math.max(range[0], v)), x: null } : { y: v })}
      />
    );
  }

  if (prop === "color" || prop === "background" || prop === "borderColor") {
    return (
      <Row label={label} onReset={style[prop] ? () => patch({ [prop]: null }) : null}>
        <ColorPicker value={style[prop] || null} onChange={(v) => patch({ [prop]: v })} inputCls={inputCls} label={label.toLowerCase()} />
      </Row>
    );
  }
  if (prop === "shadow") {
    return <Select label={label} value={style.shadow} options={SHADOWS.map((s) => [s, SHADOW_LABELS[s] || s])} onChange={(v) => patch({ shadow: v })} />;
  }
  if (prop === "textAlign") {
    return <Select label={label} value={style.textAlign} options={ALIGN_LABELS} onChange={(v) => patch({ textAlign: v })} />;
  }
  if (prop === "fontWeight") {
    return <Select label={label} value={style.fontWeight ? String(style.fontWeight) : null} options={WEIGHT_LABELS} onChange={(v) => patch({ fontWeight: v ? Number(v) : null })} />;
  }
  if (prop === "textTransform") {
    return <Select label={label} value={style.textTransform} options={CASE_LABELS} onChange={(v) => patch({ textTransform: v })} />;
  }
  if (prop === "hidden") {
    // Dikhao / chhupao (preview me chhupa hissa dhundla dikhta hai taake mil sake)
    return (
      <Row label={label}>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-subtle p-0.5">
          {[[false, "Shown"], [true, "Hidden"]].map(([h, text]) => (
            <button
              key={text}
              type="button"
              onClick={() => patch({ hidden: h || null })}
              className={`h-7 rounded-md text-xs font-semibold transition ${Boolean(style.hidden) === h ? "bg-card text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}
            >
              {text}
            </button>
          ))}
        </div>
      </Row>
    );
  }
  if (prop === "padding" || prop === "margin") {
    // Sirf di gayi sides (left & right / top & bottom / ek side) — padding = andar ki jagah, margin = bahar ka faasla
    const cur = style[prop] || {};
    const value = control.sides.map((s) => cur[s]).find((v) => v !== undefined);
    return (
      <Slider
        label={label}
        value={value}
        fallback={control.fallback ?? DEFAULT_FALLBACK.padding}
        range={control.range || DEFAULT_RANGE.padding}
        onChange={(v) => {
          const next = { ...cur };
          for (const s of control.sides) {
            if (v === null) delete next[s];
            else next[s] = v;
          }
          patch({ [prop]: Object.keys(next).length ? next : null });
        }}
      />
    );
  }
  return (
    <Slider
      label={label}
      value={style[prop]}
      fallback={control.fallback ?? DEFAULT_FALLBACK[prop] ?? 0}
      range={control.range || DEFAULT_RANGE[prop] || ELEMENT_RANGES[prop]}
      unit={UNIT[prop] || "px"}
      onChange={(v) => patch({ [prop]: v })}
    />
  );
}

/** Theme setting (schema field) — label chhota / saaf */
function SettingControl({ control, schema }) {
  const [group, key] = control.setting;
  const field = schema.globalSettings?.[group]?.find((f) => f.key === key);
  const value = useThemeEditorStore((s) => s.draft?.settings?.[group]?.[key]);
  const setGlobalSetting = useThemeEditorStore((s) => s.setGlobalSetting);
  if (!field) return null;
  return <SettingField field={{ ...field, label: control.label || field.label }} value={value} onChange={(v) => setGlobalSetting(group, key, v)} linkTypes={schema.linkTypes} />;
}

/** Section ki apni setting (heading text …) — sirf agar is section type me ho */
function SectionSettingControl({ control, schema, sectionId }) {
  const section = useThemeEditorStore((s) => s.draft?.sections?.[sectionId]);
  const updateDraft = useThemeEditorStore((s) => s.update);
  const def = schema.sectionTypes?.[section?.type];
  const field = def?.settings?.find((f) => f.key === control.sectionSetting);
  if (!section || !field) return null;
  // "My own tabs" jaisi setting se blocks dikhne lagein aur list khali ho → schema defaults se shuru (ek undo step)
  const change = (value) =>
    updateDraft((d) => {
      const sec = d.sections[sectionId];
      if (!sec) return;
      sec.settings = { ...(sec.settings || {}), [field.key]: value };
      if (def.blocks?.defaults?.length && !(sec.blocks || []).length && isVisible(def.blocks, sec.settings, def.settings)) {
        sec.blocks = def.blocks.defaults.map((values) => ({ id: randomId("b"), settings: { ...defaultsOf(def.blocks.settings), ...values } }));
      }
    });
  return <SettingField field={field} value={section.settings?.[field.key]} onChange={change} linkTypes={schema.linkTypes} />;
}

/** Header item: jagah + dikhao / chhupao */
export function useHeaderLayout() {
  const cfg = useThemeEditorStore((s) => s.draft?.settings?.header);
  const setGlobalSetting = useThemeEditorStore((s) => s.setGlobalSetting);
  const layout = resolveHeaderLayout(cfg || {});
  const write = (next) => setGlobalSetting("header", "layout", next);
  const setZone = (id, zone) => {
    const next = Object.fromEntries(HEADER_ZONES.map((z) => [z, layout[z].filter((x) => x !== id)]));
    if (zone) next[zone].push(id);
    write(next);
  };
  const move = (id, delta) => {
    const zone = zoneOf(layout, id);
    if (!zone) return;
    const list = [...layout[zone]];
    const i = list.indexOf(id);
    const j = i + delta;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    write({ ...layout, [zone]: list });
  };
  const toggle = (id) => setZone(id, zoneOf(layout, id) ? null : DEFAULT_ZONE[id]);
  return { layout, setZone, move, toggle, reset: () => write(null), custom: Boolean(cfg?.layout) };
}

function HeaderItemControl({ item }) {
  const { layout, setZone, move, toggle } = useHeaderLayout();
  const zone = zoneOf(layout, item);
  const list = zone ? layout[zone] : [];
  const i = list.indexOf(item);
  return (
    <div className="space-y-3 rounded-lg border border-line bg-card-alt p-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-xs font-semibold text-fg-secondary">Show in header</span>
        <button
          type="button"
          onClick={() => toggle(item)}
          aria-pressed={Boolean(zone)}
          className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition ${zone ? "bg-accent-soft text-accent" : "bg-subtle text-fg-muted"}`}
        >
          {zone ? <Eye size={13} /> : <EyeOff size={13} />} {zone ? "Shown" : "Hidden"}
        </button>
      </div>
      {zone ? (
        <>
          <Row label="Position">
            <div className="grid grid-cols-3 gap-1">
              {HEADER_ZONES.map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => z !== zone && setZone(item, z)}
                  aria-pressed={z === zone}
                  className={`h-8 rounded-md border text-xs font-semibold transition ${z === zone ? "border-accent bg-accent-soft text-accent" : "border-line text-fg-secondary hover:bg-subtle"}`}
                >
                  {ZONE_LABELS[z]}
                </button>
              ))}
            </div>
          </Row>
          {list.length > 1 ? (
            <Row label="Order">
              <div className="grid grid-cols-2 gap-1">
                <button type="button" disabled={i <= 0} onClick={() => move(item, -1)} className="h-8 rounded-md border border-line text-xs font-semibold text-fg-secondary hover:bg-subtle disabled:opacity-40">
                  ← Earlier
                </button>
                <button type="button" disabled={i >= list.length - 1} onClick={() => move(item, 1)} className="h-8 rounded-md border border-line text-xs font-semibold text-fg-secondary hover:bg-subtle disabled:opacity-40">
                  Later →
                </button>
              </div>
            </Row>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** controls (structure.js) → UI */
/* Purane (floating toolbar wale) path styles — "div.1/…/button.2" jaisi keys. Naya editor inhe
   dikhata nahi, phir bhi lagte hain (masalan "2nd tab hidden") → yahan gin kar ek click me hatao */
const anchorOfSelection = (sel) =>
  sel?.kind === "pagePart"
    ? "a:main"
    : sel?.kind === "area" || sel?.kind === "areaItem"
      ? AREAS[sel.area]?.anchor
      : sel?.id
        ? `s:${sel.id}`
        : null;
const isOldKey = (key, anchor, scope = null) => {
  const [keyScope, a, path = ""] = key.split("~");
  if (path.startsWith("@")) return false;
  // Page parts: sirf isi page type ke purane styles (product / cart …)
  if (scope) return a === anchor && keyScope === scope;
  // Filters sidebar ka apna anchor baad me bana — pehle ke styles "a:main" ke andar <aside> par save hue
  if (anchor === "a:filters" && a === "a:main") return /(^|\/)aside\./.test(path);
  return a === anchor;
};

export function OldStylesNotice({ selection }) {
  const anchor = anchorOfSelection(selection);
  const elements = useThemeEditorStore((s) => s.draft?.elements);
  const update = useThemeEditorStore((s) => s.update);
  const scope = selection?.kind === "pagePart" ? selection.scope : null;
  const keys = anchor ? Object.keys(elements || {}).filter((k) => isOldKey(k, anchor, scope)) : [];
  if (!keys.length) return null;
  const hides = keys.filter((k) => elements[k]?.hidden).length;
  return (
    <div className="space-y-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2.5">
      <p className="text-[11px] leading-snug text-fg-secondary">
        {keys.length} older style change{keys.length > 1 ? "s" : ""} from the previous editor {keys.length > 1 ? "are" : "is"} still applied here
        {hides ? ` (${hides} hide${hides > 1 ? "" : "s"} something)` : ""}. They can’t be edited anymore.
      </p>
      <button
        type="button"
        onClick={() =>
          update((d) => {
            for (const k of keys) delete d.elements[k];
          })
        }
        className="inline-flex h-7 items-center gap-1.5 rounded-md bg-card px-2.5 text-xs font-semibold text-fg shadow-sm hover:bg-subtle"
      >
        <RotateCcw size={12} /> Clear old styles
      </button>
    </div>
  );
}

export default function PartPanel({ schema, selection, controls, pageScope = "home", note = null, oldNotice = true }) {
  return (
    <div className="space-y-4">
      {oldNotice ? <OldStylesNotice selection={selection} /> : null}
      {controls.map((control, i) => {
        if (control.headerItem) return <HeaderItemControl key="headerItem" item={selection.item} />;
        if (control.setting) return <SettingControl key={control.setting.join(".")} control={control} schema={schema} />;
        if (control.sectionSetting) return <SectionSettingControl key={`ss-${control.sectionSetting}`} control={control} schema={schema} sectionId={selection.id} />;
        return <StyleControl key={`${control.part}-${control.prop}-${control.sides?.join("") || i}`} control={control} selection={selection} pageScope={pageScope} />;
      })}
      {note ? <p className="text-[11px] text-fg-muted">{note}</p> : null}
    </div>
  );
}

export { HEADER_ITEMS };

// ───────────────────────── Ek block (tab / slide / FAQ item …) ─────────────────────────
const blockBtn =
  "inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md border border-line text-xs font-semibold text-fg-secondary transition hover:bg-subtle disabled:opacity-40";

export function BlockPanel({ schema, sectionId, blockId, onRemoved }) {
  const section = useThemeEditorStore((s) => s.draft?.sections?.[sectionId]);
  const setBlocks = useThemeEditorStore((s) => s.setBlocks);
  const select = useThemeEditorStore((s) => s.select);
  // Ye block preview me tab hai (Featured products) → neeche sab tabs ka style
  const isTab = useThemeEditorStore((s) => Boolean(s.partsIndex?.[sectionId]?.includes("tab")));
  const def = schema.sectionTypes?.[section?.type]?.blocks;
  const blocks = section?.blocks || [];
  const i = blocks.findIndex((b) => b.id === blockId);
  if (!def || i === -1) return <p className="text-xs text-fg-muted">This item was removed.</p>;
  const block = blocks[i];
  const update = (key, value) => setBlocks(sectionId, blocks.map((b, j) => (j === i ? { ...b, settings: { ...b.settings, [key]: value } } : b)));
  const swap = (j) => {
    const copy = [...blocks];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    setBlocks(sectionId, copy);
  };
  const duplicate = () => {
    const copy = { ...JSON.parse(JSON.stringify(block)), id: randomId("b") };
    setBlocks(sectionId, [...blocks.slice(0, i + 1), copy, ...blocks.slice(i + 1)]);
    select({ kind: "block", id: sectionId, blockId: copy.id });
  };
  const max = def?.max ?? schema.limits?.maxBlocks ?? Infinity;
  return (
    <div className="space-y-4">
      <OldStylesNotice selection={{ kind: "section", id: sectionId }} />
      {def.settings
        .filter((field) => isVisible(field, block.settings, def.settings))
        .map((field) => (
          <SettingField key={field.key} field={field} value={block.settings?.[field.key]} onChange={(v) => update(field.key, v)} linkTypes={schema.linkTypes} />
        ))}
      <div className="flex gap-1.5 border-t border-line pt-3">
        <button type="button" className={blockBtn} disabled={i === 0} onClick={() => swap(i - 1)}>
          <ArrowUp size={13} /> Earlier
        </button>
        <button type="button" className={blockBtn} disabled={i === blocks.length - 1} onClick={() => swap(i + 1)}>
          <ArrowDown size={13} /> Later
        </button>
        <button type="button" className={blockBtn} disabled={blocks.length >= max} onClick={duplicate} title="Duplicate">
          <Copy size={13} />
        </button>
        <button
          type="button"
          className={`${blockBtn} hover:text-danger`}
          onClick={() => {
            setBlocks(sectionId, blocks.filter((b) => b.id !== blockId));
            onRemoved?.();
          }}
          title="Remove"
        >
          <Trash2 size={13} />
        </button>
      </div>
      {isTab ? (
        <div className="space-y-4 border-t border-line pt-3">
          <div>
            <p className="text-xs font-bold text-fg">Tab style</p>
            <p className="text-[11px] text-fg-muted">Applies to every tab in this section.</p>
          </div>
          <PartPanel schema={schema} selection={{ kind: "sectionPart", id: sectionId, part: "tabs" }} controls={TAB_STYLE} oldNotice={false} />
        </div>
      ) : null}
    </div>
  );
}
