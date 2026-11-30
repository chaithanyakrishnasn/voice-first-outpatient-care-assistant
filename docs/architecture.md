# WisprBot architecture and implementation contracts

This guide defines the local implementation described in the [phase-wise plan](implementation-plan.md). The runtime is a Next.js App Router application connected to a dedicated MongoDB Atlas demo database. All patients, encounters, documents, and schedules are fictional.

## Application boundaries

- **Browser.** Provide a patient portal, caregiver workspace, staff workspace, and a tablet-friendly consultation view. Client components manage microphone state, transcript edits, confirmation controls, and playback. Text input, visible replies, and keyboard-operated controls are available throughout.
  The shared sign-in page and all four workspaces use one design system: tokens and component classes in `src/app/globals.css` (light and dark themes) and presentational primitives in `src/app/(clinic)/_components/`. The header shows the role, primary navigation, the interface language dropdown, and sign-out. The language dropdown applies to the interface, independently of the speaking language in voice workflows. Every page names its patient and visit in a context bar, and statuses are shown as text chips.
- **Next.js server.** Use Node.js Route Handlers for browser requests. Resolve sessions and validate inputs at the boundary. Put permissions, record lookup, document approval, appointment changes, reminders, and inbox delivery in shared server-side services that route handlers and graph nodes can both call. [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
- **LangGraph and Gemini.** Gemini produces validated structured intent, extractions, and translations. LangGraph selects workflow nodes, calls typed services, records context, and pauses at clarification or review steps. The services decide whether to read or commit an action. Keep the LangGraph thread ID server-side and persist checkpoints with `MongoDBSaver`. [Gemini structured output](https://aistudio.google.com/docs/structured-output) · [LangGraph interrupts](https://docs.langchain.com/oss/javascript/langgraph/interrupts) · [MongoDBSaver](https://langchain-ai.github.io/langgraphjs/reference/modules/langgraph-checkpoint-mongodb.html)

## Identity and permissions

Use locally seeded accounts with password hashes and an opaque session cookie. Store a hash of the session token with the account ID and expiry, and invalidate the session on sign-out. Set the cookie `HttpOnly` and `SameSite=Lax`, with `Secure` when served over HTTPS. Verify the configured same origin on state-changing browser requests. Resolve the actor from the session and check the requested subject, encounter, and action in the service layer.

| Role | Authorized scope |
| --- | --- |
| Patient | Their own intake, patient-visible records, shared recaps, appointments, reminders, and care-team questions. |
| Caregiver | A selected patient with an active grant. Check intake, booking, and record-lookup scopes individually. Record both the caregiver actor and the patient subject on attributed statements and actions. |
| Nurse | Assigned encounters, their confirmed intake and authorized clinical records, consultation translation, and inbox items for assigned encounters. |
| Clinician | Assigned encounters, their briefing and authorized clinical records, consultation translation, clinical draft approval, recap review and sharing, and assigned schedule or inbox items. |

For a shared consultation, the signed-in staff member remains the authenticated actor. The active microphone control identifies the declared speaker for that turn. Scope conversation history and references to the actor, subject, and encounter where applicable. Switching patients starts a fresh conversation context. Reauthorize references from the model, from saved history, and from links before use.

## Browser API contracts

Use JSON for structured requests and replies, multipart audio for transcription, and `audio/mpeg` for successful playback. Protected responses use `Cache-Control: no-store`. All identifiers in the request are subject to server authorization.

| Route | Contract |
| --- | --- |
| `POST /api/session` and `DELETE /api/session` | Start a demo session with account credentials or end the current session. |
| `POST /api/conversations` | Accept the `practice` surface with optional patient and encounter, the `intake` surface with a patient visit authorized by ownership or an active caregiver intake grant, `follow-up` with booking permission, `personal-records` with records permission, or a staff-only `consultation` or `record-search` surface bound to an assigned encounter, and a locale. Authorize and store the resolved context, then return its conversation ID. |
| `GET /api/conversations/{conversationId}` | Restore the authorized conversation, reviewed turns, and any current pending decision after a reload. History from a retired language returns `readOnly: true` and keeps its original text and locale. |
| `POST /api/speech/transcribe` | Accept the conversation ID, capture locale, and a WAV file. Validate the capture, then return the generated text and a scoped `transcriptionId`. |
| `POST /api/conversations/{conversationId}/turns` | Accept `requestId`, `reviewedText`, and `locale`, plus `transcriptionId` when available. Consultation turns include a declared speaker and may identify an active response to correct. Staff search returns authorized dated choices or a matched document link. When responding to a pending decision, include its displayed `decisionId` and `revision`. Route a clear voice confirmation through the same revision and permission checks as the decision route. |
| `POST /api/conversations/{conversationId}/decisions` | Accept `requestId`, `decisionId`, `revision`, and a `confirm`, `edit`, `cancel`, record `select`, or appointment `choose` decision with the relevant edit payload or candidate source ID. Return the same conversational result as the turn route. |
| `POST /api/speech/playback` | Accept a conversation ID and stored response ID. Resolve its authorized text and locale on the server and return synthesized audio. An optional zero-based sentence index addresses a sentence in a confirmed translation. Recap playback accepts `full`, `follow-up`, or `contact` and rechecks that the stored revision is still shared. |
| `GET /api/workspaces/{view}` | Return the authorized data for the requested patient, caregiver, nurse, or clinician view, including relevant encounter, schedule, and inbox state. Server-rendered views may call the same services directly. |

The authenticated `/patient` workspace uses the selected or most recent visit for check-in and recap links. It shows up to three recent patient-visible records across authorized visits. The full browser still offers visit, type, and status filters. The portal reads existing check-in receipts, upcoming bookings, reminders, and questions through their server services.
| `POST /api/recaps/{encounterId}` | An assigned clinician saves approved source instructions and a patient-language draft, or approves and shares the exact saved revision. Each operation uses an expected revision and request ID. |
| `POST /api/intakes/{intakeId}/review` | An assigned clinician submits a request ID, expected draft revision, and a save or approve action. Saving requires revised text. Approval saves the exact current text and the clinician attribution. |
| `GET /api/documents/{documentId}` | Return the authorized dated document or approved revision referenced in the interface. |

A conversational result contains a `responseId`, visible `replyText`, `locale`, and `sourceRefs`. It may also carry labeled clarification choices, a pending decision with ID, revision and readback text, or a committed action result with its reference. A source reference includes its ID, type, original record date, and display label. Translation replies retain both texts and the identity or declared role of the speaker. A pending decision with unclear voice input stays pending and prompts for a clear choice. Consultation translation starts after confirmation of the exact source revision. Search choice IDs are restricted to the pending candidates and reauthorized on selection, history restore, and source open. Intake edit decisions identify the field being corrected. A successful intake confirmation returns its durable submission ID.

Return `400` for invalid input, `401` when the session is missing or expired, and `404` for missing or out-of-scope resources. Return `409` for stale revisions, concurrent workflow advances, or slot conflicts, with a current authorized view or fresh choices when applicable. Return `503` for an unavailable provider, with a short user-facing error and the applicable retry or text path. Keep sensitive content and provider credentials out of error messages and logs.

## Data and workflow state

| Record group | Data and invariants |
| --- | --- |
| Accounts, sessions, caregiver grants, and staff assignments | Store actor role, preferred locale, session expiry, and patient- or encounter-scoped permissions. Check grant and assignment state at the time of access and again when committing delegated intake or appointment changes. Booking, records, and intake grant scopes are independent. |
| Encounters and source documents | Store patient, clinician, visit date, and record type. Include report availability and patient visibility, versioned approved instructions, and exact source sections for playback. |
| Transcripts, intake drafts, notes, and recaps | Preserve generated transcript text when available and the reviewed original-language text. Store versioned revisions, speaker role, encounter context, and links to the source turns or records. A confirmed intake or published recap refers to the exact revision approved for that action. `intakeSubmissions` stores the confirmed draft and original-language transcript with its separate clinician draft and approved clinical note. The conversation ID is the unique submission key. |
| Conversations and checkpoints | Store the scoped context, turn history, last authorized references, and the active clarification or decision. Keep durable checkpoints in Atlas. Associate request IDs with outcomes and serialize advances per conversation so overlapping submissions cannot consume one decision twice. |
| Slots and appointments | Seed slots with clinician, start, end, and location. Keep slot occupancy and appointment status in sync. Use a unique index for active occupancy per slot. Store an actor-scoped confirmation receipt in `appointmentActions` in the same transaction as slot and appointment changes. A local replica set or Atlas is required. Store timestamps in UTC and resolve and display appointment dates in `Asia/Kolkata`. |
| Reminders, care-team questions, and action history | Store confirmed single-time daily schedules in `medicationReminders` and mark them due in the patient portal using the clinic clock. Recheck that the source schedule is still valid before showing the reminder. Store confirmed questions in `careTeamQuestions` with authorized source IDs and route them to the relevant assigned encounter inbox. Record the actor, patient, action, revision, time, and result reference in the action history. |

### Confirmation and action execution

1. Parse the reviewed turn, validate the model output, and resolve its references using authorized data. Ask the user to choose when references or dates remain ambiguous. For “the same doctor,” use the selected encounter’s clinician. For relative dates, resolve against the clinic timezone and show the explicit date and year in the confirmation.
2. On a write intent, build a preview from the proposed action and pause through a LangGraph interrupt. Bind the preview to the actor, subject, exact user-visible revision, and relevant records. An edit creates a new revision. Cancel clears the pending proposal.
3. On resume, check permissions, the pending revision, and the current records. Execute writes after the interrupt in a dedicated commit step. Use an idempotency key scoped to the actor and action, and store the durable result with the write. An identical retry returns the committed reference after reauthorization. [LangGraph interrupts](https://docs.langchain.com/oss/javascript/langgraph/interrupts)
4. For booking, rescheduling, and cancellation, update occupancy and appointment state in a single MongoDB transaction. Recheck the desired slot inside the transaction. A reschedule acquires the new slot and releases the old one in the same commit. If the target slot has been taken, retain the original booking and offer current availability. [MongoDB Node.js driver transactions](https://www.mongodb.com/docs/drivers/node/current/crud/transactions/)
5. Return the saved reference and refresh the affected view. If checkpointing fails after a commit, resolve the retry from the durable action result. If a draft revision changes before approval or sharing, ask the reviewer to examine the current revision.

### Speech and clinical record handling

- Convert microphone capture to 16 kHz mono PCM WAV and send it through the server-side Wispr REST adapter. Keep capture and playback audio transient. Label Wispr text as generated and retain reviewed corrections. If live transcription is unavailable, use typed input or Wispr desktop dictation in the editable field. [Wispr REST quickstart](https://api-docs.wisprflow.ai/rest_api_quickstart)
- Treat uncertainty, negation, and dates as part of the speaker’s meaning. Attach statements to the reviewed turns that support them. Briefings and staff views show the origins of current patient statements, caregiver observations, and existing records. Clinical notes and shared recap translations require clinician review of the exact revision.
- Read prescription instructions from the selected source and include its date. Show approved summary sections or documented excerpts for record questions. Offer an in-app care-team question for interpretation or conflicting instructions. Send the question and source references after confirmation.

## Local setup and verification

| Configuration | Local use |
| --- | --- |
| `APP_ORIGIN` | Local app origin for same-origin checks. Default `http://localhost:3000`. |
| `MONGODB_URI`, `MONGODB_DB` | Dedicated Atlas connection and demo database name. Use a dedicated test database for automated runs that write records. Use the demo connection in Compass to inspect fixture and action state. [Connect Compass](https://www.mongodb.com/docs/compass/connect/) |
| `DEMO_ACCOUNT_PASSWORD` | Seed-only local credential input. Seed fictional accounts with individual salts and store password hashes. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Server-side Gemini access. Default model `gemini-3.6-flash`. [Gemini model documentation](https://aistudio.google.com/docs/models/gemini-3.6-flash) |
| `GOOGLE_CLOUD_PROJECT` and Application Default Credentials | Enable Cloud Text-to-Speech for the demo project. For local credentials, run `gcloud auth application-default login`. Use the Chirp 3 HD Aoede voice for each of `hi-IN`, `kn-IN`, and `en-IN`. [Local ADC setup](https://docs.cloud.google.com/docs/authentication/set-up-adc-local-dev-environment) · [Voice list](https://docs.cloud.google.com/text-to-speech/docs/list-voices-and-types) |
| `WISPR_API_KEY` | Optional server-side credential for in-app transcription. Direct access requires organization approval. Expose the editable path when credentials or the provider are unavailable. [Wispr API quickstart](https://api-docs.wisprflow.ai/quickstart) |

Hindi, Kannada, and Indian English are the supported locales for new workflow requests. The demo locale migration updates only account and patient language preferences. Stored document, intake, recap, and conversation language metadata describe the original text and remain available to authorized readers.

Use deterministic provider doubles for automated tests. Before the demo, smoke-test real providers with fictional speech and data, including Hindi–English code-switching, Kannada, negation, onset corrections, and appointment dates. Track which languages and input paths were verified. Collect request IDs, workflow stages, provider timing, error categories, and write outcomes in operational logs. Keep transcript, record, and audio content out of those logs.

## Care-team question acknowledgement

`POST /api/questions/{encounterId}` accepts a JSON body with the existing question ID in `questionId` and returns `acknowledgedAt`. Only assigned staff can acknowledge a question for that encounter. The first acknowledgement is stored atomically with the staff actor and timestamp. Repeated requests return the stored timestamp. Existing questions with no acknowledgement display as sent. Patients can view their own question history and authorized sources in the portal.
