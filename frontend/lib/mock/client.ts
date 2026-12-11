/** Demo-only client records. Replace with the typed client once /client APIs exist. */
export type ClientOrderStatus = "Awaiting files" | "In transcription" | "In quality review" | "Ready for delivery" | "Complete";

export type ClientOrder = {
  id: string;
  matter: string;
  type: string;
  proceeding: string;
  status: ClientOrderStatus;
  due: string;
  created: string;
  amount: string;
  paid: boolean;
  progress: number;
  timeline: { label: string; date?: string; done: boolean; current?: boolean }[];
};

export const clientOrders: ClientOrder[] = [
  {
    id: "LS-2026-1047", matter: "Anderson v. Westlake", type: "Texas UFM · Certified", proceeding: "Deposition", status: "In quality review", due: "Dec 12, 2026", created: "Nov 30, 2026", amount: "$184.50", paid: true, progress: 76,
    timeline: [
      { label: "Order received", date: "Nov 30", done: true }, { label: "Recording secured", date: "Nov 30", done: true },
      { label: "Transcription", date: "Dec 04", done: true }, { label: "Quality review", date: "In progress", done: false, current: true },
      { label: "Delivery", done: false },
    ],
  },
  {
    id: "LS-2026-1043", matter: "Harris interview", type: "Plain Verbatim", proceeding: "Witness interview", status: "Ready for delivery", due: "Dec 12, 2026", created: "Nov 27, 2026", amount: "$96.00", paid: true, progress: 94,
    timeline: [
      { label: "Order received", date: "Nov 27", done: true }, { label: "Recording secured", date: "Nov 27", done: true },
      { label: "Transcription", date: "Dec 02", done: true }, { label: "Quality review", date: "Dec 04", done: true },
      { label: "Delivery", date: "Preparing files", done: false, current: true },
    ],
  },
  {
    id: "LS-2026-1038", matter: "Parker v. City", type: "Federal · Uncertified", proceeding: "Hearing", status: "Complete", due: "Nov 29, 2026", created: "Nov 20, 2026", amount: "$242.00", paid: true, progress: 100,
    timeline: [
      { label: "Order received", date: "Nov 20", done: true }, { label: "Recording secured", date: "Nov 20", done: true },
      { label: "Transcription", date: "Nov 25", done: true }, { label: "Quality review", date: "Nov 27", done: true },
      { label: "Delivery", date: "Nov 29", done: true },
    ],
  },
];

export const clientInvoices = [
  { id: "INV-2026-1047", orderId: "LS-2026-1047", matter: "Anderson v. Westlake", date: "Nov 30, 2026", amount: "$184.50", status: "Paid" },
  { id: "INV-2026-1043", orderId: "LS-2026-1043", matter: "Harris interview", date: "Nov 27, 2026", amount: "$96.00", status: "Paid" },
  { id: "INV-2026-1038", orderId: "LS-2026-1038", matter: "Parker v. City", date: "Nov 20, 2026", amount: "$242.00", status: "Paid" },
];
