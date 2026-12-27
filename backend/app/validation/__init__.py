"""Validation — linters (25-line, layout) and QA checks on rendered output."""

from app.validation.format_lint import LintResult, lint_segments

__all__ = ["LintResult", "lint_segments"]
