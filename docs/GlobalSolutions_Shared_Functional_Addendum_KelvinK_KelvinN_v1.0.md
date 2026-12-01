# GlobalSolutions Shared Functional Addendum KelvinK KelvinN v1.0

> Converted from [`originals/GlobalSolutions_Shared_Functional_Addendum_KelvinK_KelvinN_v1.0.pdf`](originals/GlobalSolutions_Shared_Functional_Addendum_KelvinK_KelvinN_v1.0.pdf). Multi-column tables are kept as preformatted text. The PDF is authoritative.

Shared Functional Addendum

For Kelvin Kibiru and Kelvin Ndungu

GlobalSolutions Texas Legal Transcription Platform

This document supplements the previously issued Kelvin Kibiru and Kelvin Ndungu development
plans.

Purpose: to highlight functional requirements that both developers must understand and implement
consistently.

Prepared for internal developer handoff
Based on the functional specification prepared by Erick Otuoma

1. How to Use This Addendum

This document does not replace the previously issued workstream plans. It should be read
alongside:

Kelvin Kibiru -- Transcription Operations / GS Deck workstream
Kelvin Ndungu -- Existing Website Scope Amendment / Client Platform workstream
The uploaded functional specification: "Legal Transcription Platform -- Functional

Specification"

Primary purpose: ensure that both systems use the same vocabulary, intake logic, order structure,
transcript types, certification logic, redaction workflow, and audit expectations.

Architectural rule: the client-facing platform, operations platform, and future social acquisition
module must behave as one connected system even if developed by different people.

2. Executive Summary of What Is Newly Clarified

Launch jurisdiction is Texas only.
Service lines are: (a) transcription, and (b) proofreading/scoping.
Delivery modes are: certified and uncertified.
Three transcript types must be supported at launch: Texas UFM, federal, and plain verbatim

business transcripts.
The system must distinguish between true verbatim, clean verbatim, tagging, redaction, redacted

copies, and unredacted originals.
The intake form is a configuration engine, not a simple enquiry form. It determines template,

certificate, redaction regime, price, eligibility, and QA checklist.
The worker-side platform must own formatting through templates and validation, rather than

relying on transcriber memory.
Every order must maintain an audit trail and preserve the unredacted original.
Client pricing, worker payroll, and management reporting must all read from the same source-of-

truth commercial logic.

3. Shared Source-of-Truth Business Rules  Confirmed/Required Rule
Texas-only launch scope.
```text
 Area                                     Transcription plus proofreading/scoping.
 Jurisdiction                             Certified and uncertified records.
 Services                                 Texas UFM, federal, and plain verbatim.
 Delivery modes                           Secure upload, controlled access, audit trail, and
 Transcript types                         no alteration of the original record.
 Confidentiality principle                Tag first; redaction is controlled and derived. The
```

original unredacted copy is retained.
```text
 Redaction principle                      Transcript type, certification mode, and case type
```

determine which worker may receive the job.
```text
 Eligibility principle                    Formatting, content quality, redaction handling,
```

QA principle

```text
Area                  Confirmed/Required Rule
```

and chain-of-custody are objective, logged, and
reviewable.

4. Shared Vocabulary That Both Developers Must Respect

Verbatim: Court records are true verbatim. Business transcripts may be true or clean verbatim. This
choice must be captured at intake and passed into the order configuration.

Tagging: Workers identify sensitive content and apply structured tags such as {{SENS:SSN}}. Tagging is
not deletion.

Redaction: A derived redacted copy may be produced when required for filing or public use. The
original remains unchanged.

Redacted vs unredacted copy: The unredacted version is the master record; the redacted version is
generated only where required.

Certificate logic: Certified jobs require the correct certificate page and, where applicable, routing to a
CSR or approved transcriber.

5. End-to-End Workflow: One Connected System

