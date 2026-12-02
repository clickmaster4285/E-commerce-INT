"use client";

/* ==========================================================
   STORE EDITOR — left sidebar list (structure)
   HEADER  · Announcement bar · Header ▸ (menu, logo, … profile) · Navigation bar
   PAGE    · sections ▸ (heading, text, buttons, cards …)  — drag / move / hide
   FOOTER  · Footer ▸ (about, columns, icons, newsletter & copyright)
   Click → right sidebar me us cheez ki simple controls (PartPanel).
   ========================================================== */

import { useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { ArrowDown, ArrowUp, ChevronRight, Eye, EyeOff, GripVertical, Plus } from "lucide-react";
import { useThemeEditorStore, defaultsOf, randomId } from "../useThemeEditorStore";
import { AREAS, CARD_PARTS, PAGE_PARTS, PAGE_PART_ORDER, POPUP_AREAS, SECTION_PARTS, SECTION_PART_ORDER, TOP_AREAS } from "../structure";
import { blockTitle, catalogOf, sectionLabel } from "./sectionCatalog";
import { isVisible, useHeaderLayout } from "./PartPanel";
import { zoneOf } from "@/storefront/headerLayout";

const iconBtn =
  "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-fg-muted transition hover:bg-subtle hover:text-fg disabled:opacity-30";

const rowCls = (active) =>
  `group flex min-h-8 items-center gap-1 rounded-lg border px-1 text-sm transition ${
    active ? "border-accent bg-accent-soft" : "border-transparent hover:border-line hover:bg-card-alt"
  }`;

function GroupTitle({ children, right = null }) {
  return (
    <div className="flex items-center justify-between px-1 pb-1 pt-2">
      <p className="text-[11px] font-bold uppercase tracking-wider text-fg-muted">{children}</p>
      {right}
    </div>
  );
}

function Caret({ open, onClick, label }) {
  return (
    <button type="button" onClick={onClick} className={iconBtn} aria-expanded={open} aria-label={open ? `Collapse ${label}` : `Expand ${label}`}>
      <ChevronRight size={13} className={`transition-transform ${open ? "rotate-90" : "rtl:rotate-180"}`} />
    </button>
  );
}

function ChildRow({ label, active, dim = false, onClick, actions = null }) {
  return (
    <li className={rowCls(active)}>
      <button type="button" onClick={onClick} className="flex min-w-0 flex-1 items-center py-1 ps-1 text-start">
        <span className={`truncate text-[13px] ${dim ? "text-fg-muted line-through decoration-fg-muted/40" : active ? "font-semibold text-accent" : "text-fg-secondary"}`}>{label}</span>
      </button>
      {actions}
    </li>
  );
}

/** Children list (andar ki line ke saath) */
function Children({ children }) {
  return <ul className="ms-3.5 space-y-0.5 border-s border-line ps-2 pt-0.5">{children}</ul>;
}

// ── Header / footer / announcement / navigation ──
function AreaNode({ area, selected, open, onToggle }) {
  const select = useThemeEditorStore((s) => s.select);
  const def = AREAS[area];
  const header = useHeaderLayout();
  const active = selected?.kind === "area" && selected.area === area;
  const hasChildren = def.children.length > 0;
  return (
    <li>
      <div className={rowCls(active)}>
        {hasChildren ? <Caret open={open} onClick={onToggle} label={def.label} /> : <span className="w-6 shrink-0" />}
        <button
          type="button"
          onClick={() => {
            select({ kind: "area", area });
            if (hasChildren && !open) onToggle();
          }}
          className="flex min-w-0 flex-1 items-center py-1 text-start"
        >
          <span className={`truncate font-medium ${active ? "text-accent" : "text-fg"}`}>{def.label}</span>
        </button>
      </div>
      {hasChildren && open ? (
        <Children>
          {def.children.map((child) => {
            const isActive = selected?.kind === "areaItem" && selected.area === area && selected.item === child.id;
            // Header items: dikhao / chhupao seedha list se
            const hidden = area === "header" && !zoneOf(header.layout, child.id);
            return (
              <ChildRow
                key={child.id}
                label={child.label}
                active={isActive}
                dim={hidden}
                onClick={() => select({ kind: "areaItem", area, item: child.id })}
                actions={
                  area === "header" ? (
                    <button
                      type="button"
                      className={`${iconBtn} ${hidden ? "" : "opacity-60 group-hover:opacity-100"}`}
                      onClick={() => header.toggle(child.id)}
                      aria-label={hidden ? `Show ${child.label}` : `Hide ${child.label}`}
                      title={hidden ? "Show" : "Hide"}
                    >
                      {hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                    </button>
                  ) : null
                }
              />
            );
          })}
        </Children>
      ) : null}
    </li>
  );
}

// ── Homepage section (drag + parts) ──
/** Section ke blocks (apne tabs / slides …) + "Add" row */
function BlockRows({ id, section, blockDef, selected, max }) {
  const select = useThemeEditorStore((s) => s.select);
  const setBlocks = useThemeEditorStore((s) => s.setBlocks);
  const blocks = section.blocks || [];
  const add = () => {
    const block = { id: randomId("b"), settings: defaultsOf(blockDef.settings) };
    setBlocks(id, [...blocks, block]);
    select({ kind: "block", id, blockId: block.id });
  };
  return (
    <>
      {blocks.map((block, i) => (
        <ChildRow
          key={block.id}
          label={blockTitle(blockDef, block, i)}
          active={selected?.kind === "block" && selected.id === id && selected.blockId === block.id}
          onClick={() => select({ kind: "block", id, blockId: block.id })}
        />
      ))}
      <li>
        <button
          type="button"
          disabled={blocks.length >= max}
          onClick={add}
          className="inline-flex h-7 items-center gap-1 ps-1 text-xs font-semibold text-accent hover:underline disabled:opacity-40"
        >
          <Plus size={12} /> Add {blockDef.label.toLowerCase()}
          {Number.isFinite(max) ? <span className="font-normal text-fg-muted">({blocks.length}/{max})</span> : null}
        </button>
      </li>
    </>
  );
}

function SectionNode({ id, section, label, schema, selected, open, onToggle, isFirst, isLast, isOpen, toggleOpen }) {
  const controls = useDragControls();
  const select = useThemeEditorStore((s) => s.select);
  const toggleSection = useThemeEditorStore((s) => s.toggleSection);
  const moveSection = useThemeEditorStore((s) => s.moveSection);
  const found = useThemeEditorStore((s) => s.partsIndex?.[id]);
  const parts = SECTION_PART_ORDER.filter((p) => found?.includes(p));
  const cardParts = CARD_PARTS.filter((p) => found?.includes(p));
  const def = schema.sectionTypes?.[section.type];
  const blockDef = def?.blocks || null;
  const blocksOn = Boolean(blockDef && isVisible(blockDef, section.settings, def.settings));
  // Featured products: tabs ke andar apne tabs; baaki sections me blocks seedhe section ke neeche
  const tabsHost = parts.includes("tabs") && blockDef;
  const hasChildren = parts.length > 0 || blocksOn;
  const max = blockDef?.max ?? schema.limits?.maxBlocks ?? Infinity;
  const active = selected?.kind === "section" && selected.id === id;
  const Icon = catalogOf(section.type).icon;
  return (
    <Reorder.Item value={id} dragListener={false} dragControls={controls} className="list-none">
      <div className={rowCls(active)}>
        {hasChildren ? <Caret open={open} onClick={onToggle} label={label} /> : <span className="w-6 shrink-0" />}
        <button
          type="button"
          onClick={() => {
            select({ kind: "section", id });
            if (hasChildren && !open) onToggle();
          }}
          className="flex min-w-0 flex-1 items-center gap-2 py-1 text-start"
        >
          <Icon size={14} className={`shrink-0 ${active ? "text-accent" : "text-fg-muted"}`} />
          <span className={`min-w-0 flex-1 truncate font-medium ${section.disabled ? "text-fg-muted line-through decoration-fg-muted/40" : active ? "text-accent" : "text-fg"}`}>{label}</span>
        </button>
        <div className="flex shrink-0 items-center opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
          <button type="button" className={iconBtn} disabled={isFirst} onClick={() => moveSection(id, -1)} aria-label="Move up" title="Move up">
            <ArrowUp size={12} />
          </button>
          <button type="button" className={iconBtn} disabled={isLast} onClick={() => moveSection(id, 1)} aria-label="Move down" title="Move down">
            <ArrowDown size={12} />
          </button>
          <button type="button" className={iconBtn} onClick={() => toggleSection(id)} aria-label={section.disabled ? "Show" : "Hide"} title={section.disabled ? "Show" : "Hide"}>
            {section.disabled ? <EyeOff size={12} /> : <Eye size={12} />}
          </button>
          <button
            type="button"
            onPointerDown={(e) => controls.start(e)}
            className="inline-flex h-6 w-5 cursor-grab touch-none items-center justify-center text-fg-muted active:cursor-grabbing"
            aria-label="Drag to reorder"
            title="Drag to reorder"
          >
            <GripVertical size={12} />
          </button>
        </div>
      </div>
      {open && hasChildren ? (
        <Children>
          {parts.map((part) => {
            const partActive = selected?.kind === "sectionPart" && selected.id === id && selected.part === part;
            // Cards ▸ product card ke hisse (image, brand, name, price …)
            if (part === "card" && cardParts.length) {
              const cardsKey = `c:${id}`;
              const cardsOpen = isOpen(cardsKey) || (selected?.kind === "sectionPart" && selected.id === id && cardParts.includes(selected.part));
              return (
                <li key={part}>
                  <div className={rowCls(partActive)}>
                    <Caret open={cardsOpen} onClick={() => toggleOpen(cardsKey)} label="Cards" />
                    <button
                      type="button"
                      onClick={() => {
                        select({ kind: "sectionPart", id, part });
                        if (!cardsOpen) toggleOpen(cardsKey);
                      }}
                      className="flex min-w-0 flex-1 items-center py-1 text-start"
                    >
                      <span className={`truncate text-[13px] ${partActive ? "font-semibold text-accent" : "text-fg-secondary"}`}>{SECTION_PARTS.card.label}</span>
                    </button>
                  </div>
                  {cardsOpen ? (
                    <Children>
                      {cardParts.map((cp) => (
                        <ChildRow
                          key={cp}
                          label={SECTION_PARTS[cp].label}
                          active={selected?.kind === "sectionPart" && selected.id === id && selected.part === cp}
                          onClick={() => select({ kind: "sectionPart", id, part: cp })}
                        />
                      ))}
                    </Children>
                  ) : null}
                </li>
              );
            }
            if (part !== "tabs" || !tabsHost) {
              return <ChildRow key={part} label={SECTION_PARTS[part].label} active={partActive} onClick={() => select({ kind: "sectionPart", id, part })} />;
            }
            // Tabs ▸ har tab (apne tabs) — standard tabs ho to switch karne ka rasta
            const tabsKey = `t:${id}`;
            const tabsOpen = isOpen(tabsKey) || (selected?.kind === "block" && selected.id === id);
            return (
              <li key={part}>
                <div className={rowCls(partActive)}>
                  <Caret open={tabsOpen} onClick={() => toggleOpen(tabsKey)} label="Tabs" />
                  <button
                    type="button"
                    onClick={() => {
                      select({ kind: "sectionPart", id, part });
                      if (!tabsOpen) toggleOpen(tabsKey);
                    }}
                    className="flex min-w-0 flex-1 items-center py-1 text-start"
                  >
                    <span className={`truncate text-[13px] ${partActive ? "font-semibold text-accent" : "text-fg-secondary"}`}>{SECTION_PARTS.tabs.label}</span>
                  </button>
                </div>
                {tabsOpen ? (
                  <Children>
                    {blocksOn ? (
                      <BlockRows id={id} section={section} blockDef={blockDef} selected={selected} max={max} />
                    ) : (
                      <li>
                        <button type="button" onClick={() => select({ kind: "sectionPart", id, part })} className="px-1 py-1 text-start text-[11px] text-fg-muted hover:text-fg">
                          Standard tabs. Choose “My own tabs” to edit each tab.
                        </button>
                      </li>
                    )}
                  </Children>
                ) : null}
              </li>
            );
          })}
          {blocksOn && !tabsHost ? (
            <>
              <li className="px-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-fg-muted">{blockDef.label}s</li>
              <BlockRows id={id} section={section} blockDef={blockDef} selected={selected} max={max} />
            </>
          ) : null}
        </Children>
      ) : null}
    </Reorder.Item>
  );
}

/* ── Product / category / cart / checkout … page ke apne parts (preview me jo mile) ──
   Click → right side controls; badlav us page type ke HAR page par lagta hai. */
export function PagePartsList() {
  const select = useThemeEditorStore((s) => s.select);
  const selected = useThemeEditorStore((s) => s.selected);
  const pageParts = useThemeEditorStore((s) => s.pageParts);
  const scope = useThemeEditorStore((s) => s.previewScope);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const found = pageParts?.main || [];
  const parts = PAGE_PART_ORDER.filter((p) => found.includes(p));
  const cardParts = CARD_PARTS.filter((p) => found.includes(p));
  const isActive = (part) => selected?.kind === "pagePart" && selected.scope === scope && selected.part === part;
  const pick = (part) => select({ kind: "pagePart", scope, part });
  const cardsShown = cardsOpen || (selected?.kind === "pagePart" && cardParts.includes(selected.part));
  const hasFilters = pageParts?.anchors?.includes("filters");
  const filtersShown = filtersOpen || (selected?.kind === "areaItem" && selected.area === "filters");
  return (
    <div className="space-y-0.5">
      {hasFilters ? (
        <ul className="mb-0.5 space-y-0.5">
          <AreaNode area="filters" selected={selected} open={filtersShown} onToggle={() => setFiltersOpen((o) => !o)} />
        </ul>
      ) : null}
      {parts.length ? (
        <ul className="space-y-0.5">
          {parts.map((part) =>
            part === "card" && cardParts.length ? (
              <li key={part}>
                <div className={rowCls(isActive(part))}>
                  <Caret open={cardsShown} onClick={() => setCardsOpen((o) => !o)} label="Product cards" />
                  <button
                    type="button"
                    onClick={() => {
                      pick(part);
                      setCardsOpen(true);
                    }}
                    className="flex min-w-0 flex-1 items-center py-1 text-start"
                  >
                    <span className={`truncate text-[13px] ${isActive(part) ? "font-semibold text-accent" : "text-fg-secondary"}`}>Product cards</span>
                  </button>
                </div>
                {cardsShown ? (
                  <Children>
                    {cardParts.map((cp) => (
                      <ChildRow key={cp} label={PAGE_PARTS[cp].label} active={isActive(cp)} onClick={() => pick(cp)} />
                    ))}
                  </Children>
                ) : null}
              </li>
            ) : (
              <ChildRow key={part} label={PAGE_PARTS[part].label} active={isActive(part)} onClick={() => pick(part)} />
            ),
          )}
        </ul>
      ) : (
        <p className="px-1 py-2 text-[11px] text-fg-muted">Nothing to edit found on this page yet. Wait for the preview to load, or click something in the preview.</p>
      )}
    </div>
  );
}

function SectionTree({ schema, selected, isOpen, toggle, onAddSection }) {
  const draft = useThemeEditorStore((s) => s.draft);
  const setOrder = useThemeEditorStore((s) => s.setOrder);
  const visibleOrder = draft.order.filter((id) => draft.sections[id]);
  const full = draft.order.length >= schema.limits.maxSections;
  return (
    <>
      {visibleOrder.length ? (
        <Reorder.Group axis="y" values={draft.order} onReorder={setOrder} className="space-y-0.5">
          {visibleOrder.map((id, index) => (
            <SectionNode
              key={id}
              id={id}
              section={draft.sections[id]}
              label={sectionLabel(schema, draft.sections[id])}
              schema={schema}
              selected={selected}
              isOpen={isOpen}
              toggleOpen={toggle}
              open={isOpen(`s:${id}`)}
              onToggle={() => toggle(`s:${id}`)}
              isFirst={index === 0}
              isLast={index === visibleOrder.length - 1}
            />
          ))}
        </Reorder.Group>
      ) : (
        <p className="rounded-lg border border-dashed border-line px-3 py-5 text-center text-xs text-fg-muted">No sections yet.</p>
      )}
      <button
        type="button"
        disabled={full}
        onClick={onAddSection}
        className="mt-1 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line text-xs font-semibold text-accent transition hover:border-accent hover:bg-accent-soft disabled:opacity-50"
      >
        <Plus size={14} /> Add section
      </button>
    </>
  );
}

/** middle: product / category page ka apna panel (homepage par sections tree) */
export default function StructurePanel({ schema, pageLabel, middle = null, onAddSection }) {
  const selected = useThemeEditorStore((s) => s.selected);
  const draft = useThemeEditorStore((s) => s.draft);
  const [openSet, setOpenSet] = useState(() => new Set(["header"]));
  // Selected cheez ka parent hamesha khula
  const autoOpen =
    selected?.kind === "areaItem" ? selected.area : selected?.kind === "sectionPart" || selected?.kind === "block" ? `s:${selected.id}` : null;
  const isOpen = (id) => openSet.has(id) || id === autoOpen;
  const toggle = (id) =>
    setOpenSet((cur) => {
      const next = new Set(cur);
      if (isOpen(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  if (!draft) return null;

  return (
    <div className="space-y-1">
      <GroupTitle>Header</GroupTitle>
      <ul className="space-y-0.5">
        {TOP_AREAS.map((area) => (
          <AreaNode key={area} area={area} selected={selected} open={isOpen(area)} onToggle={() => toggle(area)} />
        ))}
      </ul>

      <GroupTitle
        right={middle ? null : <span className="text-[11px] tabular-nums text-fg-muted">{draft.order.length}/{schema.limits.maxSections}</span>}
      >
        {pageLabel}
      </GroupTitle>
      {middle || (
        <>
          <ul className="mb-0.5 space-y-0.5">
            <AreaNode area="filters" selected={selected} open={isOpen("filters")} onToggle={() => toggle("filters")} />
          </ul>
          <SectionTree schema={schema} selected={selected} isOpen={isOpen} toggle={toggle} onAddSection={onAddSection} />
        </>
      )}

      <GroupTitle>Footer</GroupTitle>
      <ul className="space-y-0.5">
        <AreaNode area="footer" selected={selected} open={isOpen("footer")} onToggle={() => toggle("footer")} />
      </ul>

      {/* Drawers, dropdowns, hamburger sidebar — chuno to preview me khud khulte hain */}
      <GroupTitle>Popups &amp; menus</GroupTitle>
      <ul className="space-y-0.5">
        {POPUP_AREAS.map((area) => (
          <AreaNode key={area} area={area} selected={selected} open={isOpen(area)} onToggle={() => toggle(area)} />
        ))}
      </ul>
    </div>
  );
}
