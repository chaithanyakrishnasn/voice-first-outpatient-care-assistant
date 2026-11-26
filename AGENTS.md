# WisprBot repository instructions

WisprBot is a multilingual, voice-first clinic assistant for patients, caregivers, nurses, and clinicians. The development target is a local Next.js app backed by a dedicated MongoDB Atlas database containing fictional data.

## Start here

- Use the [implementation plan](docs/implementation-plan.md) for phase order, workflow acceptance criteria, and the demo script.
- Use the [architecture guide](docs/architecture.md) for role permissions, API contracts, data models, provider setup, and failure handling.
- Treat the phases and scripts below as proposed until their implementation is present. Start with Phase 0 in a fresh workspace. Update the docs in the same change when implementation alters an interface, command, or acceptance criterion.

## Workflow rules

- Derive the authenticated actor on the server. Check patient, encounter, assignment, and caregiver grant permissions on every protected read, write, playback, and workflow resume. Apply the same checks to identifiers obtained from the model or conversation history.
- Validate route inputs and Gemini outputs before passing them into application code. Keep data access and mutations in typed server-side services. Use LangGraph for routing, checkpoints, clarification, and review gates.
- Ask for clarification when multiple dates, medicines, documents, or appointments could match. Read back the precise action and obtain explicit confirmation before submitting intake, creating or changing appointments, setting reminders, or sending questions. Require clinician approval for the exact draft or translation revision being approved or shared.
- Recheck permissions and affected record versions when committing an action. Make retries idempotent and keep slot changes atomic. Announce the persisted result only after the write succeeds.
- Preserve negation, uncertainty, original-language wording, reviewed corrections, and speaker attribution. Keep patient statements, caregiver observations, and prior records attributable to their respective sources. Show a source and date for retrieved clinical information.
- Ground clinical content in authorized records and attributed statements. Read medication instructions as recorded. Route requests for clinical interpretation and unclear or conflicting instructions to the care team.
- Keep an editable text path available wherever speech is supported. Treat Wispr output as a generated transcript and send reviewed input to LangGraph. Keep provider credentials server-side. Use fictional data in fixtures and provider checks, keep raw audio out of persistent storage, and exclude transcripts and record excerpts from operational logs.

## Development commands

Use [the setup guide](README.md) to configure the app and fixtures. Use the checks relevant to the phase and report any skipped checks or unverified provider paths.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local Next.js application. |
| `npm run seed` | Initialize the dedicated Atlas demo database with repeatable fictional fixtures. |
| `npm run demo:check` | Verify demo fixtures, availability, and provider configuration. |
| `npm run lint` | Run ESLint. |
| `npm run typecheck` | Run TypeScript validation. |
| `npm test` | Run Vitest unit and workflow tests. |
| `npm run test:e2e` | Run Playwright against the demo application. |
| `npm run build` | Verify a production Next.js build. |

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
