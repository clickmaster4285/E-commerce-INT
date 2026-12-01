"use client";

/* ==========================================================
   STORE EDITOR STATE (zustand)
   draft (theme JSON) + selection + undo/redo + save status.
   Server sync (autosave / publish) page.js me hota hai; yahan sirf
   pure state transitions — har change ek naya immutable draft.
   ========================================================== */

import { create } from "zustand";
import { buildDefaultProductTemplate } from "@/storefront/themeDefaults";
import { compactStyle } from "@/storefront/elementStyles";

const HISTORY_LIMIT = 50;

const clone = (v) => (typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
const randomId = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 8)}`;

export const defaultsOf = (fields = []) =>
  Object.fromEntries(fields.map((f) => [f.key, f.default === undefined ? null : clone(f.default)]));

export const useThemeEditorStore = create((set, get) => ({
  draft: null,
  revision: 0,
  selected: null, // { kind: "section", id } | { kind: "theme", group } | { kind: "menus" }
  past: [],
  future: [],
  dirty: false,
  saveState: "idle", // idle | saving | saved | error | conflict
  saveError: null,

  // Server se load / reload (history reset)
  load: ({ draft, revision }) =>
    set({ draft: clone(draft), revision, past: [], future: [], dirty: false, saveState: "idle", saveError: null }),

  select: (selected) => set({ selected }),

  // Preview se: har section me kaun se parts hain { [sectionId]: ["heading", "card", …] } (draft / undo ka hissa nahi)
  partsIndex: {},
  setPartsIndex: (partsIndex) => set({ partsIndex }),
  // Preview ke current page ke apne parts (<main>, section ke bahar) + page par maujood areas (filters …)
  pageParts: { main: [], anchors: [] },
  setPageParts: (pageParts) => set({ pageParts }),
  // Preview abhi kis page type par hai ("product", "cart", "category" …) — page parts ki keys isi scope me
  previewScope: "home",
  setPreviewScope: (previewScope) => set({ previewScope }),
  // Preview ne naapa: selected element kitna khisak sakta hai (surface ke andar) — { key, x: [min%, max%], y: [minPx, maxPx] }
  moveRoom: null,
  setMoveRoom: (moveRoom) => set({ moveRoom }),

  // Har edit yahan se — updater(draftCopy) mutate kar sakta hai
  update: (updater) => {
    const { draft, past, batch } = get();
    if (!draft) return;
    const next = clone(draft);
    updater(next);
    // Batch (drag gesture) chal raha ho → sirf pehla change history me, baqi usi step me merge
    if (batch?.pushed) {
      set({ draft: next, future: [], dirty: true });
      return;
    }
    if (batch) batch.pushed = true;
    set({ draft: next, past: [...past, draft].slice(-HISTORY_LIMIT), future: [], dirty: true });
  },

  // Edit mode: ek element ka style merge (null value = woh property hatao) / reset
  setElementStyle: (key, patch) =>
    get().update((d) => {
      d.elements = d.elements && typeof d.elements === "object" ? d.elements : {};
      const next = patch === null ? null : compactStyle({ ...(d.elements[key] || {}), ...patch });
      if (next) d.elements[key] = next;
      else delete d.elements[key];
    }),

  // Color picker drag jaisi continuous edits → ek hi undo step
  batch: null,
  beginBatch: () => set({ batch: { pushed: false } }),
  endBatch: () => set({ batch: null }),

  undo: () => {
    const { past, draft, future } = get();
    if (!past.length) return;
    set({ draft: past[past.length - 1], past: past.slice(0, -1), future: [draft, ...future], dirty: true });
  },

  redo: () => {
    const { past, draft, future } = get();
    if (!future.length) return;
    set({ draft: future[0], future: future.slice(1), past: [...past, draft], dirty: true });
  },

  markSaving: () => set({ saveState: "saving", saveError: null }),
  markSaved: (revision, savedDraft) =>
    set((s) => ({
      revision,
      saveState: "saved",
      // Save ke dauran naya edit hua ho to dirty rehne do
      dirty: s.draft !== savedDraft ? s.dirty : false,
    })),
  markSaveError: (saveState, saveError) => set({ saveState, saveError }),

  // ── Section helpers ──
  // insertAt (optional) = order index (preview ke "+" / "add below" se); warna end me
  addSection: (type, schemaType, insertAt) => {
    const { draft } = get();
    if (!draft) return;
    const id = schemaType.limit === 1 && !draft.sections[type] ? type : randomId(type);
    get().update((d) => {
      d.sections[id] = { type, disabled: false, settings: defaultsOf(schemaType.settings), blocks: [] };
      const at = Number.isInteger(insertAt) && insertAt >= 0 && insertAt <= d.order.length ? insertAt : d.order.length;
      d.order.splice(at, 0, id);
    });
    set({ selected: { kind: "section", id } });
  },

  removeSection: (id) => {
    get().update((d) => {
      delete d.sections[id];
      d.order = d.order.filter((x) => x !== id);
    });
    if (get().selected?.id === id) set({ selected: null });
  },

  // limit (schema) di ho to usse zyada copies nahi (preview toolbar se bhi)
  duplicateSection: (id, limit = Infinity) =>
    get().update((d) => {
      const src = d.sections[id];
      if (!src) return;
      if (d.order.filter((x) => d.sections[x]?.type === src.type).length >= limit) return;
      const copyId = randomId(src.type);
      d.sections[copyId] = clone(src);
      // Blocks ki ids bhi nayi (do sections me same block id na ho)
      d.sections[copyId].blocks = (src.blocks || []).map((b) => ({ ...clone(b), id: randomId("b") }));
      d.order.splice(d.order.indexOf(id) + 1, 0, copyId);
    }),

  toggleSection: (id) =>
    get().update((d) => {
      if (d.sections[id]) d.sections[id].disabled = !d.sections[id].disabled;
    }),

  moveSection: (id, delta) =>
    get().update((d) => {
      const i = d.order.indexOf(id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= d.order.length) return;
      [d.order[i], d.order[j]] = [d.order[j], d.order[i]];
    }),

  setOrder: (order) =>
    get().update((d) => {
      d.order = order;
    }),

  setSectionSetting: (id, key, value) =>
    get().update((d) => {
      if (d.sections[id]) d.sections[id].settings = { ...d.sections[id].settings, [key]: value };
    }),

  setBlocks: (id, blocks) =>
    get().update((d) => {
      if (d.sections[id]) d.sections[id].blocks = blocks;
    }),

  // ── Product page template (draft.templates.product) ──
  // Purane drafts me template nahi hota → pehli edit par default (aaj ka layout)
  updateProductTemplate: (updater) =>
    get().update((d) => {
      d.templates = d.templates || {};
      if (!d.templates.product) d.templates.product = buildDefaultProductTemplate();
      const tpl = d.templates.product;
      tpl.settings = tpl.settings || {};
      tpl.info = tpl.info || { order: [], blocks: {} };
      tpl.below = tpl.below || { order: [], blocks: {} };
      updater(tpl);
    }),

  addProductBlock: (zone, type, def) => {
    const id = def.limit === 1 ? type : randomId(type);
    get().updateProductTemplate((tpl) => {
      if (tpl[zone].blocks[id]) return;
      tpl[zone].blocks[id] = { type, disabled: false, settings: defaultsOf(def.settings) };
      tpl[zone].order.push(id);
    });
    set({ selected: { kind: "productBlock", zone, id } });
  },

  removeProductBlock: (zone, id) => {
    get().updateProductTemplate((tpl) => {
      delete tpl[zone].blocks[id];
      tpl[zone].order = tpl[zone].order.filter((x) => x !== id);
    });
    const sel = get().selected;
    if (sel?.kind === "productBlock" && sel.id === id) set({ selected: null });
  },

  setSectionStyle: (id, key, value) =>
    get().update((d) => {
      if (d.sections[id]) d.sections[id].style = { ...(d.sections[id].style || {}), [key]: value };
    }),

  // Theme preset → sirf colors / typography / layout replace (sections ka content same)
  applyPreset: (preset) =>
    get().update((d) => {
      for (const [group, values] of Object.entries(preset?.settings || {})) {
        d.settings[group] = { ...(d.settings[group] || {}), ...clone(values) };
      }
    }),

  // Store template badlo (schema.storeTemplates ka entry). Colors / fonts / menus / content same
  // rehte hain; template kuch section types allow na kare (sectionTypes) to wo sections hat jate hain
  // (warna backend validator draft reject karta). Undo se wapas.
  setTemplate: (template) =>
    get().update((d) => {
      d.templateId = template.id;
      const allowed = Array.isArray(template.sectionTypes) ? template.sectionTypes : null;
      if (!allowed) return;
      d.order = (d.order || []).filter((id) => {
        if (allowed.includes(d.sections?.[id]?.type)) return true;
        delete d.sections[id];
        return false;
      });
    }),

  setGlobalSetting: (group, key, value) =>
    get().update((d) => {
      d.settings[group] = { ...(d.settings[group] || {}), [key]: value };
    }),

  setMenu: (menuKey, items) =>
    get().update((d) => {
      d.menus = { ...(d.menus || {}), [menuKey]: items };
    }),
}));

export { randomId };
