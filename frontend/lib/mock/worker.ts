/**
 * Mock data for the Worker Dashboard until the FastAPI worker endpoints exist.
 * Shapes mirror the planned `assignments`, `qa_reviews` and `payroll_records` tables
 * (docs/LexScribe_Technology_Stack_and_System_Design_v1.0.md §5). Replace with lib/api calls.
 */

export type TranscriptType = "texas_ufm" | "federal" | "plain_verbatim";
export type AssignmentRole = "transcriber" | "proofreader" | "certifier";
export type AssignmentStatus = "offered" | "in_progress" | "submitted_qa" | "returned" | "completed";

export type Assignment = {
  id: string;
  orderRef: string;
  caseType: string;
  transcriptType: TranscriptType;
  role: AssignmentRole;
  audioSeconds: number;
  lowConfidenceSegments: number;
  status: AssignmentStatus;
  dueAt: string;
  sensitive: boolean;
};

export const transcriptTypeLabel: Record<TranscriptType, string> = {
  texas_ufm: "Texas UFM",
  federal: "Federal",
  plain_verbatim: "Plain Verbatim",
};

export const statusMeta: Record<
  AssignmentStatus,
  { label: string; tone: "success" | "warning" | "error" | "info" | "neutral" }
> = {
  offered: { label: "New Offer", tone: "neutral" },
  in_progress: { label: "In Progress", tone: "success" },
  submitted_qa: { label: "In QA", tone: "info" },
  returned: { label: "Returned", tone: "error" },
  completed: { label: "Completed", tone: "success" },
};

export const workerProfile = {
  name: "Kelvin Kibiru",
  clearance: "Level 2 — Confidential",
  csrEligible: false,
  skills: ["Transcription", "Proofreading"],
};

export const workerKpis = {
  activeJobs: { value: 4, trend: 12.5, spark: [2, 3, 2, 4, 3, 5, 4] },
  audioThisWeekSec: { value: 6 * 3600 + 25 * 60, trend: 8.1, spark: [40, 55, 48, 70, 62, 80, 77] },
  qaScore: { value: 96.4, trend: 1.8, spark: [92, 93, 95, 94, 96, 95, 96] },
  earningsThisMonth: { value: 1842.5, trend: 14.3, spark: [300, 420, 380, 610, 540, 720, 690] },
};

export const assignments: Assignment[] = [
  {
    id: "as_01",
    orderRef: "LS-2026-1047",
    caseType: "Civil — Deposition",
    transcriptType: "texas_ufm",
    role: "transcriber",
    audioSeconds: 3720,
    lowConfidenceSegments: 18,
    status: "in_progress",
    dueAt: "2026-12-02T17:00:00Z",
    sensitive: true,
  },
  {
    id: "as_02",
    orderRef: "LS-2026-1046",
    caseType: "Criminal Appeal",
    transcriptType: "federal",
    role: "proofreader",
    audioSeconds: 5400,
    lowConfidenceSegments: 6,
    status: "returned",
    dueAt: "2026-12-01T21:00:00Z",
    sensitive: false,
  },
  {
    id: "as_03",
    orderRef: "LS-2026-1049",
    caseType: "Juvenile Hearing",
    transcriptType: "texas_ufm",
    role: "transcriber",
    audioSeconds: 2460,
    lowConfidenceSegments: 22,
    status: "offered",
    dueAt: "2026-12-04T17:00:00Z",
    sensitive: true,
  },
  {
    id: "as_04",
    orderRef: "LS-2026-1043",
    caseType: "Interview",
    transcriptType: "plain_verbatim",
    role: "transcriber",
    audioSeconds: 1800,
    lowConfidenceSegments: 3,
    status: "submitted_qa",
    dueAt: "2026-12-03T12:00:00Z",
    sensitive: false,
  },
  {
    id: "as_05",
    orderRef: "LS-2026-1038",
    caseType: "Civil — Hearing",
    transcriptType: "federal",
    role: "transcriber",
    audioSeconds: 4200,
    lowConfidenceSegments: 0,
    status: "completed",
    dueAt: "2026-11-28T17:00:00Z",
    sensitive: false,
  },
];

/** Audio minutes completed per day, this week vs last week. */
export const weeklyOutput = {
  days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  thisWeek: [62, 85, 70, 104, 92, 48, 0],
  lastWeek: [55, 70, 66, 80, 88, 30, 12],
};

export const qaFeedback = [
  {
    orderRef: "LS-2026-1046",
    reviewer: "QA · Mary A.",
    score: 88,
    note: "Speaker labels inconsistent after p.14; two Q/A lines exceed the 25-line page rule.",
    categories: ["Formatting", "Speaker ID"],
    at: "2026-12-01T09:12:00Z",
  },
  {
    orderRef: "LS-2026-1038",
    reviewer: "QA · John O.",
    score: 99,
    note: "Clean transcript. Glossary terms applied correctly.",
    categories: [],
    at: "2026-11-29T15:40:00Z",
  },
];
