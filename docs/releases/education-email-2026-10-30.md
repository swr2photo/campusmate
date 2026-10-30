# Education directory and university email — 2026-10-30

The complete user-supplied source is retained in `education_sources` by migration
0019. The supported institution directory contains 21 institutions; the supplied
text explicitly associates 173 faculties/colleges with 8 of them. Generic faculty
templates are retained in the source, not fabricated as associations for every
university. This is user-supplied data, not a verified nationwide census.

`education_institutions` and `education_faculties` use institution IDs and a
composite institution/name key. The API role receives SELECT only. Authenticated
`GET /v1/education` returns the database catalog. The mobile app ships the same
catalog, tested for exact parity with the backend seed. Schools without a supplied
faculty list permit manual entry instead of showing PSU faculties.

Free discovery defaults to the caller's university; other/all universities require
the server-checked advancedFilters entitlement. The university is resolved from
the authenticated account email, not editable profile text. A university change
clears the faculty selection. Profile saves validate changed faculties against the
supplied institution catalog, while preserving unchanged legacy profile values.

The business-identity gate incorrectly required `@psu.ac.th` even though signup
accepted other university emails. It now uses the same university-email validator.
Email verification remains required. The login screen also incorrectly required
Firebase providerData to show verification instructions; Rust users have no such
providerData. It now checks emailVerified directly and shows a prominent email
destination, steps, resend, webmail and retry-sign-in actions. Resend authenticates
the entered account when it differs from an earlier pending session.

Evidence:

- Cloud Build e5f3c815-8ab5-4fe7-8341-40634f074584: 97 Rust library tests passed;
  migration applied to disposable PostgreSQL; catalog counts checked.
- Migration build fe7b9452-6588-46a4-8fa7-0f1c5bdaf5ab: schema migrations and runtime
  grants applied successfully to the existing Neon deployment database.
- `scripts/test-education.cjs`: catalog/domain/faculty linkage and Babel checks.
- `scripts/test-verification-resend.cjs`: recipient switching and verified-account
  no-op checked against the real service function with a mocked backend.
- Campus email tests: 9 passed. Login Babel transform passed.
- Read-only mail audit dea253dc-b985-4b2f-96b2-68d688c5944f: last 30 days showed
  provider delivery acceptance for current account domains psu.ac.th (19),
  cmu.ac.th (1), up.ac.th (1), with no undelivered items in those groups. This
  does not establish inbox placement or delivery for every university. The
  worker deletes recipient/token payloads after completion; domains were grouped
  by current account email, so later account email changes can affect grouping.

Deployment image:
`registry.fly.io/campusmate-backend-502731779521:deployment-01M64DCXJ3X9449YWKA8VQKEHD`

No verification email was sent as a test, no verification bypass was added, and
no app-store build or physical-device UI test was performed in this change.