1. 1. Lead enters system via website, social ops, direct enquiry, or returning client account.
2. 2. Client completes intake and upload. The intake answers configure the order automatically.
3. 3. Client receives quote/estimator output and payment terms.
4. 4. Payment is secured before assignment according to the job type and commercial rules.
5. 5. Order is created and pushed into GS Deck / operations.
6. 6. System loads the correct template, certificate rule, redaction rule set, and QA checklist.
7. 7. Job is assigned to an eligible worker based on transcript type, jurisdiction, certification, and

clearance.
8. 8. Transcriber works inside a controlled production workflow using templates, validation, glossary

support, and sensitive-data tagging.
9. 9. QA/proofreading verifies transcript quality, format compliance, and redaction/tagging accuracy.
10. 10. Certified/uncertified output is finalised, redacted copy produced if required, and delivery

package released to the client portal.
11. 11. Client downloads, requests revision if applicable, or accepts delivery.
12. 12. Finance, payroll, reporting, and performance data are updated from the same order record.

6. Specific Impact on Kelvin Ndungu (Client Platform)

```text
Client Platform Area  What Must Change / Exist         Why It Matters
Service presentation  Website must present the three   Clients must know what can be
                      transcript types,                certified, what is uncertified,

Client Platform Area       What Must Change / Exist         Why It Matters
Confidentiality page       proofreading/scoping, and        and which format they are
Estimator / quote engine   certification scope clearly.     ordering.
```

Add a dedicated confidentiality  This directly addresses buyer
```text
Intake form                and data-handling page.          concerns about remote legal
Secure upload                                               transcription.
Client account area        Estimator must reflect the       Quotes and final billing must
Payment flow               approved pricing logic and       remain commercially
Sample / proof materials   output only the client-facing    consistent.
```

price.
Build the full intake gate with  The intake is the control point
```text
                           cascade logic from the           that configures the entire job.
```

functional specification.
```text
                           Upload must be encrypted and     Email-based file transfer should
                           tied to the order object.        be avoided.
                           Must support status tracking,    Client experience and retention
                           secure downloads, revision       depend on visibility and
                           requests, and invoices.          control.
                           Standard jobs prepay in full;    Assignment cannot happen
                           bespoke/large orders require a   before the financial gate is
                           separate quoted flow.            satisfied.
                           Show redacted/watermarked        This reduces buyer anxiety and
                           examples and explain the QA      supports conversion.
```

process.

7. Specific Impact on Kelvin Kibiru (Operations / GS Deck)

```text
Operations Area            What Must Exist                  Why It Matters
Template library           Templates must be keyed by       Workers should never format
Single rule spec           transcript type · case type and  from scratch.
```

loaded automatically.
```text
Format validator / linter  Formatting rules must be         This creates consistency and
Glossary / term bank       encoded once and drive           reduces hidden variation.
Sensitive-data workflow    templates, validators, and
Assignment routing         onboarding.                      This becomes the objective
                           System must log format           quality dataset.
```

violations by type and by
```text
                           worker.                          Accuracy and consistency
                           Per-matter names, terms, and     depend on it.
```

exhibit references must be
```text
                           stored and reused.               This is the required legal and
                           Recognise  tag  index            operational workflow.
```

optionally redact derived copy.  Not every worker can perform
```text
                           Jobs must route by transcript    every job.
```

type, certification
requirements, jurisdiction, and
worker clearance.

```text
Operations Area        What Must Exist                   Why It Matters
QA scoring             Feedback loops must record        This drives retraining and job
Audit trail            error category trends over time.  routing.
                       Track who touched each file,      Chain-of-custody is part of the
Management calculator  when, and which version was       product.
```

changed.
```text
Onboarding gate        Commercial engine must            Payroll accuracy must match
                       compute worker pay, QA pay,       the commercial model.
```

additionals, and margin.
```text
                       Workers must pass                 This protects production quality
                       formatting/compliance checks      from day one.
```

before live work.

