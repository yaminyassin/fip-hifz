# Operations

- [Run an event](#run-an-event)
- [Fix a problem during scoring](#fix-a-problem-during-scoring)
- [Export results](#export-results)
- [Scripts and database targets](#scripts-and-database-targets)
- [Import participants](#import-participants)
- [Prepare the Mozambique event](#prepare-the-mozambique-event)
- [Migrations](#migrations)
- [Emulators](#emulators)
- [Deployment](#deployment)

## Run an event

### Before entering real data

**Each event has an organiser code and a juror code.** Whoever has one can read
the participants' details, photos and marks. Give the organiser code only to
the people who run the event, and replace both codes after it.

Keep real rosters, photos, access codes, exports, credentials and script
reports private. This repository is public and participants include children.

Use HTTPS on the event devices. A laptop serving plain HTTP over the venue
network may prevent the app from loading rules or saving marks.

### Set up

1. **Create the event.** Open **Admin → Event Management → New Event**.
   This works from any event you are an organiser of. A new Firebase project
   has none: create one with `npm run provision-event` and give it
   [codes](#access-codes).

   Enter the name, check the generated ID and fill in the scoring rules.
   Create the event and **write down the two codes it shows**. You need the
   organiser code to open it. Later the codes are under
   **Admin → Event Management → Show codes**, where you can also replace them.
   Do not show them while the screen is being projected.

2. **Add the participants and jurors.** Use **Participants Management** and
   **Jury Management** in Admin. For a spreadsheet, use the
   [import script](#import-participants). The Import from Excel button
   only shows a notice.

   Check each category before assigning pages. The app blocks category
   changes once questions have been assigned or evaluation has started.

3. **Publish and check the rules.** In **Admin → Evaluation Rules**, check
   the categories, question counts, page ranges, scoring limits and bonuses.
   Keep the final minimum at zero or higher. Check multi-condition overrides
   carefully. The editor shows only their first condition.

   Publish any edits. Wait for confirmation, reload and verify the saved
   values. A valid draft alone does not mean those values were published.

   **Freeze configuration locks the saved rules permanently in the app.**
   It does not publish outstanding edits. Freeze only after checking the
   published rules. Record that you have done so because the editor does not
   display a persistent lock indicator.

   Once marks exist, changing the configuration version alone excludes them
   without a warning. Changing the missing-question policy also excludes
   previous marks, even though both options require every question.

4. **Prepare the screens.** Select the event and enter a code in each tab.
   Jurors and audience screens need the juror code, organisers their own.
   After login, use the menu or reopen the required address with the event ID,
   for example `/jury?event=demo-2026`.

   | Screen | What to check |
   | --- | --- |
   | `/admin` | The correct event, participants and jury |
   | `/randomizer` | The organiser's draw controls |
   | `/jury` | Each juror selects and confirms their own name |
   | `/big-screen` | The current page, photo, age, school and participant details |
   | `/quran-page` | The current page, name, category and country |
   | `/randomizer-audience` | The participant and assigned pages without controls |

   Open `/randomizer-audience` directly. It has no menu tile.
   Check what will be projected before showing the audience.

### For each participant

Use one organiser to control activation and drawing.

1. In **Admin → Control Panel**, choose **Set as Active** for the participant.
   Check the name on the jury and audience screens.
2. **Keep any pages already assigned.** If the participant needs pages,
   open `/randomizer` and press **Start**. Wait until the draw finishes.
   Check that every question has its page on the jury screens.

   **Drawing again excludes earlier marks and adjustments.** They stay stored
   but no longer count, and a new mark for the same question replaces the old
   one. The app shows the current pages and asks first.

3. Use the arrows in the floating Admin panel to move between questions.
   Check the question number and page. The juror's Quran viewer follows
   the organiser's active page.
4. Ask each assigned juror to check all marks and press **Finish**.
   Resolve missing questions and save errors before continuing.
5. Check **Jury Status** in the Control Panel. Wait for every assigned juror
   to finish. Do not toggle a juror to Completed to bypass a missing score.

   A juror stays active after logging out or closing the page. Deactivate
   anyone who is not on the panel, so that nobody waits for them.

6. Press **Mark as Complete**. If it names jurors who have not finished, cancel
   and wait for them. Open `/participants` and check the score,
   counted jurors and any warnings before moving on or announcing a result.

A final score can appear with only one complete juror evaluation. The ranking
uses saved marks even if a juror is now inactive or has been removed from the
jury list. Compare the counted jurors with the intended panel yourself.

To correct a completed participant, choose **Reopen** in the Control Panel.
They become the active participant again with the same pages and marks. Every
juror's finished status is cleared, so ask them to press **Finish** again.

**Reset Statuses affects every participant.** It clears completion flags and
hides final scores until participants are completed again. Assigned pages
and saved marks remain.

Deleting a participant also removes their photo and the evaluation records
found for them. Stop scoring before deleting anyone.

## Fix a problem during scoring

| What you see | What to do |
| --- | --- |
| No connection | Pause. Keep jury tabs open. Wait for reconnection and confirm that saves succeed. |
| Live updates disconnected | The screen may be stale. Protect any unsaved marks, then reload the affected screen and check the active participant. |
| A page asks for the code again | The code was replaced. Get the current one from an organiser with **Show codes**. |
| Nobody can log in | If the message says the code could not be checked, check the connection. If the codes are lost, use the [script](#access-codes). |
| Stored marks could not load | Press **Retry**. Leave the scoring controls locked until the marks load. |
| A save failed | Keep the tab open. Check the connection and the assigned pages. Press **Finish** to retry outstanding saves. Dismissing the error does not save them. |
| A question has no saved score | Select it, check the marks and press **Finish** again. Repeat for each missing question. Visiting a question alone does not save a mistake-free score. |
| The draw did not go through | Check the active participant and their pages first. If the connection dropped at the last moment, the draw may have been saved. Then draw again if pages are missing. |
| Participant not updated | The change was not made and will not be sent later. If the message says another organiser or screen made a change, check who is active and which pages they have. Otherwise check the connection and repeat it. |
| A dash, a short jury count or a configuration error in Participants | Check the participant's completion, saved questions, intended jurors, pages and published rules. Hold the result until the discrepancy is explained. |
| Rules will not load | Check the event ID, HTTPS and connection. Read the error in Evaluation Rules. An existing event with no usable configuration needs technical repair. Do not overwrite it with a demo script. |

## Export results

1. Open `/participants`. Clear search, category and schedule filters for a
   complete participant list.
2. Check the included jurors and resolve errors. A missing-juror warning
   depends on who is currently active and can disappear when nobody is active.
3. Choose **Export to Excel**. Leave jury filtering off for the normal ranking.
   Selecting jurors recalculates the average using only those jurors.
   Participants missing any selected juror receive no score in that export.
4. Check the downloaded workbook. It orders participants by score across
   schedules. The Summary sheet gives even unscored rows a rank number.
   Treat a dash as no result.

With multiple adjustment types, the detailed sheet has one column for their
combined total.

**The workbook contains personal data.** Store and share it only with the
people authorised to receive it.

## Scripts and database targets

Run commands from the repository root. Pass npm script arguments after `--`.

**Admin SDK writers bypass Firestore rules.** Without
`FIRESTORE_EMULATOR_HOST`, they target a real Firestore endpoint and can use
credentials already available on the machine.

- For the local event emulator, prefix the command with
  `FIRESTORE_EMULATOR_HOST=127.0.0.1:8082`.
- Pass `--project` explicitly to Admin writers. The demo provisioner and
  migrations otherwise use the exported `VITE_FIREBASE_PROJECT_ID` or
  `demo-fip-hifz`. The importer also checks `GCLOUD_PROJECT` and
  `GOOGLE_CLOUD_PROJECT` first.
- `GOOGLE_APPLICATION_CREDENTIALS` is one way to provide live credentials.
  Its absence does not prevent a live connection.
- Read dry-run reports before adding `--apply`. Dry runs can still read live
  records and print personal data. Keep their output private.

| Command | Target and action | When it writes |
| --- | --- | --- |
| `npm run seed:emulator` | Clears the selected demo emulator database and loads the fixtures | Immediately |
| `npm run provision-event` | Admin SDK. Overwrites demo event data | Immediately, no dry run |
| `npm run insert-participants` | Admin SDK. Creates participants and optional photos | `--apply` |
| `npm run provision-mozambique` | Admin SDK. Emulator by default, live with `--target production` | `--apply` |
| `npm run restamp-configs` | Admin SDK. Updates configuration hashes and matching evaluations | `--apply` |
| `npx vpx scripts/migrate-participant-photos.mts` | Admin SDK. Moves inline photos into separate documents | `--apply` |
| `npm run verify:emulator` | Admin SDK. Emulator diagnostics for `--event` | Never |
| `npm run access-codes` | Admin SDK. Gives events their organiser and juror codes | `--apply` |
| `npm run dump-live-event` | Admin SDK. Prints the event given by `--project` and `--event` | Never |

### Commands that need particular care

- **`seed:emulator` deletes the entire selected default database.** It
  requires an emulator host and a project ID starting with `demo-`. It loads
  `demo-2026` and the intentionally incomplete `unconfigured-event`.
- **`provision-event` is for disposable demos.** The default event ID is
  `demo-2026`. It replaces the event document, published rules, matching demo
  participants and `demo-jury-one`. It can remove a configuration lock while
  retaining old marks, draw history and unrelated records. It creates no
  codes; run `access-codes` after it.
- **`dump-live-event` prints personal data:** names, schedules, assignments and
  jury details. Keep its output private.
- **`verify:emulator` is a diagnostic tool.** It requires `--event`. It can
  flag valid separate photo records and disagree with the app's ranking.
  Confirm results in `/participants`.

### Access codes

`npm run access-codes` gives codes to events that have none. Events created in
the app already have them. **Its output contains the codes. Keep it private.**

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8082 \
npm run access-codes -- --project demo-fip-hifz
```

It covers every event unless you pass `--event`, and changes nothing without
`--apply`. `--replace` also replaces codes that exist, for when they are lost;
everybody then has to log in again.

## Import participants

The event must already have usable published rules. Keep the file and photos
outside the public repository. Use invented data for emulator trials.

The importer reads UTF-8 CSV or the first worksheet of a spreadsheet. Each
CSV row needs the same field count as the header. Include all eight headers,
even where values may be empty.

| Header | Value |
| --- | --- |
| `FIRST NAME` | First name |
| `LAST NAME` | Last name |
| `🔒_FIRST_AND_LAST_NAME` | Used when both name fields are empty |
| `AGE ON EVENT` | Positive whole number |
| `🔒_FLAG_IMAGE` | Recognised English country name or a filename such as `south_africa.png` |
| `CATEGORY` | Exact published category ID |
| `SLOT SCHEDULE` | Schedule text |
| `🔒_PARTICIPANT_PHOTO` | Empty, or a relative path inside the spreadsheet's directory tree |

Country names are listed in `src/lib/countryUtils.ts`.

With the local emulator running, check a sample file without writing:

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8082 \
npm run insert-participants -- \
  --project demo-fip-hifz \
  --event demo-2026 \
  --file "$HOME/private/list.csv"
```

Check the target, project, event, file, planned count and blocking issues.
After a `dry-run-valid` result, repeat the same command with `--apply`
to write to that target.

The import is one atomic batch.

- Any invalid row, duplicate generated ID or existing participant ID blocks it.
  Different spellings can produce the same ID.
- The limit is 500 writes and an estimated 9 MiB. Each participant uses one
  write and each photo uses another.
- A raw photo can be at most 786,363 bytes. The encoded photo and estimated
  participant size must also fit the importer's limits.

**If the outcome is `indeterminate`, inspect the event before retrying.**
The whole batch may already have been committed.

## Prepare the Mozambique event

The event ID is `ahlul-quran-international-competition---mozambique`.
Its categories, page ranges and scoring rules are defined in
`src/evaluation/ahlulQuranMozambiqueSeed.ts`.

1. Copy `scripts/data/ahlul-quran-mozambique-participants.example.ts` to
   `scripts/data/ahlul-quran-mozambique-participants.ts`. Keep the latter
   ignored by Git. Fill in `ROSTER` and `DEFERRED`. Only `ROSTER` is written.
2. Start the local emulator and inspect the plan.

   ```sh
   FIRESTORE_EMULATOR_HOST=127.0.0.1:8082 npm run provision-mozambique
   ```

3. After checking the plan, apply it to the emulator and inspect the event.

   ```sh
   FIRESTORE_EMULATOR_HOST=127.0.0.1:8082 \
   npm run provision-mozambique -- --apply
   ```

4. For an authorised production deployment, verify the Firebase project in
   `.env` and run the live dry run first.

   ```sh
   npm run provision-mozambique -- --target production
   ```

   Review the existing participants, evaluation counts and proposed roster.
   Add `--apply` only when the changes are intended.

This script uses the Admin SDK, so Firestore rules do not apply. It needs
Google credentials for production and refuses to run in production mode while
an emulator host is set. Give a new event its [codes](#access-codes) afterwards.

**Applying replaces the published configuration and sets the event active.**
If the event already has participants, the script refuses to write unless you
pass `--replace-participants`.

| Flag | Effect |
| --- | --- |
| `--replace-participants` | Deletes the existing participant records and writes the roster afresh. Separate photos and draw history remain. With existing participants, scores or adjustments block replacement. |
| `--seed-jury` | Replaces `jury-1`, `jury-2` and `jury-3`, activates them and resets their progress |
| `--dry-run` | Prevents writes even if `--apply` is present |

## Migrations

**Both migrations target all events unless you supply `--event`.**
Specify the project and event, inspect the dry run and keep a private backup.
Pause writes to the affected records while migrating.

### Configuration hashes

Use `npm run restamp-configs` only when the hashing calculation changes and
the meaning of the scoring rules stays the same. Run it after deploying the
new calculation, within the same release.

The script updates the descriptor and published rules together, then updates
scores and adjustments carrying the previous fingerprint in separate batches.
It leaves evaluations with other fingerprints alone.

**If interrupted, check both evaluation collections before retrying.**
The script can report a current configuration while some evaluations still
carry the old fingerprint. Its final verification checks configuration loading.
Compare the evaluation counts and ranking with your pre-migration records.

### Participant photos

`npx vpx scripts/migrate-participant-photos.mts` is optional after deploying
compatible rules and app code. The app can read both photo formats.

The migration copies nonempty inline photos to `participantPhotos`, removes
the old field and updates `hasPhoto`. It clears empty inline fields and skips
participants without an inline photo. Each participant's related writes are
committed together.

## Emulators

| Use | Firestore port | Other ports | Configuration |
| --- | --- | --- | --- |
| `npm run journey:up` | 8082 | Auth 9098, UI 4002, app 5273 | `firebase.chrome.json` |
| Browser tests | 8080 | Auth 9099, app from 4173 upwards | `firebase.test.json` |
| Rules tests | 8085 | — | `firebase.rules.json` |

The interactive emulator saves data in `.emulator-data/chrome` on clean
shutdown. Press Ctrl+C once and wait. Starting it does not configure other
terminals automatically.

See the [README](../README.md#run-the-demo-locally) for setup.

## Deployment

**Pushing to `main` triggers a production deployment.** Work on a branch.

| Trigger | Workflow | Result |
| --- | --- | --- |
| Pull request or push to `feature/**` | `ci.yml` | Full validation |
| Pull request from this repository | `firebase-hosting-pull-request.yml` | Independent build and preview |
| Push to `main` | `firebase-hosting-merge.yml` | Validation, build and production deployment |

**Treat previews as live.** They use the same Firebase settings as production
and can be available before full CI finishes. They also use the rules that are
in production, so a change to app and rules together does not work in a preview.

Production deploys Firestore rules and indexes to `fip-hifz` before publishing
the app to the live Hosting channel. Keep new rules compatible with the
previous app, including tabs left open at the event.

### Release the separate codes

This release is an exception: **the previous app stops working** as soon as the
rules are deployed. Do it between competitions.

1. In the Firebase console, enable **Authentication → Sign-in method →
   Anonymous**. Without it nobody can log in.
2. Run `npm run access-codes -- --project <project>`, check the list of events,
   then repeat with `--apply` and store the codes. The rules that are still
   online give nobody access to them.
3. Deploy. Close every tab with the old app and log in with the new codes.
4. Run the script again with `--remove-old --apply`. It deletes the old codes,
   which the new rules already hide.

Firebase allows 100 new accounts per hour from one IP address. Assume that
every tab that logs in counts as one. The console can raise the limit for the
day of the event.

If a release fails, check whether the rules and indexes were already deployed.
Restoring Hosting alone leaves those changes and database writes in place.
Restore compatible app, rules and index files through the checked deployment
workflow. Handle any data recovery separately.
