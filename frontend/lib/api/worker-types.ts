/**
 * Worker Dashboard API contracts. Mirrors backend/app/schemas/worker.py; keep the two in step.
 * Owner: Dev 2 (Kibiru).
 */

export type TranscriptType = "texas_ufm" | "federal" | "plain_verbatim";
export type CaseType = "civil" | "criminal_appeal" | "juvenile" | "parental_rights" | "termination" | "non_court";
export type DeliveryTier = "standard" | "expedited" | "rush" | "same_day";
export type AssignmentRole = "transcriber" | "proofreader" | "certifier";
export type AssignmentStatus = "offered" | "waiting_approval" | "in_progress" | "submitted_qa" | "returned" | "completed" | "declined";
export type ClearanceLevel = "standard" | "confidential" | "restricted";
export type VerificationStatus = "pending" | "verified" | "rejected";
export type SegmentReviewStatus = "pending" | "verified" | "corrected";
export type QaOutcome = "pass" | "rework_required" | "blocked";
export type PayrollStatus = "pending" | "held" | "payable" | "paid" | "disputed";
export type TemplateOptions = {
  include_index?: boolean; include_appearances?: boolean; b3_ruled?: boolean;
  caption?: string; font?: "courier_new" | "times_new_roman" | "arial"; margin_inches?: number;
  stipulations?: string; recording_date?: string; parties?: string;
  /** Split the delivery into volumes of this many pages; 0 or absent keeps one document. */
  volume_pages?: number;
};

export type OrderSummary = {
  id: string;
  reference: string;
  matter_name: string | null;
  transcript_type: TranscriptType;
  case_type: CaseType;
  delivery_tier: DeliveryTier;
  verbatim_mode: "true" | "clean";
  certification_required: boolean;
  timestamps_required: boolean;
  proceeding_type?: string | null;
  template_version?: number;
  timestamp_mode?: "off" | "periodic" | "speaker_change" | null;
  timestamp_interval_seconds?: number;
  protect_identities?: boolean;
  template_options?: TemplateOptions | null;
  redaction_categories?: string[] | null;
  redaction_policy_approved?: boolean;
  max_ai_runs?: number;
  redacted_copy_required: boolean;
  ai_authorized: boolean;
  external_ai_authorized?: boolean;
};

export type TranscriptionModel = {
  key: string;
  label: string;
  self_hosted: boolean;
  installed: boolean;
  permitted: boolean;
  coming_soon?: boolean;
};

export type FormatProfile = {
  actions?: Record<string,string>;
  snippets?: {label:string;text:string}[];
  transcript_type: string;
  version: number;
  label: string;
  source?: string;
  verbatim_mode: string;
  lines_per_page: number;
  chars_per_line_min: number;
  chars_per_line_max: number;
  q_a_markers: boolean;
  guidance: string[];
  template?: { base?: string; label: string; version?: number; catalog_version?: string; valid: boolean };
};

export type Assignment = {
  id: string;
  role: AssignmentRole;
  status: AssignmentStatus;
  due_at: string;
  accepted_at: string | null;
  submitted_at: string | null;
  order: OrderSummary;
  audio_seconds: number;
  low_confidence_segments: number;
  contains_sensitive: boolean;
  estimated_pay: number;
  pay_currency: string;
  available_to_claim: boolean;
  document_work?: boolean;
  format_profile?: FormatProfile | null;
};

export type Speaker = { id: string; label: string; display_name: string | null };

export type Segment = {
  id: string;
  segment_index: number;
  start_ms: number;
  end_ms: number;
  speaker_id: string | null;
  text: string;
  segment_type: "dialogue" | "action";
  action_category: string | null;
  dialogue_role: "Q" | "A" | "colloquy" | null;
  source: string;
  timing_estimated: boolean;
  confidence: number | null;
  review_status: SegmentReviewStatus;
  flagged: boolean;
  critical: boolean;
  flag_note: string | null;
  version: number;
};

export type SegmentPatch = {
  version: number;
  text?: string;
  segment_type?: "dialogue" | "action";
  action_category?: string | null;
  dialogue_role?: "Q" | "A" | "colloquy" | null;
  speaker_id?: string | null;
  start_ms?: number;
  end_ms?: number;
  verified?: boolean;
  flagged?: boolean;
  critical?: boolean;
  flag_note?: string | null;
};

export type Media = {
  url: string | null;
  mime_type: string | null;
  duration_seconds: number | null;
  available: boolean;
  reason: string | null;
  recordings?: { id: string; url: string | null; mime_type: string | null; duration_seconds: number | null; available: boolean; offset_ms: number }[];
};

export type Workspace = {
  glossary?: GlossaryTerm[];
  assignment: Assignment;
  editable: boolean;
  confidence_threshold: number;
  speakers: Speaker[];
  segments: Segment[];
  media: Media;
  format_profile?: FormatProfile | null;
  ai_runs_used?: number;
  max_ai_runs?: number;
};

export type SubmitResult = { assignment: Assignment; sensitive_index_empty: boolean; sensitive_tag_count: number };

export type GlossaryTerm = { id: string; term: string; expansion: string | null; category: string | null };

export type Quality = { index: number | null; scored_jobs: number; tier: string; assigned_tier?: string | null };

