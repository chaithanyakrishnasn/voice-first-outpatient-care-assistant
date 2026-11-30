# WisprBot local release and demo

Run the demo with fictional records. Use a fresh dedicated Atlas database or a local MongoDB replica set. Keep the rehearsal and the full acceptance suite in separate demo databases so each starts with its own appointments and recap drafts.

## Prepare the demo

1. Follow the [local setup](../README.md#local-setup). Set `MONGODB_DB` to a fresh name with the `wisprbot_demo` prefix and keep the demo password in your local environment.
2. Run `npm run seed` and `npm run demo:check`. The check verifies the seeded logins, grant, staff assignments, dated records, and two open slots for Dr. Dev alongside the occupied slot. It reports which provider settings are present.
3. Run `npm run dev` and use separate browser sessions for Asha, Anita, and Dr. Dev. Use the Wispr microphone when verified or type into **Editable transcript**. Desktop dictation can also enter text into that field. Use visible readbacks when cloud playback is unavailable.
4. To reset for another demonstration, select a new dedicated database and repeat the seed and preflight. The seed preserves existing slot occupancy.

## Rehearse the three stories

1. **Patient to nurse.** Sign in as Asha and choose **Check in** on the **Follow-up consultation** card. Enter “मुझे cough है। मुझे पता नहीं कि बुखार था या नहीं।” Answer the onset prompt with “I don’t remember.” Correct the readback with “It started the night before last,” then choose **Confirm and send**. In Anita’s **Nurse handoff** for the same visit, show the corrected onset, the uncertainty about fever, and the original-language transcript.
2. **Staff lookup and briefing.** Sign in as Dr. Dev and open **Search patient records by voice** in the same encounter. Ask “Open the report from the last visit,” choose **Laboratory report B** from the two matches, and open it. In **Clinician briefing**, show the dated links to the prior visit and source documents. Open **Prepare visit recap**, enter fictional clinician-approved instructions, review the Hindi recap, and share that revision. Enter the reviewed Hindi text manually if Gemini is unavailable.
3. **Recap and booking.** Return to Asha’s patient portal, where the visit card shows **Check-in sent**, and choose **View recap and appointments**. Ask “Read my visit instructions and book a follow-up with the same doctor next Friday afternoon.” Review the shared instructions and source visit. Choose a slot and review the exact date, IST time, clinician, and location. Confirm with a reviewed “yes” or the confirmation button. Show the booking reference in Asha’s conversation, the next appointment in **Care updates**, and the booked slot in Dr. Dev’s schedule.

## Run release checks

Export the database connection, database name, and demo password for Playwright. Run the browser suite against the production build:

```sh
npm ci
npx playwright install chromium
npm run lint
npm run typecheck
npm test
npm run build
npm run seed
npm run demo:check
WISPRBOT_E2E_PRODUCTION=1 npm run test:e2e
```

For a clean rehearsal of just the connected demo, switch to a fresh demo database, seed it, and run `WISPRBOT_E2E_PRODUCTION=1 npm run test:e2e -- --grep @demo`. Add `WISPRBOT_DEMO_TEXT=1` to that command to rehearse the same story with provider keys cleared and text entry. The production suite includes a server process restart, simultaneous booking confirmations, denied microphone access, and a simulated provider timeout. The provider fixtures are loaded only by the browser test server.

| Workflow | Acceptance coverage |
| --- | --- |
| 1–3 | Voice intake, corrected readback, nurse handoff, and clinician briefing. [Intake spec](../tests/e2e/intake.spec.ts) · [Connected rehearsal](../tests/e2e/release.spec.ts) |
| 4–5 | Two-way translation, sentence replay request, correction history, ambiguous record lookup, and cross-patient isolation. [Consultation spec](../tests/e2e/consultation.spec.ts) |
| 6 and 8 | Exact-revision recap approval, section playback request, booking, duplicate confirmation, rescheduling, collision handling, and cancellation. [Follow-up spec](../tests/e2e/follow-up.spec.ts) |
| 7, 9, and 10 | Prescription clarification, due reminders, available and pending records, attributed caregiver intake, and revoked grants. [Personal records spec](../tests/e2e/personal-records.spec.ts) |

## Live provider smoke checks

Use fictional examples and record the reviewer, date, result, and input path.

- **Wispr REST.** Record mixed Hindi–English speech, a correction, a negation, and uncertainty. Compare the generated transcript with the reviewed text. Use the editable field for any unverified transcription path.
- **Gemini.** Confirm both directions of a Hindi consultation with English or Kannada. Compare the translated wording to the original, especially names, dates, negation, and uncertainty.
- **Google Cloud Text-to-Speech.** Listen to a Hindi recap, Kannada sentence replay, and Indian English appointment readback. Verify the language and dates with a bilingual reviewer.
- **Atlas.** Run preflight and the three stories against the dedicated Atlas database. Verify the confirmed intake, shared recap, and appointment in the staff views.

## Verification record

**30 November 2026 · Hindi and Kannada rollout.** Lint, type checking, the production build, 12 unit tests, and all 19 production Playwright tests passed. The connected demo also passed with typed input and visible readbacks on fresh fixtures. The running demo’s language preferences were migrated in place. Live Hindi and Kannada transcription, translation, and playback remain pending provider credentials.

**26 November 2026 · local production build.** A clean dependency install, lint, type checking, build, and 11 Vitest tests passed. The production Playwright suite passed all 15 tests on a disposable MongoDB replica set. The connected rehearsal passed on fresh fixtures with speech doubles and again with typed input and visible readbacks.

| Path | Observed result | Live verification |
| --- | --- | --- |
| MongoDB | Local replica set supported fixture setup, persisted restart recovery, and atomic booking and rescheduling. | Atlas credentials were unavailable in this run. |
| Wispr Flow | Fake microphone capture and deterministic API responses exercised Telugu–English transcript review and an English booking confirmation. Denial and simulated timeout exercised the editable fallback. | Direct REST and desktop dictation need a live device check. The three-story demo passed with typed input. |
| Gemini | Deterministic provider responses exercised consultation translation and recap drafting. The text-only rehearsal used a manually entered Telugu recap. | Live translation and bilingual review remain pending. |
| Google Cloud Text-to-Speech | Unit doubles verified voice selection and audio data handling. Browser checks exercised full recap, section, and sentence playback requests and the visible readback when audio was unavailable. | Live Telugu, Malayalam, and Indian English playback remain pending. |

## Usability acceptance

Use a fresh fictional dataset for each session. Give two patients, two caregivers, two nurses, and two clinicians one role-appropriate task without naming the controls. Ask patients to correct and send a check-in or find their approved recap and request a follow-up. Ask caregivers to confirm who they are acting for and send an attributed observation. Ask nurses to find the confirmed intake and acknowledge a question. Ask clinicians to verify a source and approve the exact recap revision.

Record role, time to first correct action, completion without help, and any attempted or confirmed wrong-person or wrong-visit action. Keep audio, transcript text, and record excerpts out of the results. Compare with the same tasks on the previous revision. The rollout target is seven of eight unassisted completions, zero wrong-person or wrong-visit confirmations, and a lower median time to first correct action. Conduct independent bilingual and assistive-technology reviews before treating those paths as validated.