8. Cross-System Integration Requirements

One order ID must exist across the client platform and GS Deck.
The intake form must pass structured configuration data directly into operations.
Order states must be shared and synchronised across both systems.
Pricing data used for estimation, quoting, billing, and payroll must come from the same controlled

commercial engine.
Client-visible statuses must be derived from actual operational states, not manually re-entered text.
Revision requests must reopen the correct job state and preserve the prior audit history.
Certification mode, transcript type, case type, redaction requirement, and deadline must be passed

as first-class fields, not hidden notes.
Sensitive-data tags and the sensitive-data index should be treated as system artifacts, not optional

comments.

9. Shared Order Data Model (Conceptual)

Every order should be treated as a stack of linked artifacts. The exact technical schema can vary, but
these layers must exist conceptually and operationally:

Client/order shell (identity, matter, commercial terms, deadline, intake answers).
Source media package (audio/video and upload metadata).
Transcript draft / working content layer.
Template / formatting layer.
Sensitive-data tagging layer.
Certificate / certification layer.
Redacted copy layer (conditional when required).
QA layer (checks, findings, approvals).
Delivery package layer (client-ready outputs, invoices, download actions).
Audit trail layer (events, timestamps, owners, versions).

10. Important Planning Note: Commercial Model Conflict to Resolve

This uploaded functional specification introduces a per-audio-minute pricing model. Earlier
management discussions and previous development plans referenced a per-page model. Because this
affects both Kelvin Ndungu and Kelvin Kibiru, the developers should not hard-code a single
irreversible pricing basis until management confirms the final rule.

Recommended approach: implement a configurable pricing engine abstraction.
Client platform should be able to show an estimator using the chosen commercial basis.
Operations/payroll logic should read the same configurable commercial inputs.
Until final confirmation, build the architecture so that pricing basis can be changed without

rewriting the order model.

11. Social Ops / Acquisition Implication

The recently discussed social operations plan should be understood as a lead-generation layer that
feeds the same intake and order system. It should not become a disconnected workflow.

Social leads should route into the same intake form / CRM entry path used by other prospects.
Qualified leads from LinkedIn/Facebook should land in the client platform, not remain trapped in

DMs.
GS Deck should eventually expose a social/acquisition module or at minimum a lead-tracking

bridge.
Desmond should lead the architecture for this layer because it touches website, CRM, GS Deck, QA,

and reporting.

12. Immediate Actions Required from Both Developers

```text
Developer        Immediate Action                    Output Expected
Kelvin Ndungu    Review current website scope        A gap analysis and revised
                 against the intake, upload,         implementation sequence for
Kelvin Kibiru    estimator, confidentiality,         globalsolutionsug.online.
```

account-area, and payment
```text
Both developers  requirements in this                A gap analysis and revised
Desmond          addendum.                           operations build sequence.
```

Review GS Deck against
```text
                 template enforcement,               A shared interface/data
                 validation, tagging/indexing,       contract draft.
                 assignment routing, audit trail,    An architecture/integration
                 and management calculator           brief that prevents duplication
                 requirements.                       and drift.
```

Align on shared fields, order
states, and data payloads
passed between systems.
Own overall integration
architecture, including social
ops feed, data contracts, and

```text
Developer  Immediate Action            Output Expected
```

source-of-truth decisions.

13. Final Instruction to Both Developers

Do not treat the client platform and operations platform as separate businesses. They are two
faces of the same transcription system. The website gathers and configures the work; GS Deck
executes, validates, and records the work; finance and reporting close the loop; social operations feed
the intake engine. All four layers must remain aligned.

Read this addendum together with your existing plan, not in isolation. Where this addendum
creates a direct conflict with older documents, flag the conflict explicitly and request management
confirmation before hard-coding the behaviour.

GlobalSolutions -- Internal Developer Addendum
For Kelvin Kibiru, Kelvin Ndungu, and Desmond