export type QaReview = {
  id: string;
  assignment_id: string;
  order_reference: string;
  role: AssignmentRole;
  rubric_version: string;
  accuracy: number | null;
  formatting: number | null;
  verification: number | null;
  first_pass: number | null;
  score: number | null;
  outcome: QaOutcome;
  error_categories: Record<string, number>;
  critical_errors: number;
  notes: string | null;
  created_at: string;
};

export type QaReviewInput = {
  accuracy: number | null;
  formatting: number | null;
  verification: number | null;
  first_pass: number | null;
  error_categories: Record<string, number>;
  critical_errors: number;
  notes: string | null;
  approve: boolean;
  gaps_confirmed: boolean;
};

export type QaFeedback = { quality: Quality; reviews: QaReview[] };

export type Earning = {
  id: string;
  currency: string;
  order_reference: string;
  role: AssignmentRole;
  calculated_amount: number;
  retained_amount: number;
  retention_release_at: string | null;
  status: PayrollStatus;
  paid_at: string | null;
  created_at: string;
};

export type EarningsSummary = { currency: string; pending: number; held: number; payable: number; paid: number; this_month: number; total_paid_out: number; pending_payout: number };
export type Earnings = {
  summary: EarningsSummary;
  summaries: EarningsSummary[];
  records: Earning[];
};

export type Certification = { name: string; issuer: string; expires_at?: string | null };

export type Profile = {
  full_name: string;
  email: string;
  role: string;
  skills: string[];
  certifications: Certification[];
  csr_eligible: boolean;
  csr_number: string | null;
  clearance_level: ClearanceLevel;
  verification_status: VerificationStatus;
  nda_signed: boolean;
  onboarding_test_passed: boolean;
  last_assessment_passed_at: string | null;
  assessment_current: boolean;
  quality: Quality;
  country: string | null;
  phone: string | null;
  residence: string | null;
  payout_currency: string;
  mobile_money_name: string | null;
  mobile_money_provider: string | null;
};

export type ProfileUpdate = {
  skills?: string[];
  certifications?: Certification[];
  csr_number?: string | null;
  country?: string | null;
  phone?: string | null;
  residence?: string | null;
  mobile_money_name?: string | null;
  mobile_money_provider?: string | null;
  payout_currency?: string | null;
};

export type Wallet = {
  id: string;
  worker_id: string;
  balance: number;
  currency: string;
  updated_at: string | null;
  transactions?: WalletTx[];
};

export type WalletTx = {
  id: string;
  tx_type: string;
  amount: number;
  currency: string;
  note: string | null;
  payroll_record_id: string | null;
  order_reference: string | null;
  created_at: string | null;
};

export type Overview = {
  full_name: string;
  active_jobs: number;
  offers: number;
  audio_seconds_7d: number;
  quality: Quality;
  earnings_this_month: number;
  earnings_currency: string;
  status_counts: Partial<Record<AssignmentStatus, number>>;
  daily_output: { date: string; audio_minutes: number }[];
  assignments: Assignment[];
  recent_completed_tasks: (Assignment & { completed_at: string | null })[];
  latest_reviews: QaReview[];
  clearance_level: ClearanceLevel | null;
  csr_eligible: boolean;
  blockers: string[];
};

export type AvailableAssessment = {
  assessment_type: "mcq" | "audio" | "written";
  pending_review: boolean;
  is_compulsory: boolean;
  id: string;
  title: string;
  category: string;
  description: string;
  instructions: string;
  is_timed: boolean;
  time_limit_minutes: number | null;
  passing_score_pct: number;
  question_count: number;
  best_score_pct: number | null;
  passed: boolean | null;
  attempts: number;
  allow_retakes: boolean;
  max_attempts: number;
  retakes_remaining: number;
  can_attempt: boolean;
  attempt_blocked_reason: string | null;
};

export type AssessmentQuestion = {
  practical_mode?: "manual" | "assisted";
  question_type: "mcq" | "audio" | "written";
  task_mode: "transcribe" | "proofread" | null;
  transcript_type: string | null;
  starter_text: string;
  audio: Media | null;
  id: string;
  prompt: string;
  options: { key?: string; label?: string; [k: string]: unknown }[] | string[];
  sort_order: number;
  marks: number;
};

export type McqResult = {
  status: "pending_review" | "graded";
  assessment_type: string;
  feedback: string | null;
  id: string;
  source_id: string;
  title_snapshot: string;
  score_pct: number | null;
  passed: boolean | null;
  attempt_count: number;
  completed_at: string;
};

export type LeaderboardRow = {
  worker_id: string;
  display_name: string;
  assessment_score: number | null;
  qa_index: number | null;
  review_stars: number | null;
  review_score: number | null;
  composite: number;
  rank: number;
  anonymized: boolean;
};

export type WorkHistoryRow = {
  /** Admin list only: why this task must be kept, or null when it can be deleted. */
  delete_blocker?: string | null;
  id: string;
  order_id: string;
  worker: string | null;
  order_reference: string | null;
  matter_name: string | null;
  role: string | null;
  status: string | null;
  transcript_type: string | null;
  due_at: string | null;
  accepted_at: string | null;
  submitted_at: string | null;
  created_at: string | null;
};
