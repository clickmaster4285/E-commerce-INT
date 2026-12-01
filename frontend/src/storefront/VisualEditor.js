"use client";

/* ==========================================================
   STORE EDITOR — EDIT MODE OVERLAY (sirf editor iframe, ?preview)
   ----------------------------------------------------------
   • Hover → kisi bhi element par outline + naam
   • Click → part select (editor ki list me wahi item, right panel me
     uski properties). Floating toolbar nahi — sab controls sidebar me. Links / buttons
     edit mode me kaam nahi karte (View mode me karte hain).
   • Double click → pointer ke neeche wala asli element seedha select
     (parent levels se guzarna nahi).
   • Theme / built-in text (heading, button label, "Shopping Cart" ...) → select ke
     baad dobara click → wahin text box. Har keystroke live draft me,
     poori editing = ek undo step. Enter = done, Esc = wapas.
   • Draft editor hi badalta hai (postMessage) — yahan sirf UI.
   Keys / CSS: storefront/elementStyles.js
   ========================================================== */

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { sendToEditor, useStoreTheme } from "./ThemeProvider";
import { TEXT_MAX, keysForText } from "./textKeys";
import { useTranslation } from "@/i18n/LanguageProvider";
import { KIND_PROPS, countForKey, editableTarget, elementAtPoint, elementKeyFor, elementsForKey, elementKind, elementLabel, elementSelector, parseElementKey } from "./elementStyles";

const UI_ATTR = { "data-sf-editor-ui": "" };


const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
const strip = (s) => s.replace(/^[\s“”"'«»—–-]+|[\s“”"'«»—–-]+$/g, "");

/** Element ka text kisi theme field ki value se milta hai? → woh field (inline editing).
    Na mile to built-in store text (locales/*.json, storefront/textOverrides.js) — "Shopping Cart" jaise.
    Product / category naam jaisa store data kabhi match nahi hota → editable nahi. */
function findField(el, fields, sectionKey, locale) {
  const full = norm(el.textContent);
  if (!full || full.length > 1200) return null;
  // Poora text, phir sirf element ka APNA text (bachchon ke bina) — "Cart" + badge "3" jaise button
  const own = norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" "));
  const candidates = own && own !== full ? [full, own] : [full];
  const pool = [...fields.filter((f) => f.sectionKey === sectionKey), ...fields.filter((f) => f.sectionKey === "*")];
  for (const text of candidates) {
    for (const f of pool) {
      const v = norm(f.value);
      if (v && (v === text || strip(v) === strip(text))) return f;
    }
  }
  if (!locale) return null;
  for (const text of candidates) {
    const keys = keysForText(text);
    if (keys.length) return { id: `i|${locale}|${keys.join(",")}`, sectionKey: "*", value: text, multiline: text.length > 60, max: TEXT_MAX };
  }
  return null;
}

const sectionKeyOf = (key) => {
  const anchor = parseElementKey(key)?.anchor || "";
  return anchor.startsWith("s:") ? anchor.slice(2) : "*";
};

function toHex(css) {
  const m = /rgba?\(([^)]+)\)/.exec(css || "");
  if (!m) return null;
  const [r, g, b, a = "1"] = m[1].split(/[,\s/]+/).filter(Boolean);
  if (Number(a) === 0) return null;
  return `#${[r, g, b].map((n) => Math.round(Number(n)).toString(16).padStart(2, "0")).join("")}`;
}

/** Sidebar placeholders ke liye element ki current (computed) values */
function computedInfo(el) {
  const cs = window.getComputedStyle(el);
  const sides = (prop) => ({
    t: Math.round(parseFloat(cs[`${prop}Top`]) || 0),
    r: Math.round(parseFloat(cs[`${prop}Right`]) || 0),
    b: Math.round(parseFloat(cs[`${prop}Bottom`]) || 0),
    l: Math.round(parseFloat(cs[`${prop}Left`]) || 0),
  });
  const fontPx = parseFloat(cs.fontSize) || 16;
  const linePx = parseFloat(cs.lineHeight); // "normal" → NaN
  const spacingPx = parseFloat(cs.letterSpacing); // "normal" → NaN
  return {
    color: toHex(cs.color),
    background: toHex(cs.backgroundColor),
    borderColor: toHex(cs.borderTopColor),
    borderWidth: Math.round(parseFloat(cs.borderTopWidth) || 0),
    lineHeight: Number.isFinite(linePx) ? Math.round((linePx / fontPx) * 100) : 120,
    letterSpacing: Number.isFinite(spacingPx) ? Math.round((spacingPx / fontPx) * 100) : 0,
    fontSize: Math.round(fontPx),
    fontWeight: Number(cs.fontWeight) || 400,
    textAlign: cs.textAlign,
    radius: Math.round(parseFloat(cs.borderTopLeftRadius) || 0),
    width: Math.round(el.offsetWidth || el.getBoundingClientRect().width),
    height: Math.round(el.offsetHeight || el.getBoundingClientRect().height),
    padding: sides("padding"),
    margin: sides("margin"),
  };
}

