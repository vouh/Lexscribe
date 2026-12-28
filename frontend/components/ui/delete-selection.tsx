"use client";

import { Trash2 } from "lucide-react";
import { Button } from "./primitives";

export function DeleteSelection({ ids, selected, onChange, onDelete, busy = false }: {
  ids: string[]; selected: string[]; onChange: (ids: string[]) => void;
  onDelete: (ids: string[]) => void; busy?: boolean;
}) {
  const shown = selected.filter(id => ids.includes(id));
  return <div className="flex flex-wrap items-center gap-3 text-xs text-navy">
    <label className="flex items-center gap-2"><input type="checkbox" aria-label="Select all shown"
      checked={!!ids.length && shown.length === Math.min(ids.length, 200)} disabled={busy || !ids.length}
      onChange={e => onChange(e.target.checked ? ids.slice(0, 200) : [])} />{ids.length > 200 ? "Select first 200 shown" : "Select shown"}</label>
    {!!shown.length && <Button variant="ghost" disabled={busy} onClick={() => onDelete(shown)}>
      <Trash2 className="size-3.5" />Delete selected ({shown.length})</Button>}
  </div>;
}

export function toggleSelected(current: string[], id: string) {
  return current.includes(id) ? current.filter(value => value !== id) : [...current, id].slice(0, 200);
}
