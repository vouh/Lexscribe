"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Copy, Eye, EyeOff, GripVertical, Plus, Trash2 } from "lucide-react";
import { inputClass } from "@/components/ui/data-table";
import type { Align, InvoiceDesign, InvoiceSection, InvoiceTheme, SectionType } from "@/lib/api/invoices";
import { cn } from "@/lib/utils";

/* The section list follows SWEET1LIVE's email builder: add, drag or nudge, duplicate, hide, remove. */

const LABEL: Record<SectionType, string> = {
  header: "Logo", title: "Title", details: "Invoice details", items: "Items", total: "Total", text: "Text", divider: "Line", spacer: "Space", footer: "Footer",
};
const FIELDS: [string, string][] = [["client", "Client"], ["email", "Email"], ["number", "Number"], ["issued", "Issued"], ["due", "Valid until"], ["order", "Order"], ["terms", "Terms"]];
const COLOURS: [Exclude<keyof InvoiceTheme, "font">, string][] = [["paper", "Paper"], ["ink", "Text"], ["muted", "Small text"], ["accent", "Accent"], ["line", "Lines"], ["band", "Logo band"]];
const NEW: Partial<Record<SectionType, Partial<InvoiceSection>>> = {
  header: { align: "left", style: "plain" }, title: { text: "Invoice", align: "left" }, details: { columns: 2, fields: FIELDS.map(([key]) => key) },
  text: { text: "", align: "left" }, divider: { tone: "line" }, spacer: { height: 24 }, footer: { text: "", align: "center" },
};
const small = "inline-flex size-8 items-center justify-center rounded-btn text-muted hover:bg-cream hover:text-navy disabled:opacity-30";

export function DesignEditor({ design, onChange }: { design: InvoiceDesign; onChange: (design: InvoiceDesign) => void }) {
  const { blocks, theme } = design;
  const [open, setOpen] = useState<string | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const set = (next: InvoiceSection[]) => onChange({ ...design, blocks: next });
  const patch = (id: string, change: Partial<InvoiceSection>) => set(blocks.map((b) => (b.id === id ? { ...b, ...change } : b)));
  const paint = (change: Partial<InvoiceTheme>) => onChange({ ...design, theme: { ...theme, ...change } });

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= blocks.length) return;
    const next = [...blocks];
    next.splice(to, 0, ...next.splice(from, 1));
    set(next);
  }
  function add(type: SectionType) {
    const section = { ...NEW[type], id: crypto.randomUUID(), type };
    // New sections go above the footer.
    const foot = blocks.findIndex((b) => b.type === "footer");
    const at = foot === -1 || type === "footer" ? blocks.length : foot;
    set([...blocks.slice(0, at), section, ...blocks.slice(at)]);
    setOpen(section.id);
  }

  return <div className="space-y-5 text-sm text-navy">
    <section>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="font-semibold">Sections</h3>
        <label className="relative inline-flex items-center gap-1 font-semibold text-violet"><Plus className="size-4" aria-hidden />Add
          <select aria-label="Add a section" value="" disabled={blocks.length >= 30} onChange={(e) => add(e.target.value as SectionType)} className="absolute inset-0 cursor-pointer opacity-0">
            <option value="" disabled>Add a section</option>
            {(Object.keys(LABEL) as SectionType[]).filter((type) => !["items", "total"].includes(type) || !blocks.some((b) => b.type === type)).map((type) => <option key={type} value={type}>{LABEL[type]}</option>)}
          </select>
        </label>
      </div>
      <ul className="divide-y divide-line-neutral rounded-btn border border-line">
        {blocks.map((block, index) => {
          const expanded = open === block.id;
          const plain = block.type === "items" || block.type === "total";
          return <li key={block.id} onDragOver={(e) => { if (dragging !== null) { e.preventDefault(); setOver(index); } }}
            onDrop={(e) => { e.preventDefault(); if (dragging !== null) move(dragging, index); setDragging(null); setOver(null); }}
            className={cn(dragging === index && "opacity-40", over === index && dragging !== null && dragging !== index && "bg-cream")}>
            <div className="flex items-center gap-1 px-1.5 py-1">
              <span draggable aria-hidden title="Drag to move" onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", block.id); setDragging(index); }}
                onDragEnd={() => { setDragging(null); setOver(null); }} className="cursor-grab px-1 text-muted active:cursor-grabbing"><GripVertical className="size-4" /></span>
              <button type="button" disabled={plain} aria-expanded={plain ? undefined : expanded} onClick={() => setOpen(expanded ? null : block.id)} className={cn("flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left", block.hidden && "text-muted line-through")}>
                <span className="shrink-0 font-medium">{LABEL[block.type]}</span>{block.text && <span className="truncate text-xs text-muted">{block.text}</span>}
                {!plain && <ChevronDown className={cn("ml-auto size-3.5 shrink-0 text-muted transition-transform", expanded && "rotate-180")} aria-hidden />}
              </button>
              <button type="button" className={small} disabled={!index} aria-label={`Move ${LABEL[block.type]} up`} onClick={() => move(index, index - 1)}><ArrowUp className="size-3.5" /></button>
              <button type="button" className={small} disabled={index === blocks.length - 1} aria-label={`Move ${LABEL[block.type]} down`} onClick={() => move(index, index + 1)}><ArrowDown className="size-3.5" /></button>
              {block.type !== "total" && <>
                {!plain && <button type="button" className={cn(small, "max-sm:hidden")} disabled={blocks.length >= 30} aria-label={`Duplicate ${LABEL[block.type]}`} onClick={() => set([...blocks.slice(0, index + 1), { ...block, id: crypto.randomUUID() }, ...blocks.slice(index + 1)])}><Copy className="size-3.5" /></button>}
                <button type="button" className={small} aria-label={`${block.hidden ? "Show" : "Hide"} ${LABEL[block.type]}`} onClick={() => patch(block.id, { hidden: !block.hidden })}>{block.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}</button>
                <button type="button" className={small} aria-label={`Remove ${LABEL[block.type]}`} onClick={() => set(blocks.filter((b) => b.id !== block.id))}><Trash2 className="size-3.5" /></button>
              </>}
            </div>
            {expanded && !plain && <Settings block={block} onChange={(change) => patch(block.id, change)} />}
          </li>;
        })}
      </ul>
    </section>
    <section>
      <h3 className="mb-2 font-semibold">Look</h3>
      <div className="grid grid-cols-3 gap-3">
        {COLOURS.map(([key, label]) => <label key={key} className="flex items-center gap-2 text-xs">
          <input type="color" value={theme[key]} onChange={(e) => paint({ [key]: e.target.value })} className="size-8 shrink-0 cursor-pointer rounded-btn border border-line bg-surface p-0.5" />{label}
        </label>)}
      </div>
      <div className="mt-3"><Choice label="Letters" value={theme.font} options={[["serif", "Classic"], ["sans", "Modern"]]} onChange={(font) => paint({ font })} /></div>
    </section>
  </div>;
}