const sameRect = (a, b) => a && b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;
const rectOf = (el) => {
  if (!el?.isConnected) return null;
  const r = el.getBoundingClientRect();
  return { top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) };
};

// Edit mode me store tak na pahunchne wale release / drag events (press wale alag handlers me)
const RELEASE_EVENTS = ["pointerup", "mouseup", "dragstart"];

const isEditorUi = (el) => Boolean(el?.closest?.("[data-sf-editor-ui],[data-editor-toolbar]"));

/* ── Simple parts (store editor ki left list) ──
   Click → sabse kareeb [data-sf-part] (logo, heading, card …) usi section / area ke andar;
   part na ho to poora section / area (uska "bar" part). Editor list me wahi item chun leta hai. */
function partTarget(hit) {
  const anchor = hit?.closest?.("[data-sf-section],[data-sf-anchor]");
  if (!anchor) return null;
  const part = hit.closest("[data-sf-part]");
  if (part && part.closest("[data-sf-section],[data-sf-anchor]") === anchor) return part;
  if (anchor.hasAttribute("data-sf-section")) return anchor;
  return anchorBar(anchor);
}

/** Area ka apna "bar" part (khud anchor, ya andar wala — kisi nested anchor ka nahi) */
function anchorBar(anchor) {
  if (anchor.dataset.sfPart === "bar") return anchor;
  for (const el of anchor.querySelectorAll("[data-sf-part=\"bar\"]")) {
    if (el.closest("[data-sf-section],[data-sf-anchor]") === anchor) return el;
  }
  return null;
}

/* ── Move limits ("Move left / right" % · "Move up / down" px) ──
   Surface = jiske andar element rehna chahiye: product card › section › area ka bar.
   Room = element ki asli jagah (translate hata kar) se surface ke kinaron tak. */
const BOX_SURFACES = ["panel", "sidebar", "lineItem", "toolbar", "deal", "emptyState", "gallery"].map((p) => `[data-sf-part="${p}"]`).join(",");

function surfaceOf(el) {
  const card = el.parentElement?.closest("[data-sf-part=\"card\"]");
  if (card) return card;
  const anchor = el.closest("[data-sf-section],[data-sf-anchor]");
  if (!anchor || anchor === el) return null;
  // Page parts (product / cart / checkout …): sabse qareeb box part (panel, sidebar, row …), warna poora page
  const box = el.parentElement?.closest(BOX_SURFACES);
  if (box && anchor.contains(box) && box.closest("[data-sf-section],[data-sf-anchor]") === anchor) return box;
  if (anchor.hasAttribute("data-sf-section")) return anchor;
  if (anchor.dataset.sfAnchor === "main") return anchor;
  const bar = anchorBar(anchor);
  return bar && bar !== el && bar.contains(el) ? bar : null;
}

// cqw ki base: sabse qareeb CSS container ki content width (na ho to screen width)
function cqWidth(el) {
  for (let a = el.parentElement; a; a = a.parentElement) {
    const cs = window.getComputedStyle(a);
    if (cs.containerType && cs.containerType !== "normal") {
      return a.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    }
  }
  return window.innerWidth;
}

