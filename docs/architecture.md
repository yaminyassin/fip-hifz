# Architecture

Firebase Hosting serves a React single-page app. The browser reads and writes
Firestore directly. The browser also calculates the ranking from saved marks.

```text
Admin and draw screens ──→ participants, assigned pages and jury progress
Jury screens ────────────→ question marks and participant adjustments
                                    │
                              Firestore
                                    │
               ┌────────────────────┴────────────────────┐
               ↓                                         ↓
     Live event and audience screens          Ranking and Excel export
```

Each event has its own scoring rules. In the code, an evaluation is one
juror's assessment of a participant.

## Where to look

| Work | Start here |
| --- | --- |
| Pages, event selection and login guard | `src/routes/`, especially `__root.tsx` |
| Event configuration and connection state | `src/contexts/EventContext.tsx` |
| Configuration schema, validation, hashes and scoring | `src/evaluation/` |
| Firestore writes, one-off reads and what can be listened to | `src/services/` |
| Live data in components, jury state and ranking | `src/hooks/` |
| Event wizard and rules editor | `src/components/config-editor/` |
| App components and base components | `src/components/ui/`, `src/components/shadcn/` |
| Data import, provisioning and migrations | `scripts/` |

## Access

Each event has two codes, one for organisers and one for jurors.
`firestore.rules` decide what each code allows.

1. The login signs the tab in to Firebase anonymously and writes the entered
   code to `members/{uid}`. The rules refuse the write unless the code is the
   event's current one for that role.
2. Every later read or write looks up that document and compares its code with
   `access/codes` again. Replacing a code therefore shuts out everybody who
   used the old one, at their next request.

| Who | Can do |
| --- | --- |
| Anyone | List the events, read an event document and its published rules |
| Juror | Read the whole event except the codes, save marks and adjustments, update a juror's progress |
| Organiser | Everything the app does, including reading and replacing the codes |

**Known limits.**

- The rules know a role, not a person. Jurors choose their name without a
  separate password, so one juror can write marks under another's name.
- Rules cannot hide single fields. Jurors can read a participant's phone
  number and parents' names, although no jury page shows them.
- A page that is already open may keep showing what it had when its code is
  replaced. It goes to the login when a listener is refused, at the latest
  after a reload.

In the browser:

- `?event=` selects the event. The browser remembers it in `localStorage`.
  Without an event in the URL, `/` shows the selector. Other routes reuse
  the remembered event, if there is one.
- With an event selected, routes other than `/` and `/login` require a code.
  `/admin`, `/randomizer` and `/participants` send jurors back to the menu.
  That is only for convenience; the rules are the protection.
- The Firebase user, the role per event and the selected juror live in
  `sessionStorage`. Each tab logs in on its own.

An event can only be created by an organiser of another event, whose ID is
stored in `createdFrom`. The rules use it to accept the new event, its
configuration and its codes, which are written in one batch.

The rules also check document shapes, locks and the scoring versions on
new evaluations. The app validates the detailed rules and mark values.
Admin SDK scripts bypass these rules.

## Firestore data

All paths below are relative to `events/{eventId}`.

| Path | Stored data |
| --- | --- |
| Event document | Name, status, published configuration reference and `configLocked` |
| `app_config/evaluation` | Published scoring rules |
| `access/codes` | `organiserCode` and `jurorCode`, 12 characters without separators |
| `members/{uid}` | The role and code that one tab logged in with |
| `app_config/previous_questions` | Distinct page numbers recorded as used |
| `app_config/activation` | The last activation. Only there to make two at once collide; `participants` say who is active |
| `participants/{id}` | Personal details, category, assigned pages, active page and status |
| `participantPhotos/{id}` | Separate photo for the participant with that ID |
| `jury/{id}` | Juror name, current question, active and finished flags |
| `evaluationScores/{hash}` | One juror's input values for one participant and question |
| `juryEvaluationInputs/{hash}` | One juror's adjustments for one participant |

Manual participant creation derives an ID from the name and tries suffixes
`_1` through `_100` on collision. The importer rejects duplicate IDs.
Some demo fixtures use fixed IDs.

The app reads an older inline `photo` first. Otherwise, `hasPhoto` tells it
whether to fetch the separate photo document.

`src/evaluation/documentIds.ts` derives score IDs from participant ID, juror
ID and question number. Adjustments use the first two fields. Both IDs are
SHA-256 hashes. Find existing records by their fields.

The client cannot delete event documents, published configurations or codes. It can write `app_config/evaluation_draft` while the event is
unlocked. The old `scores`, `overallBonuses` and root `quran` collections
are inaccessible through the client rules.

## Publishing and loading rules

