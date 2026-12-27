import type { ReactNode } from "react";

/** Plain scrollable table with the dashboard's header and row styling. */
export function DataTable({ headers, children, minWidth = 640 }: { headers: string[]; children: ReactNode; minWidth?: number }) {
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full text-left text-sm text-navy" style={{ minWidth }}>
        <thead className="bg-skeleton">
          <tr>{headers.map((h) => <th key={h} scope="col" className="px-5 py-3 font-semibold whitespace-nowrap">{h}</th>)}</tr>
        </thead>
        <tbody className="[&_td]:px-5 [&_td]:py-3 [&_tr]:border-t [&_tr]:border-line-neutral">{children}</tbody>
      </table>
    </div>
  );
}

export const inputClass = "mt-1 w-full rounded-btn border border-line bg-surface px-3 py-2 text-sm text-navy";