function moveRoom(el) {
  const surface = el && surfaceOf(el);
  if (!surface) return null;
  const r = el.getBoundingClientRect();
  const s = surface.getBoundingClientRect();
  const cw = cqWidth(el);
  if (!r.width || !s.width || !cw) return null;
  // Abhi laga translate hata kar asli jagah
  const [tx = 0, ty = 0] = String(window.getComputedStyle(el).translate || "")
    .split(" ")
    .map((v) => parseFloat(v) || 0);
  const left = r.left - tx - s.left;
  const right = s.right - (r.right - tx);
  const top = r.top - ty - s.top;
  const bottom = s.bottom - (r.bottom - ty);
  const pct = (v) => (Math.max(0, v) / cw) * 100;
  return {
    x: [-Math.floor(pct(left) * 10) / 10, Math.floor(pct(right) * 10) / 10],
    y: [-Math.floor(Math.max(0, top)), Math.floor(Math.max(0, bottom))],
  };
}

/** Har section me kaun se parts hain (editor list ke liye) */
function computePartsIndex() {
  const out = {};
  for (const sec of document.querySelectorAll("[data-sf-section]")) {
    const id = sec.dataset.sfSection;
    if (!/^[a-z0-9_:-]{1,60}$/.test(id || "")) continue;
    const ids = [];
    for (const p of sec.querySelectorAll("[data-sf-part]")) {
      if (p.closest("[data-sf-section]") !== sec) continue;
      const name = p.dataset.sfPart;
      if (/^[a-z][a-zA-Z0-9]{0,30}$/.test(name) && !ids.includes(name)) ids.push(name);
    }
    out[id] = ids.slice(0, 24);
  }
  return out;
}

/** Page ke apne parts (product / cart / checkout … — <main> me, kisi section ke bahar) + kaun se areas page par hain */
function computePageIndex() {
  const main = document.querySelector("[data-sf-anchor=\"main\"]");
  const ids = [];
  if (main) {
    for (const p of main.querySelectorAll("[data-sf-part]")) {
      // Product page ke blocks (description, reviews …) bhi page ke parts — main ki CSS unhe bhi pakadti hai
      const owner = p.closest("[data-sf-section],[data-sf-anchor]");
      if (owner !== main && !owner?.dataset.sfSection?.startsWith("product:")) continue;
      const name = p.dataset.sfPart;
      if (/^[a-z][a-zA-Z0-9]{0,30}$/.test(name) && !ids.includes(name)) ids.push(name);
    }
  }
  const anchors = ["filters"].filter((a) => document.querySelector(`[data-sf-anchor="${a}"]`));
  return { main: ids.slice(0, 60), anchors };
}

