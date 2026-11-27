# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

AGENTS.md (imported above) holds the workflow rules, the npm command table, and the Next.js 16 warning: read `node_modules/next/dist/docs/` before writing Next.js code. The interface contracts are in `docs/architecture.md`, phase acceptance criteria in `docs/implementation-plan.md`, and the demo/release runbook in `docs/release-demo.md`. Update those docs in the same change when an interface, command, or acceptance criterion changes.

## Running checks

- Single unit test file: `npx vitest run tests/unit/voice.test.ts`; single test by name: `npx vitest run -t "<name>"`. Vitest only picks up `tests/unit/**/*.test.ts`.
- Single e2e spec: `npx playwright test tests/e2e/intake.spec.ts`. Playwright needs `MONGODB_URI`, `MONGODB_DB`, and `DEMO_ACCOUNT_PASSWORD` exported for a dedicated test database (Atlas or a replica set, because appointment writes use transactions), a prior `npm run seed`, and `npx playwright install chromium`.
- Playwright starts its own server on `127.0.0.1:3100` and runs with `workers: 1` because the specs share one seeded database. It preloads `tests/e2e/speech-fixtures.mjs`, which patches `fetch` to return deterministic Gemini and Wispr responses. When you change a prompt or response shape, update that fixture too. `WISPRBOT_E2E_PRODUCTION=1` runs against `next start` (build first). `WISPRBOT_DEMO_TEXT=1` blanks the provider keys to test the text-only path.
- `npm run typecheck` runs `next typegen` before `tsc`, because route `params` types are generated.
- `seed` and `demo:check` load `.env.local` through `node --env-file-if-exists`. The seed is idempotent: IDs stay stable and slot occupancy is preserved. For fresh appointment slots, use a new database name with the `wisprbot_demo` prefix.

## Architecture

**Request path.** Browser → Route Handler in `src/app/api/**` → typed service in `src/lib/**` → MongoDB. Server components in `src/app/(clinic)/**` call the same services directly. The conversation API routes are thin wrappers around `voiceRoute()` in `src/lib/voice/route.ts`, which does the same-origin check on non-GET requests, resolves the actor via `currentActor()` (`src/lib/session.ts`, cookie `wisprbot_session`), and maps `ConversationError` / `ProviderUnavailable` to 4xx/503 JSON with `Cache-Control: no-store` (`src/lib/http.ts`). Request bodies are parsed with zod schemas from `src/lib/voice/contracts.ts`.

**Data layer.** `src/lib/data.ts` defines the collection types (accounts, patients, grants, assignments, encounters, documents, slots, …) and the shared Mongo client. Roles are `patient | caregiver | nurse | clinician`. Locales are `te-IN | ml-IN | en-IN`. Caregiver grants carry independent `intake | booking | records` scopes, which `patientVisit()` in `src/lib/care/access.ts` checks for patient-side surfaces. Staff access goes through active `staffAssignments` per encounter.

**Conversations: one engine, several surfaces.** `src/lib/voice/conversations.ts` is the hub. A conversation has a `surface`: `practice`, `intake`, `follow-up`, `personal-records`, `consultation`, or `record-search`. The surface is authorized when the conversation is created and again when it is loaded (`requireConversation`). `advanceConversation()` takes a reviewed turn or a decision, then dispatches by surface into the LangGraph graph in `src/lib/voice/graph.ts` (`prepare` → `review`, with `interrupt()` for pending decisions, checkpointed by `MongoDBSaver`). Each surface's domain logic lives in its own module:
- `src/lib/intake/`: intake draft fields and corrections (`draft.ts`), confirmed submission and clinician review (`service.ts`)
- `src/lib/consultation/`: two-way translation turns and staff record search
- `src/lib/care/`: recaps, appointment booking/reschedule/cancel (transactional slot changes in `appointments.ts`), follow-up workflow and intent parsing
- `src/lib/records/`: personal records, medication reminders, care-team questions

Every reply follows the `ConversationReply` contract in `contracts.ts`: `responseId`, `replyText`, `locale`, `sourceRefs`, plus optional clarification choices, a pending decision (`decisionId` + `revision`), or a committed result. Decisions must match the current pending revision, or the server returns 409.

**Providers.** `src/lib/voice/providers.ts` wraps Gemini (`@google/genai`), Wispr REST transcription, and Google Cloud TTS. Every provider is optional. With no key, the code falls back to readback of the reviewed text and the editable text path. `wav.ts` validates the 16 kHz mono WAV capture.

**UI.** `src/app/(clinic)/[view]/page.tsx` dispatches to `patient-portal.tsx`, `caregiver-workspace.tsx`, or `staff-workspace.tsx`, with data assembled in `src/lib/workspace.ts`. Styling is one design system: tokens (light/dark) and component classes in `src/app/globals.css`, plus stateless primitives (`PageHeader`, `ContextBar`, `Chip`, `RecordRow`, `BackLink`, `EmptyState`) in `src/app/(clinic)/_components/ui.tsx`. Reuse these instead of adding ad-hoc colours or one-off styles. The voice screens keep all conversation state in `voice/use-conversation.ts`. `voice-practice.tsx` only lays out the thread, current step, composer, and side panels, and passes the refs separately so the React Compiler lint rule `react-hooks/refs` passes. Playwright relies on accessible names, labels, and some DOM structure (handoff `<article>`/`<dl>`, the "Consultation turns" region `> ol > li`, one `<time>` in the patient visit region, and unique link names), so check `tests/e2e` before renaming or duplicating visible text. The interface language is a cookie (`wisprbot_ui_locale`) handled by `src/lib/ui-copy.ts`, `src/app/ui-server.ts`, and `src/app/ui-language.tsx`. It is separate from the speech/workflow locale on the account. UI strings and workflow copy are keyed per locale, so any new user-facing text needs `en-IN`, `te-IN`, and `ml-IN` entries.

**Time.** Store timestamps in UTC. Resolve and display appointments and reminders in `Asia/Kolkata`.