A **category** specifies how many questions a participant receives. Each
question has a **slot**, which gives its number and allowed page range.
A **section** is a group of marks on each question, stored in `questionTypes`.
An **adjustment** applies once to a juror's result for a participant.

The full configuration lives in `app_config/evaluation`. The event's
`evaluation` field is its **descriptor**, a short record of the published
path, versions and hashes.

Creation writes the event, configuration and access codes in one batch.
Publishing an edit uses a transaction. It checks that the stored content hash
still matches the configuration the organiser started with, checks the lock,
then updates the configuration and descriptor together.

The editor also checks the participant list. It blocks removal of a category
in use and changes to its question count after pages have been assigned.
A changed scoring fingerprint requires confirmation if evaluations exist.

**Freeze configuration** locks the published rules. It does not publish a
draft or validate the current event. The app cannot undo the lock.

### What the hashes cover

The hash functions use SHA-256 over JSON with sorted object keys and preserved
array order. They require `crypto.subtle`. Use HTTPS or localhost.

| Value | What it identifies |
| --- | --- |
| `scoringFingerprint` | The five scoring blocks, recursively excluding `label`, `assetRef` and `groupId` |
| `contentHash` | The full five blocks, schema version, configuration version, algorithm version and scoring fingerprint |
| `assignmentHash` | The participant ID, category ID and ordered list of assigned pages |

The five blocks are `scoring`, `categories`, `questionTypes`, `overrideRules`
and `participantAdjustments`. The content hash excludes itself and
`provisionedAt`. The field lists live in `src/evaluation/types.ts`.

`loadEvaluationConfig` checks the expected path, validates the configuration,
requires `jury-first-v2`, recomputes both configuration hashes and compares
the versions and hashes with the descriptor.

If verification fails, `EvaluationConfigGate` replaces the draw, ranking,
big-screen, audience draw and jury scoring views with an error. Admin and
`/quran-page` do not use this gate.

## During a competition

1. **Activation** deactivates whoever was active, activates the selected
   participant and resets every juror's progress. It preserves assigned pages
   and marks. Reopening a completed participant is the same action. When two
   organisers activate different people at once, the first counts and the second
   sees a message: every activation goes through `app_config/activation`, so
   they cannot both succeed. It needs the server, so an activation made offline
   fails instead of being sent later. See `src/services/participants.ts`.
2. **Drawing** chooses one page per slot, in question order. It avoids pages
   already used in the event. Once a range is used up, pages repeat between
   participants, but one participant gets the same page twice only if the range
   has no other.
3. **Saving the draw** comes before the pages are revealed. One transaction
   stores all assignments, sets the first active page, resets jury progress and
   adds the pages to the used-page list. It changes nothing if the participant
   is no longer active or their pages or category are not those the organiser
   saw. See `src/services/questionDraw.ts`.
4. **Changing pages** for the same participant changes the assignment hash
   when the ordered list differs. Marks for the old pages stop counting and are
   no longer shown. They stay stored until a new mark for the same question
   replaces them. Switching participants preserves their evaluations.
5. **Entering marks** starts after stored values load from the server. Without
   a connection the form stays locked. Edits queue a save after
   500 ms without another change to that question or adjustment set. Saves run
   in sequence within the client. Each transaction checks the participant's
   category and assigned pages. Unconfirmed edits remain in memory.
6. **Finish** saves the selected question and the adjustments if they are not
   stored yet, and outstanding edits. The button shows "Saving..." until the
   server has confirmed. It checks every required question before setting the juror's finished flag.
   Simply visiting a question does not save its default values.
7. **Mark as Complete** sets the participant inactive and done. The screen
   asks first when an active juror has not finished. It does not check or lock
   the jurors' marks. The ranking is derived from current data.

**Previous** and **Next** in the control panel change the page on the audience
screens. The transaction refuses a page that is no longer assigned to the active
participant, for example after a new draw.

A juror becomes active by choosing their name or reloading the jury page, and
stays so until an organiser deactivates them. Closing the page or logging out changes nothing, because the
same juror can have another device open.

## Which marks count?

`src/evaluation/participantScoring.ts` combines the participant, score and
adjustment collections. Every change recalculates the whole event, which takes
a few milliseconds.

- A usable document must match the participant, category, configuration
  version, algorithm version, scoring fingerprint and assignment hash.
  Each current question must also match its assigned page.
- A juror counts only after every required question has a saved score.
  The active and finished flags do not determine inclusion. A missing
  adjustment document uses the configured minimum values.
- Malformed documents, duplicate current evaluations, mismatched question
  pages or a complete set of invalid marks can block that participant's result.
  A malformed record without an identifiable participant can affect everyone.