function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T | undefined; options: [T, string][]; onChange: (value: T) => void }) {
  return <div role="group" aria-label={label} className="flex items-center justify-between gap-3">
    <span className="text-xs text-muted">{label}</span>
    <span className="inline-flex rounded-btn border border-line p-0.5 text-xs">{options.map(([key, name]) =>
      <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={cn("rounded-btn px-2.5 py-1 font-semibold", value === key ? "bg-amber text-on-accent" : "hover:bg-cream")}>{name}</button>)}</span>
  </div>;
}

const ALIGN: [Align, string][] = [["left", "Left"], ["center", "Centre"], ["right", "Right"]];

function Settings({ block, onChange }: { block: InvoiceSection; onChange: (change: Partial<InvoiceSection>) => void }) {
  const { type } = block;
  const fields = block.fields ?? [];
  return <div className="space-y-3 border-t border-line-neutral bg-cream/40 px-3 py-3">
    {type === "title" && <input aria-label="Title" maxLength={60} value={block.text ?? ""} onChange={(e) => onChange({ text: e.target.value })} className={inputClass} />}
    {(type === "text" || type === "footer") && <>
      <textarea aria-label={LABEL[type]} rows={3} maxLength={1000} value={block.text ?? ""} onChange={(e) => onChange({ text: e.target.value })} className={inputClass} />
      <p className="flex flex-wrap gap-1.5">{["client", "number", "order", "total", "due"].map((tag) => <button key={tag} type="button" title="Filled in on each invoice" onClick={() => onChange({ text: `${block.text ?? ""}{${tag}}` })} className="rounded-btn border border-line bg-surface px-2 py-0.5 text-xs text-muted hover:text-navy">{`{${tag}}`}</button>)}</p>
    </>}
    {type === "header" && <Choice label="Style" value={block.style} options={[["plain", "Plain"], ["band", "Band"]]} onChange={(style) => onChange({ style })} />}
    {["header", "title", "text", "footer"].includes(type) && <Choice label="Position" value={block.align} options={ALIGN} onChange={(align) => onChange({ align })} />}
    {type === "details" && <>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">{FIELDS.map(([key, label]) => <label key={key} className="inline-flex items-center gap-1.5"><input type="checkbox" checked={fields.includes(key)} onChange={(e) => onChange({ fields: e.target.checked ? [...fields, key] : fields.filter((f) => f !== key) })} />{label}</label>)}</div>
      <Choice label="Columns" value={block.columns} options={[[1, "1"], [2, "2"], [3, "3"]]} onChange={(columns) => onChange({ columns })} />
    </>}
    {type === "divider" && <Choice label="Colour" value={block.tone} options={[["line", "Light"], ["accent", "Accent"]]} onChange={(tone) => onChange({ tone })} />}
    {type === "spacer" && <label className="flex items-center gap-3 text-xs text-muted">Height<input type="range" min={4} max={160} step={4} value={block.height ?? 24} onChange={(e) => onChange({ height: Number(e.target.value) })} className="flex-1" /></label>}
  </div>;
}
