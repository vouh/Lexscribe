from fastapi import APIRouter

router = APIRouter(prefix="/worker", tags=["worker"])

# Planned (Dev 2 · Charter §3.2):
#   GET   /worker/assignments              queue scoped to clearance + CSR eligibility
#   POST  /worker/assignments/{id}/accept
#   GET   /worker/orders/{id}/segments     AI draft segments with confidence
#   PATCH /worker/segments/{id}            editor autosave (writes segment_corrections)
#   GET   /worker/orders/{id}/glossary
#   GET   /worker/qa-reviews
#   GET   /worker/earnings                 read-only payroll_records