- The participant needs `isDone` and at least one complete juror result.
  Otherwise `finalScore` is `-1`. The table shows a dash for negative scores.

Changing a category's display label preserves marks if IDs and versions stay
the same. Changing a weight, configuration version or assigned pages can
exclude them.

## Scoring

`src/evaluation/scoringEngine.ts` implements `jury-first-v2`.

1. Validate the entered values against the configured inputs, ranges and steps.
2. Within each section, add `value × weight` for scored inputs and limit the
   result to the range from zero to the section cap. Informational inputs
   are validated and may trigger override rules.
3. Check override conditions against the entered values, lowest priority
   number first. The first matching `setSectionImpact` wins for each section.
   `voidQuestion` returns zero immediately. `setQuestionScore` returns its
   configured score immediately. Both report zero section impacts.
4. Otherwise, sum the signed section impacts. Add that total to the base score
   once and limit the result to `questionBounds`.
5. For each juror, average the unrounded question scores. Add the signed,
   capped adjustments and limit the result to `finalBounds`.
6. Average the jurors' results. Round once with `Math.round(value * 100) / 100`.

Keep sections, inputs and adjustments in configured `order`, questions in
numeric order and jurors in ID order. Floating-point results depend on it.

**Demo example.** A juror gives 97 and 100. Their mean is 98.5. A bonus of
2 gives 100.5 within the demo's final bounds. With that juror alone, the
participant's displayed result is 100.50.

## Live updates

`src/services/liveSources.ts` defines what the app can listen to. `useLive`
gives a component the data of one source. Components that use the same source
share one listener, and `src/lib/live.ts` keeps the latest data on it. When a
listener closes, its data is gone, so what is on screen is never left over from
an earlier subscription. TanStack Query is only used for one-off reads and writes.

Each route has a `loader` with `listenAhead`, which opens the page's listeners
while its code is still downloading. Hovering over a link does not, because
Firestore bills every document read.

Idle listeners normally remain open for ten minutes. Subscribing to another
event closes idle listeners from other events. Logout closes them explicitly.

`src/lib/listen.ts` ignores initial empty snapshots that come only from the
cache. This prevents a disconnected screen from incorrectly showing an empty list.

`src/services/evaluationConfig.ts` separately watches the event document.
When its descriptor changes, it reads and verifies the published configuration.
If the connection drops during that read, it retries when the server returns.

## Quran pages

`public/quran/mushaf-v1/` contains 619 WebP files and their checksums in
`manifest.json`. Configured page ranges must stay within 1–604.

Hosting caches `/quran/**` as immutable for a year. Publish corrections in a
new edition folder, change `QURAN_EDITION` in `src/hooks/useQuranPage.ts`
and update the URL tests.

## Tests

| Tests | Location | Firestore emulator |
| --- | --- | --- |
| Unit and component | `src/**/*.test.ts`, `src/**/*.test.tsx`, `scripts/**/*.test.mts` | None |
| Rules | `firestore-rules/` | 8085 |
| Browser | `e2e/` | 8080 |

Each browser worker gets a separate emulator project and app server, starting
at port 4173. Tests reseed their project's data before each test. By default
each worker serves a production build. `E2E_DEV=1` selects development servers.
`E2E_WORKERS=2` selects two workers.

## Known gaps

### Access and event rules

- The shared code provides no authentication. See [Access](#access).
- A version-only edit excludes earlier evaluations without a rescore warning.
- An existing event with no usable configuration cannot normally be repaired
  through the editor. It needs a valid published configuration to revise.
- The editor has no persistent frozen indicator. Later publication fails.
- The editor shows only the first condition of an override. Editing its input,
  comparison or threshold replaces the other conditions.
- Both missing-question policies require a saved score for every question.
  Changing the option still changes the fingerprint.
- Types and validation recognise `legacy-lisbon-display-v1`. The configuration
  loader and Firestore rules accept only `jury-first-v2`.

### Results and screens

- Negative final scores are treated as unranked even though configuration
  validation permits negative final bounds.
- With multiple adjustment types, the score dialog and the Excel export show
  only their combined total.
- The Excel Summary sheet gives unscored participants a rank number.
- The Competition, Schools and Results tiles have no destination.
  `/randomizer-audience` has no menu tile. Import from Excel shows a notice.
- Some monitoring, score details, validation and export text is English only.
  `ParticipantForm.tsx` stores English schedule labels in a text field.
- The demo references missing `categories/<id>.png` images. The app does not
  use `src/assets/categories/` for them. A browser test uses `A1.png` as a
  photo fixture.

See [Operations](operations.md) for the event checklist, scripts and deployment.
