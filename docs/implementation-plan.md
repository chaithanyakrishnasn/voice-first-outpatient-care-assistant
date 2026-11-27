# WisprBot phase-wise implementation plan

WisprBot helps patients, caregivers, nurses, and clinicians communicate and act on clinic information before, during, and after a visit. Build and verify all ten workflows locally using fictional records in MongoDB Atlas. The hackathon walkthrough uses three connected workflows in the same application.

Start at Phase 0 and proceed in order. Each phase lists the expected behavior and its acceptance checks. See the [architecture guide](architecture.md) for interfaces and system rules and the [repository instructions](../AGENTS.md) for coding and verification requirements.

## Phase 0 — App foundation

- Initialize one Next.js App Router project with React, strict TypeScript, Node.js route handlers, and an npm lockfile. Establish the development scripts in `AGENTS.md`, a local setup guide, and an environment template containing variable names and safe defaults.
- Build sign-in and role workspaces for patient, caregiver, nurse, and clinician accounts. Give staff an assigned encounter list and a patient-specific view. Give caregivers a patient selector based on active grants. Use a shared consultation view in a later phase for staff and patient turns on the clinic tablet.
- Connect the MongoDB Node.js driver to a dedicated Atlas database. Seed two patients, their visits and dated records, assigned and unassigned staff, an authorized caregiver, a clinician schedule with a competing slot, and scenarios for ambiguous records and conflicting instructions. Document how to inspect the seeded collections in Compass.

**Acceptance.** A developer can install, seed, and start the app locally. Rerunning the seed leaves stable fixture identities. Each role reaches the correct workspace, and direct requests for another patient’s resources are denied. Lint, type checking, the test harness, and the build run from npm scripts.

## Phase 1 — Voice and workflow foundation

- Add push-to-talk recording, microphone status, editable text, and accessible submit and replay controls. Use Wispr Flow REST for in-app transcription when the organization has API access. Support typed input or Wispr desktop dictation in the same editable field. Preserve both the generated transcript and the reviewed version when in-app transcription was used.
- Add a server-side Gemini adapter for structured intent, extraction, and translation, and Google Cloud Text-to-Speech playback in Telugu, Malayalam, and Indian English. Show the text while audio loads or when synthesis fails.
- Build a LangGraph conversation entry point and typed response contract. Checkpoint by conversation with `MongoDBSaver`. Exercise clarification, pending decisions, and resume through a mock workflow before connecting writes.

