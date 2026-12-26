export const formats = [
  {
    slug: "texas-ufm",
    name: "Texas UFM",
    badge: "Court Certified",
    description:
      "Strict Texas Uniform Format Manual compliance: 25 lines per page, exact Q/A indentation, speaker attribution, and CSR-ready certification blocks.",
    points: ["25-line automated layout linter", "Texas CSR certification ready", "DOCX & court-ready PDF"],
    details: [
      ["Governing standard", "Texas Uniform Format Manual (Supreme Court of Texas)"],
      ["Purpose", "Official trial and appellate records"],
      ["Page layout", "Ruled box with 25 numbered, double-spaced lines; Q. and A. on fixed tabs"],
      ["Certification", "Texas CSR or court-approved transcriber"],
      ["Redaction", "Texas rules (TRCP 21c / TRAP 9.8 to 9.10)"],
      ["Verbatim style", "Strict verbatim; stricken text remains in the record"],
    ],
    sample: " 3    Q.    Please state your name for the record.\n 4    A.    Grace Otieno.",
  },
  {
    slug: "federal",
    name: "Federal Format",
    badge: "Federal Courts",
    description:
      "Formatted to Judicial Conference of the United States standards for federal depositions, hearings, and appellate filings.",
    points: ["Standardized federal margins & headers", "Line-numbered transcript output", "Verbatim accuracy audit"],
    details: [
      ["Governing standard", "Judicial Conference / AO guidelines and local rules"],
      ["Purpose", "Official federal court records"],
      ["Page layout", "25 numbered lines, without a ruled box"],
      ["Certification", "Official court reporter"],
      ["Redaction", "Federal standard for sensitive personal information"],
      ["Verbatim style", "Strict verbatim; stricken text remains in the record"],
    ],
    sample: " 3    Q     Please state your name for the record.\n 4    A     Grace Otieno.",
  },
  {
    slug: "plain-verbatim",
    name: "Plain Verbatim",
    badge: "Discovery & Review",
    description:
      "Clean, searchable, word-for-word legal transcripts ideal for witness interviews, internal investigations, and rapid case prep.",
    points: ["Speaker-turn timestamps", "Matter glossary alignment", "Fast turnaround options"],
    details: [
      ["Governing standard", "LexScribe house style"],
      ["Purpose", "Meetings, interviews, examinations under oath, and research"],
      ["Page layout", "Full speaker names and timestamps, without line numbers or a ruled box"],
      ["Certification", "Delivered as an uncertified transcript"],
      ["Redaction", "Redacted copy available on request"],
      ["Verbatim style", "Choose true verbatim or clean verbatim"],
    ],
    sample: "[00:00:12]  INTERVIEWER:   Please state your name for the record.\n[00:00:15]  GRACE OTIENO:  Grace Otieno.",
  },
];

export const steps = [
  {
    step: "01",
    href: "/how-it-works/upload",
    image: "/landing/upload-recreated.webp",
    title: "Upload Confidential Media",
    body: "Direct-to-Cloudflare R2 encrypted uploads with automated virus scanning and media duration verification.",
    details: [
      ["Prepare your order", "Tell us the transcript format, certification requirements, number of speakers, audio quality, and turnaround you need."],
      ["Upload through the client portal", "Upload audio or video recordings securely through the client portal. Encrypted uploads are scanned for viruses, and the media duration is verified."],
      ["Include reference material", "Provide a matter glossary, name spellings, exhibits, or prior volumes to help your transcriber prepare an accurate record."],
    ],
  },
  {
    step: "02",
    href: "/how-it-works/human-verification",
    image: "/landing/verify-recreated.webp",
    title: "Legal Transcription & Review",
    body: "Every transcript is prepared by a vetted legal transcriber and verified word-for-word against the audio.",
    details: [
      ["Confidential handling", "Your recording is handled confidentially by the legal transcribers assigned to your order."],
      ["Assigned legal transcribers", "Work is routed to eligible transcribers based on jurisdiction, transcript type, and clearance. Jobs requiring a CSR signature are assigned only to CSRs."],
      ["Verification against the audio", "Every transcript is verified word-for-word against the original recording. Matter glossaries keep names and terminology consistent."],
    ],
  },
  {
    step: "03",
    href: "/redaction",
    image: "/landing/library-recreated.webp",
    title: "Controlled Redaction & QA",
    body: "Inline sensitive-data tagging, affirmative sensitive-data indexing, approval controls, and independent QA review.",
    details: [],
  },
  {
    step: "04",
    href: "/delivery",
    image: "/landing/law-recreated.webp",
    title: "Certified Delivery",
    body: "Download immutable originals and approved redacted derivatives in DOCX and PDF, verified against 25-line rules.",
    details: [],
  },
];