function InlineTextEditor({ el, field, onDone }) {
  const ref = useRef(null);
  const original = useRef(field.value || "");
  const [rect, setRect] = useState(() => rectOf(el));
  const [typo] = useState(() => {
    const cs = window.getComputedStyle(el);
    return {
      fontFamily: cs.fontFamily,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      fontStyle: cs.fontStyle,
      lineHeight: cs.lineHeight,
      letterSpacing: cs.letterSpacing,
      textTransform: cs.textTransform,
      textAlign: cs.textAlign,
      color: cs.color,
      padding: cs.padding,
    };
  });
  const finished = useRef(false);

  useEffect(() => {
    el.setAttribute("data-sf-editing", "");
    sendToEditor("field:edit", { phase: "start", id: field.id });
    const ta = ref.current;
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    let frame = 0;
    const tick = () => {
      const next = rectOf(el);
      setRect((cur) => (sameRect(cur, next) ? cur : next));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.removeAttribute("data-sf-editing");
    };
  }, [el, field.id]);

  // Text badalne par height grow
  const fit = () => {
    const ta = ref.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.max(ta.scrollHeight, rect?.height || 0)}px`;
  };
  useEffect(fit);

  const finish = (phase) => {
    if (finished.current) return;
    finished.current = true;
    sendToEditor("field:edit", { phase, id: field.id, value: phase === "cancel" ? original.current : undefined });
    onDone();
  };

  if (!rect) return null;
  return (
    <textarea
      {...UI_ATTR}
      ref={ref}
      defaultValue={field.value || ""}
      maxLength={field.max || 1000}
      rows={1}
      spellCheck
      onChange={(e) => {
        sendToEditor("field:edit", { phase: "input", id: field.id, value: field.multiline ? e.target.value : e.target.value.replace(/\n/g, " ") });
        fit();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          finish("cancel");
        } else if (e.key === "Enter" && (!field.multiline || !e.shiftKey)) {
          e.preventDefault();
          finish("end");
        }
      }}
      onBlur={() => finish("end")}
      style={{
        ...typo,
        position: "fixed",
        top: rect.top,
        left: rect.left,
        width: Math.max(rect.width, 40),
        minHeight: rect.height,
        zIndex: 2147483002,
        margin: 0,
        resize: "none",
        overflow: "hidden",
        background: "transparent",
        border: 0,
        outline: "2px solid var(--user-accent, #2563eb)",
        outlineOffset: 2,
        borderRadius: 4,
        boxSizing: "border-box",
      }}
    />
  );
}

const HANDLES = [
  { dir: "e", cursor: "ew-resize", title: "Drag to change width (double-click = auto)" },
  { dir: "s", cursor: "ns-resize", title: "Drag to change height (double-click = auto)" },
  { dir: "se", cursor: "nwse-resize", title: "Drag to resize. Hold Shift to keep the shape. Double-click = auto" },
];
const clampSize = (n) => Math.min(2400, Math.max(16, Math.round(n)));

/**
 * Selected card / box / image ke kinaron par handles: drag = width / height (px).
 * Shift (corner) = aspect ratio same. Poora drag = ek undo step (editor:batch).
 */
function ResizeHandles({ rect, el, styleKey, scale, onResizeEnd }) {
  const [live, setLive] = useState(null); // { w, h } drag ke dauran badge

  const start = (event, dir) => {
    event.preventDefault();
    event.stopPropagation();
    if (!el?.isConnected) return;
    const startW = el.offsetWidth || rect.width;
    const startH = el.offsetHeight || rect.height;
    const ratio = startW / Math.max(1, startH);
    const sc = (scale || 100) / 100;
    const x0 = event.clientX;
    const y0 = event.clientY;
    let frame = 0;
    let pending = null;
    const flush = () => {
      frame = 0;
      if (pending) sendToEditor("element:style", { key: styleKey, patch: pending });
    };
    sendToEditor("editor:batch", { phase: "start" });
    const move = (ev) => {
      ev.preventDefault();
      const next = {};
      if (dir.includes("e")) next.width = clampSize(startW + (ev.clientX - x0) / sc);
      if (dir.includes("s")) next.height = clampSize(startH + (ev.clientY - y0) / sc);
      if (dir === "se" && ev.shiftKey) next.height = clampSize(next.width / ratio);
      pending = next;
      setLive({ w: next.width ?? startW, h: next.height ?? startH });
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const up = () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      cancelAnimationFrame(frame);
      flush();
      sendToEditor("editor:batch", { phase: "end" });
      setLive(null);
      onResizeEnd();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  };

  const reset = (dir) => {
    const patch = {};
    if (dir.includes("e")) patch.width = null;
    if (dir.includes("s")) patch.height = null;
    sendToEditor("element:style", { key: styleKey, patch });
  };

  const pos = {
    e: { top: rect.top + rect.height / 2 - 10, left: rect.left + rect.width - 4, width: 8, height: 20 },
    s: { top: rect.top + rect.height - 4, left: rect.left + rect.width / 2 - 10, width: 20, height: 8 },
    se: { top: rect.top + rect.height - 6, left: rect.left + rect.width - 6, width: 12, height: 12 },
  };

  return (
    <>
      {HANDLES.map(({ dir, cursor, title }) => (
        <span
          key={dir}
          title={title}
          onPointerDown={(e) => start(e, dir)}
          onDoubleClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            reset(dir);
          }}
          className="fixed z-[2147483001] touch-none rounded-sm border-2 border-user-accent bg-white shadow"
          style={{ ...pos[dir], cursor }}
        />
      ))}
      {live ? (
        <span
          className="pointer-events-none fixed z-[2147483002] rounded bg-user-accent px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-user-accent-fg shadow"
          style={{ top: rect.top + rect.height + 10, left: rect.left + rect.width - 70 }}
        >
          {live.w} × {live.h}
        </span>
      ) : null}
    </>
  );
}

export default function VisualEditor() {
  const { editorMode, editableFields, selectedElementKey, theme } = useStoreTheme();
  const pathname = usePathname();
  const active = editorMode === "edit";

  const hoverRef = useRef(null);
  const selectedRef = useRef(null); // { el, key }
  const [hover, setHover] = useState(null); // { el, rect, label }
  const [sel, setSel] = useState(null); // { el, key, label, rect, field, fontSize }
  const [editing, setEditing] = useState(null); // { el, field }
  const fieldsRef = useRef(editableFields);
  // List item select karne par poori list (default) ya sirf woh ek — toolbar toggle, agli selections ke liye yaad
  const groupRef = useRef(true);
  // Built-in text overrides isi language ke liye save hote hain (preview ki language)
  const { locale } = useTranslation();
  const localeRef = useRef(locale);
  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);
  const justResized = useRef(false);
  const hoverMoved = useRef(false); // click ke baad same jagah par bhi hover dobara nikalo // resize drag ke foran baad wala click ignore
  useEffect(() => {
    fieldsRef.current = editableFields;
  }, [editableFields]);

  // forcedKey: editor sidebar (Layers / Header items) ne yahi key maangi — list / single wahi rahe
  const select = useCallback(
    (target, forcedKey = null) => {
      const el = editableTarget(target);
      const single = el && elementKeyFor(el, pathname);
      if (!single) return;
      // List item (product cards, category tiles, brand logos …) → poori list ek key ("tag.*")
      const listKey = elementKeyFor(el, pathname, { group: true });
      const canGroup = Boolean(listKey && listKey !== single);
      const listGroup = forcedKey ? forcedKey.includes(".*") : canGroup && groupRef.current;
      const key = forcedKey || (listGroup ? listKey : single);
      // Part key ("@card") bhi kai elements par lagti hai → sab outline
      const groupCount = listGroup || key.includes("~@") ? countForKey(key) : 1;
      const group = listGroup || groupCount > 1;
      const field = findField(el, fieldsRef.current || [], sectionKeyOf(key), localeRef.current);
      selectedRef.current = { el, key, group };
      const info = computedInfo(el);
      const kind = elementKind(el);
      const label = elementLabel(el, kind);
      setSel({ el, key, kind, label, rect: rectOf(el), others: [], field, fontSize: info.fontSize, computed: info, canGroup, groupCount });
      // Click se chuna (editor ne key nahi maangi) → section block (apna tab …) ki id bhi, editor wahi tab khole
      const blockId = forcedKey ? null : el.closest("[data-sf-block]")?.dataset.sfBlock || null;
      sendToEditor("element:select", { key, kind, label, sectionKey: sectionKeyOf(key), fieldId: field?.id || null, computed: info, groupCount, blockId });
    },
    [pathname],
  );

  // Click → part (ya section / area) — store editor ki list ke items hi select hote hain
  const nextTarget = useCallback((target) => partTarget(target), []);

  // Esc / toolbar "parent": part → uska section / area; section / area → kuch nahi
  const parentTarget = useCallback(() => {
    const cur = selectedRef.current?.el;
    if (!cur?.isConnected || !cur.hasAttribute("data-sf-part") || cur.dataset.sfPart === "bar") return null;
    const anchor = cur.parentElement?.closest("[data-sf-section],[data-sf-anchor]");
    if (!anchor) return null;
    return anchor.hasAttribute("data-sf-section") ? anchor : anchorBar(anchor);
  }, []);

  const startEditing = useCallback(() => {
    const cur = selectedRef.current;
    if (!cur?.el?.isConnected) return;
    const field = findField(cur.el, fieldsRef.current || [], sectionKeyOf(cur.key), localeRef.current);
    if (field) setEditing({ el: cur.el, field });
  }, []);

  // Editor ne selection hata di (sidebar back / Esc) → yahan bhi
  useEffect(() => {
    if (selectedElementKey === null && selectedRef.current) {
      selectedRef.current = null;
      setSel(null);
      setEditing(null);
    }
  }, [selectedElementKey]);

  // Editor sidebar (Layers / Header items) se element chuna → preview me bhi wahi select + nazar me
  useEffect(() => {
    if (!active || typeof selectedElementKey !== "string" || selectedRef.current?.key === selectedElementKey) return;
    const parsed = parseElementKey(selectedElementKey);
    if (!parsed) return;
    let el = null;
    try {
      el = document.querySelector(elementSelector(parsed));
    } catch {
      return;
    }
    if (!el) return;
    // display:contents anchor (header / footer) ka apna box nahi → pehla asli bachcha
    if (window.getComputedStyle(el).display === "contents" && el.firstElementChild) el = el.firstElementChild;
    select(el, el === document.querySelector(elementSelector(parsed)) ? selectedElementKey : null);
    el.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [active, selectedElementKey, select]);

  // Selected element ke move limits → editor (slider ki hadd = surface ke kinare). Rect / theme badle to dobara.
  const roomSent = useRef("");
  useEffect(() => {
    if (!active || !sel?.el) {
      roomSent.current = "";
      return;
    }
    // Ek key kai elements par lagti hai (har card ka price …) → hadd sabse TANG wale ki
    // (pehle sirf selected card naapa jata tha: deal wale card me jagah zyada → baaki cards me price kat jata)
    const els = (sel.key.includes("~@") || sel.group ? elementsForKey(sel.key) : [sel.el]).slice(0, 60);
    let room = null;
    for (const el of els.length ? els : [sel.el]) {
      const r = moveRoom(el);
      if (!r) continue;
      room = room
        ? {
            x: [Math.max(room.x[0], r.x[0]), Math.min(room.x[1], r.x[1])],
            y: [Math.max(room.y[0], r.y[0]), Math.min(room.y[1], r.y[1])],
          }
        : r;
    }
    const payload = JSON.stringify({ key: sel.key, room });
    if (payload === roomSent.current) return;
    roomSent.current = payload;
    sendToEditor("element:room", { key: sel.key, room });
  }, [active, sel, theme]);

  // Editor list ke liye: har section ke parts (theme badle / data aaye to dobara)
  useEffect(() => {
    const send = () => sendToEditor("parts:index", { sections: computePartsIndex(), ...computePageIndex() });
    // Product / cart jaise pages ka data der se aata hai → 4s par bhi
    const timers = [setTimeout(send, 80), setTimeout(send, 1500), setTimeout(send, 4000)];
    return () => timers.forEach(clearTimeout);
  }, [theme, pathname]);

  // Page badla ya View mode → sab saaf
  const resetKey = `${pathname}|${active}`;
  const [seenResetKey, setSeenResetKey] = useState(resetKey);
  if (seenResetKey !== resetKey) {
    setSeenResetKey(resetKey);
    setSel(null);
    setHover(null);
    setEditing(null);
  }
  useEffect(() => {
    selectedRef.current = null;
    hoverRef.current = null;
  }, [resetKey]);

  // ── Pointer / keyboard ──
  useEffect(() => {
    if (!active) return undefined;
    // Pointer position → element (overlays / pointer-events:none / disabled ke peeche bhi) — elementStyles.elementAtPoint
    let moveFrame = 0;
    let lastDown = null; // { t, x, y } — double click pehchanne ke liye (onPointerDown)
    let editTimer = 0; // selected text par single click → thodi der baad text edit (double click na ho to)
    let lastPoint = null;
    const hoverAt = () => {
      moveFrame = 0;
      if (!lastPoint) return;
      hoverMoved.current = false;
      const hit = elementAtPoint(lastPoint.x, lastPoint.y);
      // Hover wahi dikhaye jo click select karega (drill-down)
      const el = hit ? nextTarget(hit) : null;
      if (!el || !elementKeyFor(el, pathname)) {
        if (hoverRef.current) {
          hoverRef.current = null;
          setHover(null);
        }
        return;
      }
      if (hoverRef.current === el) return;
      hoverRef.current = el;
      setHover({ el, rect: rectOf(el), label: elementLabel(el) });
    };
    const onMove = (e) => {
      if (isEditorUi(e.target)) return;
      lastPoint = { x: e.clientX, y: e.clientY };
      // Har mousemove par nahi — ek frame me ek baar
      if (!moveFrame) moveFrame = requestAnimationFrame(hoverAt);
    };
    const onLeave = () => {
      hoverRef.current = null;
      setHover(null);
    };
    // Edit mode me store ke links / buttons / inputs kaam nahi karte — click = select
    const block = (e) => {
      const el = e.target instanceof Element ? e.target : null;
      if (!el || isEditorUi(el)) return false;
      e.preventDefault();
      e.stopPropagation();
      return el;
    };
    const onMouseDown = (e) => {
      // mousedown preventDefault focus nahi hatata → inline editor ko khud blur (= save) karo
      if (block(e) && document.activeElement?.matches?.("textarea[data-sf-editor-ui]")) document.activeElement.blur();
    };
    // Selection pointerdown par (click nahi): disabled button / input par click event aata hi nahi
    const onPointerDown = (e) => {
      if (!block(e)) return;
      if (e.button !== 0) return;
      if (document.activeElement?.matches?.("textarea[data-sf-editor-ui]")) document.activeElement.blur();
      const hit = elementAtPoint(e.clientX, e.clientY);
      if (!hit) return;
      // Store ka element focus na pakde (focus ring / keyboard events page ko na jayein)
      const focused = document.activeElement;
      if (focused && focused !== document.body && !isEditorUi(focused) && focused.closest?.("[data-sf-section],[data-sf-anchor]")) focused.blur();
      // Double click (isi jagah 2 press, 400ms ke andar) → pointer ke neeche wala asli element + uska toolbar
      // (parent levels se guzarna nahi). Browser ke dblclick event par depend nahi (disabled controls par aata hi nahi).
      const now = e.timeStamp;
      const isDouble = Boolean(lastDown && now - lastDown.t < 400 && Math.abs(e.clientX - lastDown.x) < 6 && Math.abs(e.clientY - lastDown.y) < 6);
      lastDown = isDouble ? null : { t: now, x: e.clientX, y: e.clientY };
      // Alt + click bhi → seedha asli element
      const next = nextTarget(hit);
      if (!next) return;
      // Selected text par click = text edit — lekin double click ka pehla press bhi yahi hota hai →
      // double click window guzarne ke baad hi kholo (warna text box khul kar toolbar chhup jata, "deselect" lagta)
      clearTimeout(editTimer);
      if (isDouble) {
        if (next !== selectedRef.current?.el) select(next);
      } else if (next === selectedRef.current?.el) {
        editTimer = setTimeout(() => {
          if (selectedRef.current?.el === next) startEditing();
        }, 400);
      } else select(next);
      hoverMoved.current = true; // hover outline agla level dikhaye
      hoverRef.current = null;
      setHover(null);
    };
    const onClick = (e) => {
      // Selection pointerdown me ho chuki — yahan sirf store ke links / buttons rokna
      if (justResized.current) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      block(e);
    };
    // Double click selection onPointerDown me hoti hai — yahan sirf store ke apne dblclick handlers rokna
    const onDblClick = (e) => {
      block(e);
    };
    const onSubmit = (e) => e.preventDefault();
    // Chhodne (release) / drag par store ke apne handlers (banner swipe, carousel, links) bhi na chalein —
    // warna press par select hua element release par slide badalne / navigate se kho jata
    const onRelease = (e) => {
      block(e);
    };
    const onKey = (e) => {
      // Preview me focus ho tab bhi editor ke Ctrl+Z / Ctrl+Shift+Z / Ctrl+S chalein
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && (k === "z" || k === "y" || k === "s") && !isEditorUi(e.target)) {
        e.preventDefault();
        sendToEditor("editor:shortcut", { key: k, shift: e.shiftKey });
        return;
      }
      if (e.key === "Escape" && selectedRef.current && !isEditorUi(e.target)) {
        // Esc → ek level upar; section par → selection band.
        // Store ke apne Esc handlers (cart drawer band hona) tak na jaye — drawer khula reh kar edit ho sake
        e.stopPropagation();
        const parent = parentTarget();
        if (parent && elementKeyFor(parent, pathname)) {
          select(parent);
          return;
        }
        selectedRef.current = null;
        setSel(null);
        sendToEditor("element:select", { key: null });
      } else if (e.key === "Enter" && selectedRef.current && !isEditorUi(e.target)) {
        e.preventDefault();
        startEditing();
      }
    };
    document.addEventListener("mousemove", onMove, true);
    document.documentElement.addEventListener("mouseleave", onLeave);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("click", onClick, true);
    window.addEventListener("dblclick", onDblClick, true);
    window.addEventListener("submit", onSubmit, true);
    for (const type of RELEASE_EVENTS) window.addEventListener(type, onRelease, true);
    window.addEventListener("keydown", onKey, true); // capture: store ke window Esc handlers se pehle
    return () => {
      document.removeEventListener("mousemove", onMove, true);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      if (moveFrame) cancelAnimationFrame(moveFrame);
      clearTimeout(editTimer);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("dblclick", onDblClick, true);
      window.removeEventListener("submit", onSubmit, true);
      for (const type of RELEASE_EVENTS) window.removeEventListener(type, onRelease, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [active, pathname, select, startEditing, nextTarget, parentTarget]);

  // ── Boxes ko scroll / layout ke saath chalao (rAF) ──
  useEffect(() => {
    if (!active) return undefined;
    let frame = 0;
    const tick = () => {
      const cur = selectedRef.current;
      if (cur) {
        // Re-render me node badal gaya → key se dobara dhoondo
        if (!cur.el.isConnected) {
          const parsed = parseElementKey(cur.key);
          const found = parsed ? document.querySelector(elementSelector(parsed)) : null;
          if (found) cur.el = found;
        }
        const next = rectOf(cur.el);
        // List selection: baaki items ke outlines bhi (scroll / lazy load ke saath)
        const others = cur.group ? elementsForKey(cur.key).filter((e) => e !== cur.el).map(rectOf).filter(Boolean) : [];
        setSel((s) => {
          if (!s) return s;
          const othersChanged = others.length !== s.others.length || others.some((o, i) => !sameRect(o, s.others[i]));
          return !sameRect(s.rect, next) || s.el !== cur.el || othersChanged ? { ...s, el: cur.el, rect: next, others } : s;
        });
      }
      if (hoverRef.current) {
        const next = rectOf(hoverRef.current);
        setHover((h) => (h && !sameRect(h.rect, next) ? { ...h, rect: next } : h));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active]);

  if (!active) return null;

  const style = sel ? theme?.elements?.[sel.key] : null;
  // Width resize handles sirf un elements par jin ki width badalti hai
  const resizable = (KIND_PROPS[sel?.kind] || KIND_PROPS.box).includes("width");
  // Hover outline selection ke upar double line na bane: same element YA lagbhag same box (wrapper / andar wala)
  const nearSame = (a, b) =>
    a && b && Math.abs(a.top - b.top) <= 2 && Math.abs(a.left - b.left) <= 2 && Math.abs(a.width - b.width) <= 4 && Math.abs(a.height - b.height) <= 4;
  const showHover = hover?.rect && (!sel || (hover.el !== sel.el && !nearSame(hover.rect, sel.rect)));
  const hoverRect = hover?.rect;
  const r = sel?.rect;

  return createPortal(
    <div {...UI_ATTR}>
      <style>
        {"[data-sf-editing],[data-sf-editing] *{color:transparent !important}" +
          // Disabled button / input par browser pointer events nahi bhejta → parent ko milein,
          // elementAtPoint position se disabled control khud dhoond leta hai
          ":is([data-sf-section],[data-sf-anchor]) :is(button,input,select,textarea,fieldset):disabled{pointer-events:none !important}" +
          // Store ka apna focus ring editor ke selection outline ke saath teesri line na bane
          ":is([data-sf-section],[data-sf-anchor]) :is(:focus,:focus-visible){outline:none !important}"}
      </style>
      {showHover ? (
        <div
          className="pointer-events-none fixed z-[2147483000] rounded-sm outline outline-1 outline-user-accent"
          style={{ top: hoverRect.top, left: hoverRect.left, width: hoverRect.width, height: hoverRect.height }}
        >
          <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-user-accent px-1.5 py-0.5 text-[10px] font-semibold leading-none text-user-accent-fg">
            {hover.label}
          </span>
        </div>
      ) : null}

      {r ? (
        <>
          <div
            className="pointer-events-none fixed z-[2147483000] rounded-sm outline outline-2 outline-user-accent"
            style={{ top: r.top, left: r.left, width: r.width, height: r.height }}
          />
          {/* List selection: baaki items (same style lagega) — halka dashed outline, toolbar sirf ek */}
          {(sel.others || []).map((o, i) => (
            <div
              key={i}
              className="pointer-events-none fixed z-[2147483000] rounded-sm outline-dashed outline-1 outline-user-accent"
              style={{ top: o.top, left: o.left, width: o.width, height: o.height }}
            />
          ))}
        </>
      ) : null}

      {r && resizable && !editing ? (
        <ResizeHandles
          rect={r}
          el={sel.el}
          styleKey={sel.key}
          scale={style?.scale}
          onResizeEnd={() => {
            justResized.current = true;
            setTimeout(() => {
              justResized.current = false;
            }, 0);
          }}
        />
      ) : null}
      {editing ? <InlineTextEditor key={editing.field.id} el={editing.el} field={editing.field} onDone={() => setEditing(null)} /> : null}
    </div>,
    document.body,
  );
}
