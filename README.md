# WisprBot

WisprBot is a multilingual, voice-first clinic assistant project. Phase 0 provides local demo sign-in, patient and caregiver portals, and staff workspaces backed by fictional MongoDB records. Phase 1 adds a voice practice workspace with editable transcripts, replay, and resumable reviews. Phase 2 adds patient check-in, nurse handoff, and clinician briefing. Phase 3 adds two-way translation and patient record voice search for staff. Phase 4 adds approved visit recaps and appointment changes. Phase 5 adds personal records, prescription reminders, the care-team inbox, and caregiver check-in.

## Local setup

1. Install Node.js 22 or later and npm. Run `npm ci`.
2. Create a dedicated MongoDB Atlas demo database and a database user with read and write access to it. Allow your development machine to connect in Atlas and copy the connection string. Use a database named `wisprbot_demo` or a name with that prefix.
3. Copy `.env.example` to `.env.local`. Set `MONGODB_URI`, `MONGODB_DB`, and a unique demo-only `DEMO_ACCOUNT_PASSWORD` of 12–256 characters. Keep this file local. Set `APP_ORIGIN` to the browser origin if running on a different host or port.
4. Run `npm run seed`, then `npm run dev`. Open [the local sign-in page](http://localhost:3000). Use the demo password from your local environment. Select **Show** in the password field to check what you entered.

| Workspace | Seeded account |
| --- | --- |
| Patient | `asha@wisprbot.example`, `ravi@wisprbot.example` |
| Caregiver | `meera@wisprbot.example` |
| Nurse | `anita@wisprbot.example` |
| Clinician | `dev@wisprbot.example`, `leela@wisprbot.example` |

The caregiver grant and nurse assignment cover Asha. Dr. Dev sees Asha's encounters and his schedule, and Dr. Leela sees Ravi's encounter. The fixture seed keeps record IDs stable on repeated runs and preserves existing slot occupancy. To start a fresh demo, seed a new database with the demo prefix.

In MongoDB Compass, create a connection using the Atlas connection string and select the configured database. Inspect `patients`, `encounters`, `documents`, `staffAssignments`, `caregiverGrants`, and `slots` to see how the fixtures fit together. [Compass connection guide](https://www.mongodb.com/docs/compass/connect/)

Use the globe icon in the top-right corner of the sign-in page to choose the interface language. The adjacent **Theme** icon also appears in the portal header and offers Light, Dark, and System. Light is the default. The browser remembers your choices.

For an existing demo database, run `npm run demo:migrate-locales` to update account and patient language preferences in place. Older transcripts and shared recaps keep their original wording and language. Older conversations in a retired language open as read-only and link to a fresh conversation for the same workflow.

## Voice practice

After signing in, choose **Open voice practice**. Enter a fictional example by typing, or use desktop dictation in the transcript field. In-app recording is enabled when `WISPR_API_KEY` is configured. Click **Start recording**, then **Stop recording**, and check the generated transcript before sending it. Each recording is limited to 30 seconds.

Send the reviewed text, then confirm, edit, or cancel its practice readback. A conversation ID in the URL restores its reviewed turns and pending decision after a reload. In practice mode, **Confirm** records the review in the conversation history. For a clinic handoff, open the check-in link for a visit.

| Setting | Enables |
| --- | --- |
| `WISPR_API_KEY` | In-app Wispr Flow transcription. Direct API access requires organization approval. [Wispr setup](https://api-docs.wisprflow.ai/quickstart) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini interpretation, extraction, and optional translation. With no key, practice reads back the reviewed text as entered. |
| `GOOGLE_CLOUD_PROJECT` and local Application Default Credentials | Spoken playback for Hindi, Kannada, and Indian English. Enable Cloud Text-to-Speech and run `gcloud auth application-default login`. [Google Cloud credential setup](https://docs.cloud.google.com/docs/authentication/set-up-adc-local-dev-environment) |

Rerun `npm run seed` to initialize indexes when upgrading a Phase 0 demo database. In Compass, `conversations`, `checkpoints`, and `checkpoint_writes` hold practice state. Temporary generated transcripts expire after 24 hours. Submitted revisions keep the generated and reviewed text in the practice history.

## Patient check-in and staff handoff

1. Sign in as Asha and choose **Check in** on the **Follow-up consultation** card. Describe the reason for the visit. Answer the onset question if prompted. You can say that you do not remember.
2. Read the intake or play it aloud. Choose **Edit** to target a detail, or send a correction such as “It started the night before last.” Choose **Confirm and send** for the reviewed version.
3. Sign in as Anita and open **Nurse handoff** for that encounter. The note shows the current structured details alongside the original-language transcript and its generated wording when available.
4. Sign in as Dr. Dev and open **Clinician briefing**. Follow the dated source links, review the clinical draft, save edits as a revision, and approve the exact saved revision.

Intake keeps the patient’s words in the original language. The guided draft handles common timing and previous-visit phrases and lets the patient select the field when a spoken correction is ambiguous. Approved clinical notes are stored with their confirmed intake in `intakeSubmissions`. Rerun `npm run seed` to create the handoff index in an existing demo database.

## Consultation translation and record search

Open an assigned encounter as Anita or Dr. Dev. Both tools show the selected patient and visit.

- In **Consultation translation**, use the patient or clinician push-to-talk button. For typed input, choose who is speaking. Review the source transcript and choose **Confirm and translate**. Playback supports the full translation or an individual sentence. **Correct this turn** creates a new revision after source review. Earlier versions remain in **Turn history**. Use **Staff take over** during review when wording stays unclear.
- In **Search patient records by voice**, try “Open the report from the last visit.” Choose a matching document by title or say its option number when several match, then open its link. Say “Show the last one again” to return to the previous result in that conversation. Starting search for another patient creates a fresh context.

Translation uses the patient and staff account language preferences. In the seeded Asha encounter, Anita speaks Kannada and Dr. Dev speaks Indian English while Asha speaks Hindi. Record search recognizes common document and visit terms, explicit dates, titles, and numbered options.

## Visit recaps and appointments

1. In Dr. Dev’s clinician briefing, open **Prepare visit recap**. Enter the concise approved instructions and the clinic contact. Add a follow-up date when one was recorded. Save the draft, review the patient-language text, and approve that revision to share it. If automatic translation is unavailable, enter the reviewed patient-language text manually.
2. In Asha’s patient portal, choose **View recap and appointments** on the visit card. Try “Read my visit instructions and book a follow-up with the same doctor next Friday afternoon.” Use the playback controls for the full recap, date, contact, or appointment options. After booking, find the confirmed time in **Care updates**.
3. Pick an option, review the exact IST date and time, clinician, and location, then confirm. The reference appears in the conversation and the appointment appears in both workspaces. Reschedule or cancel an upcoming appointment from the same screen.

A saved edit withdraws the prior recap until the current revision is approved and shared. Appointment writes require an Atlas deployment or a local MongoDB replica set. The booking tests use two patients to exercise a competing slot and check that a failed reschedule retains the original appointment. For fresh future demo slots, seed a new dedicated demo database.

## Personal records, reminders, and caregiver access

- In Asha’s portal, **Recent records** shows up to three records with their dates and any pending status. Choose **Browse all records** to filter the full list by visit, type, or status. Use **This visit’s report** to see a pending report. Ask for the follow-up section of the last visit note to see a dated excerpt. Use **Replay latest reply** for playback.
- Choose **Latest prescription** and select **Demo medicine B**. Review and confirm the documented daily schedule. **Medication reminders** in the patient portal shows the next occurrence or marks it due according to clinic time.
- Ask for **Demo medicine A** to see the two conflicting fictional prescriptions. Review or edit the question and send it to the assigned visit’s **Care-team inbox**. A report interpretation request can also be sent with the relevant record attached.
- Sign in as Meera and select Asha. The caregiver workspace lists check-in, appointment, and record actions permitted by the active grant. Staff see caregiver submissions as observations attributed to the caregiver.

The reminder uses a single explicit recorded daily time in IST. Conflicting, conditional, and unclear schedules go to the care team. Rerun `npm run seed` to populate the fictional prescription metadata and Phase 5 indexes.

## Verification

The [release and demo runbook](docs/release-demo.md) has the preflight, three-story script, and production acceptance commands.

Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`. For browser tests, install Chromium with `npx playwright install chromium`. Export the connection settings and demo password for a dedicated test database on Atlas or a MongoDB replica set, then run `npm run seed` and `npm run test:e2e`. Playwright starts its own server on port 3100. Set `WISPRBOT_E2E_PRODUCTION=1` after building to test the production app and verify restart recovery. It uses a fake microphone and deterministic Wispr and Gemini responses. Vitest also exercises mocked Gemini and Google playback responses. Confirm speech quality manually with fictional Hindi–English, Kannada, and Indian English examples when live credentials are available.

See the [implementation roadmap](docs/implementation-plan.md) and [architecture guide](docs/architecture.md) for project scope and contracts.

## Role workspaces and follow-through

Every workspace shares a header with the signed-in role, a primary navigation (the workspace home and **Voice practice**), the interface language, and sign-out. The patient portal leads with the selected visit and its next step, then shows **Care updates** (next appointment, medication reminders, questions, and check-in receipts) beside **Recent records**. Older visits stay under **Other visits**. The caregiver workspace lists supported patients on the left and shows the active grant scopes for the selected patient. Nurse and clinician workspaces show the assigned-encounter queue on the left with intake status, and the selected encounter's tools, records, and (for clinicians) the day-grouped schedule on the right. Voice screens read top to bottom: the conversation, the current review step, then the editable transcript. Follow-up and record surfaces keep their shortcuts, appointments, and record browser in a side panel. Light and dark themes follow the system setting. The interface language selector supports Hindi, Kannada, and Indian English and is separate from the workflow speech language. Check-in receipts are visible to the sender. Patients can track their own care-team questions in the portal, and assigned staff can acknowledge receipt from the encounter inbox.