**Acceptance.** A mixed Telugu–English turn can be reviewed, edited, submitted, and answered with visible text and replayable audio. Missing Wispr credentials, denied microphone access, or a transcription error leaves the editable input usable. Reloading preserves a pending workflow decision. Provider doubles cover the path without credentials, and live language checks are recorded separately. [Wispr REST quickstart](https://api-docs.wisprflow.ai/rest_api_quickstart) · [Google Cloud speech voices](https://docs.cloud.google.com/text-to-speech/docs/chirp3-hd)

## Phase 2 — Intake, spoken correction, and staff handoff

**Workflow 1 — Voice check-in.** Ask a short follow-up when an intake detail such as onset is missing. Keep the patient’s reason for visiting, reported timing, volunteered details, and unresolved questions. Record “I don’t remember” as stated uncertainty and continue the intake.

**Workflow 2 — Spoken review and correction.** Read back the draft in the patient’s language. Apply the correction to the relevant detail, distinguish a reference to a previous visit from the current concern, and read back the revised draft. Submit only the latest confirmed revision. Show the nurse the structured note beside the original-language reviewed transcript, with generated wording and edits available for provenance.

**Workflow 3 — Nurse handoff and clinician briefing.** Present the confirmed intake in the nurse’s encounter queue. In the clinician view, show current statements alongside the last visit, recorded allergies, and recent prescriptions or reports. Link each sourced item to its record and date. Let the clinician review, edit, and approve the current draft before saving it as a clinical note.

**Acceptance.** A Telugu-speaking patient can correct the onset and confirm the second readback. An earlier version cannot be submitted after an edit. “I don’t know if I had a fever” survives transcription review, extraction, and handoff as uncertainty. The clinician can open each cited source and approve the exact revision reviewed.

## Phase 3 — During-consultation translation and staff lookup

**Workflow 4 — Two-way voice translation.** Add independent patient and clinician push-to-talk controls in the consultation view. Show whose turn it is, confirm the reviewed source text before translation, and play the result in the other speaker’s preferred language. Keep the original and translated text paired by turn and support replay by sentence. Let speakers correct a turn and let staff take over when wording stays unclear.

**Workflow 5 — Staff voice search.** Resolve requests such as “open the report from the last visit” within the patient record currently in view. Filter by document type, visit, and date. Ask for a choice when several records fit, open the authorized selection, and retain a scoped reference for “show the last one again.”

**Acceptance.** Patient and clinician can exchange and replay turns across Telugu and English or Malayalam. Correcting a turn replaces its active translation and preserves its history. Staff can disambiguate two reports, open the selected report, and switch patients without carrying a stale reference into the new context.

## Phase 4 — Approved recap and appointment changes

**Workflow 6 — Patient-friendly visit recap.** Draft a short recap from the clinician’s approved instructions. Show the text and translation to the clinician for review before sharing that revision. In the patient portal, replay the full recap or find and read its follow-up date or clinic contact details. Show the source encounter and date.

**Workflow 8 — Booking, rescheduling, and cancellation.** Resolve references such as “same doctor” from the relevant encounter. Look up seeded availability for the requested date and time window. Speak and show the available options. For the selected slot or cancellation, read back the exact local date, time, clinician, and location. Accept a clear voice confirmation or the matching on-screen action. Recheck availability and authority when committing, then show the resulting booking reference and staff schedule state.

**Acceptance.** A patient can replay shared instructions and book with the same clinician in one conversation. The clinician’s edit invalidates an earlier approval. Booking appears in the staff schedule, a duplicate confirmation returns the original reference, and a competing request produces a slot conflict. Rescheduling updates the appointment and both slots together. When the new slot is unavailable, the original appointment remains booked. Cancellation releases the slot and refreshes both views.

**Hackathon milestone.** Phases 0–4 provide the three core demo stories. Continue with Phase 5 for the full product scope and with Phase 6 for release verification.

## Phase 5 — Patient records, reminders, and caregiver access

**Workflow 7 — Prescription lookup and reminders.** Find the latest authorized prescription, clarify which medicine the patient means, and show and read the recorded instructions and prescription date. Offer an in-app reminder when the instructions support a clear schedule. Save the schedule only after the patient confirms it. For missing or conflicting instructions, let the patient review and confirm a question with the relevant documents attached to the staff inbox.

**Workflow 9 — Personal records and reports.** Let patients locate available reports and approved visit notes by date, visit, or document type. Read the relevant documented section with its source date. If a report is pending, show its recorded status. For requests that need interpretation, capture a question, attach the relevant source, and send it to the staff inbox after confirmation.

**Workflow 10 — Caregiver-assisted check-in.** Let the caregiver select the subject of the visit from active grants. Use the intake workflow to review and confirm observations, keeping the caregiver identity and speaker role distinct from patient statements. Allow delegated booking and record lookup only when the grant includes those permissions. Show the source of each statement in the clinician view.

**Acceptance.** The portal prioritises **Check in** for the selected visit and promotes **View recap and appointments** after submission. Patients can open recent records, distinguish pending reports, filter the full record list, and see their next confirmed appointment. An in-app reminder appears with its source prescription. Conflicting instructions lead to a source-linked care-team question, and the care-updates disclosures show question status and check-in receipts. The clinician sees which intake details came from the caregiver. A revoked grant blocks reads and pending workflow actions immediately.

## Phase 6 — Local release and demo verification

Use the [release and demo runbook](release-demo.md) for setup, commands, and the verification record.

1. Initialize the dedicated demo Atlas database and run the fixture seed. Verify the demo roles, source documents, and available slots. Confirm provider access and note whether Wispr REST or editable dictation will be used.
2. **Patient to nurse.** Sign in as the patient, enter a Telugu or Telugu–English concern, answer a follow-up, correct the spoken onset, and confirm the revised draft. Open the nurse workspace and show the confirmed note and transcript.
3. **Staff lookup and briefing.** Open the assigned encounter as the clinician, ask for a previous report, resolve any ambiguity, and open the selected document. Review the briefing and follow its dated source links. Review and share the recap for the next step.
4. **Recap and booking.** Return to the patient portal, replay the shared instructions, and request a follow-up with the same clinician. Read the exact slot back, confirm it through reviewed voice input, and show the booking reference and updated staff schedule.
5. Run the full acceptance suite against a clean fixture set. Record any provider paths exercised through doubles or editable dictation, the live language cases verified, and any unresolved defects.

Use Vitest for validation, permissions, workflow state, and booking behavior. Use Playwright for the ten numbered workflows and the three connected demo stories. Include direct-access denials, stale approvals, restart recovery, concurrent confirmations, provider timeouts, microphone denial, and text fallback. Have bilingual reviewers verify mixed-language speech, corrections, negation, uncertainty, dates, and Malayalam playback live with fictional examples before marking those speech paths verified.

**Acceptance.** All ten workflow checks pass, and the three demo stories run from a clean fixture set. The demo record identifies the verified live speech paths and the editable fallback used for any pending Wispr integration.
