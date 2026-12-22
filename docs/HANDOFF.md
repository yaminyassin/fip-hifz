# Handoff — fip-hifz evaluation-model rework

You are picking up an in-progress migration/feature program on a Quran-memorization (hifz) competition scoring app. Read this top to bottom before doing anything. It is self-contained.

**Branch:** `feature/minor-fixes` · **Stack:** React 19 + React Compiler, Vite+ (`vp`: Vite 8, Vitest, Oxlint, Oxc type check), TypeScript 7, Tailwind CSS 4, Firebase 13 (Firestore), TanStack Router/Query, Radix, i18next, npm.

---

## 1. TL;DR — where things stand

The program is defined in **`PROMPT.md`** (10 work items, run as phases with an explicit agent-operating discipline). Progress so far, all committed to `feature/minor-fixes`:

| Commit | What it delivered |
|---|---|
| `c1c0a1b` | **Phase 0** — Playwright + Firestore-emulator test harness (there were zero tests before) |
| `a0b3148` | Phase 0 design doc + the `PROMPT.md` program spec |
| `651f330` | Phase 1a design doc (`docs/migrations/phase-1-evaluation-model.md`) |
| `5748694` | Phase 1a engine trial (with Lisbon parity — later superseded) |
| `476b8ea` | **Phase 1 greenfield** — the current, per-event config-driven evaluation model |

**Current committed head is `476b8ea`.** A large **uncommitted** working-tree change (see §11) then replaced the participant importer and hardened the greenfield reader/scoring path. With that change: `npx tsc -b` is clean; `npm run test:unit` = **174**; `npm run test:e2e:emulator` = **19/19**; ESLint on every changed file is clean. Nothing new is committed yet.

---

## 2. The single most important decision: GREENFIELD

Mid-program the user said: **start from scratch, ignore previous events (including `lisbon-2025`) — they will never be used again.** This erased the hardest ~80% of the original plan. There is deliberately:

- **NO** legacy compatibility, **NO** data migration, **NO** bit-for-bit parity with old scores, **NO** dual-read.

Do not resurrect any of that. `docs/migrations/phase-1-evaluation-model.md` still contains the *old* migration/parity design — treat it as historical; the engine type descriptions in its §2 are still accurate, but ignore all its migration/parity/freeze/allowlist content. **`docs/migrations/phase-1-greenfield.md` is the authoritative current design.**

---

## 3. Architecture of the current (greenfield) evaluation model

The app is now **config-driven per event**. Every event carries its own evaluation config; nothing is hardcoded.

- **Engine:** `src/evaluation/` — pure, well-tested, framework-free.
  - `types.ts` — `EventEvaluationConfigV2`, `EventEvaluationDescriptorV2`, `JuryEvaluationInputsV2`, `EvaluationScoreV2`, category/question-type/override types.
  - `scoringEngine.ts` — deterministic scorer: per-input weights, per-section caps, question-level void/override rules, add/subtract, additive bonus, input clamping to `[0,cap]`, multi-jury aggregation, incomplete-evaluation errors.
  - `configValidation.ts` — complete boundary validator (rejects malformed config before it can reach the engine).
  - `configHash.ts` — canonical content hash (excludes `contentHash`/timestamps; not self-referential).
  - `eventDescriptor.ts` — `loadEvaluationConfig` (fail-closed; verifies contentHash + scoringFingerprint + algorithmVersion==mode).
  - `exampleConfigSeed.ts`, `configHelpers.ts` — the `demo-2026` example config + helpers.
- **Storage (Firestore):** config at `events/{eventId}/app_config/evaluation`, pointed to by a descriptor on `events/{eventId}`. Scores at `events/{eventId}/evaluationScores/*`; jury inputs at `events/{eventId}/juryEvaluationInputs/*`. (Retired root `scores`/`overallBonuses` collections are dead.)
- **Loading/gating:** `src/contexts/EventContext.tsx` loads the config once per event (synchronously reset on event change — no stale-frame flash) and exposes `evaluationConfigStatus`. `src/components/EvaluationConfigGate.tsx` wraps every scored route (`participants`, `randomizer`, `randomizer-audience`, `jury`, `big-screen`) and **fails closed** with an explicit panel when config is missing/invalid — never falls back to the old category-'A' default.
- **Consumers:** randomizer page generation (from category page ranges), jury input rendering (from question types), scoring/ranking/exports all read the event config through the engine.
- **Provisioning:** `npm run provision-event` (`scripts/provision-event.mts`) creates a new event + its config. There is **no in-app config editor yet** (that's Phase 1b — see §6).
- **Deleted legacy:** `src/utils/scoreUtils.ts`, `src/services/scores.ts`, `src/hooks/useParticipantScores.ts`, `src/evaluation/lisbonCompat.ts`, and the obsolete `export-scores-csv`/`update-values`/`cleanup-scores` Python scripts.

---

## 4. How to build, test, verify

```bash
npm install                     # sync node_modules (devDeps incl. vitest, playwright, jsdom, @testing-library/react)
npm run validate                # everything below at the same time (~15 s); what CI runs
npm run check                   # lint + type check of every folder via Vite+ (vp check); must be exit 0
npm run test:unit               # vitest, pure engine + context tests (no emulator)
npm run test:rules:emulator     # firestore.rules against the emulator
npm run test:e2e:emulator       # firestore emulator + production build + playwright
```

**GOTCHA — Java for the emulator:** firebase-tools 16 needs Java 25+. `mise.toml` pins it (`mise install`); without mise, set `JAVA_HOME` to a JDK 25+. CI uses Temurin 25.

The app is **not** yet deployed from this branch; deploy workflows (`.github/workflows/firebase-hosting-*`) run on `main`. Committing to `feature/minor-fixes` does not deploy.

---

## 5. Working discipline (from `PROMPT.md`, adapted from Bun's Rust rewrite)

Follow these — they have repeatedly caught real, shipping-blocking bugs this program:

1. **Serialize knowledge first** — write a design doc to `docs/migrations/<task>.md` before code.
2. **Trial before scale-out** — build on a small representative slice, prove it, then expand.
3. **Adversarial review is mandatory** — every non-trivial change gets an independent reviewer told "assume the code is wrong," ideally **two different models** (see §8). This caught a stale-baseline conflict, 6 score-corrupting design defects, and an anomalous-data parity bug — all pre-merge.
4. **Ground truth is objective** — "done" = `npm run validate` passes + verified behavior. Never trust an agent's self-report; verify diffs.
5. **No destructive git** — only commit specific named files; never `git stash`/`reset`/`checkout -- .`/`clean`.
6. **Worktree isolation** for parallel/experimental writes; keep the main tree clean. Commit by fast-forwarding `feature/minor-fixes` to the worktree branch, then `npm install` + verify on the main tree, then remove the worktree.
7. **No skipped/weakened tests.**

---

## 6. Model routing (user preference)

From the user's global config: high-value design & the hardest reasoning → **gpt-5.6-sol** (high effort); UI/UX → **sonnet-5**; validation/skeptical verification → **opus-4.8**; adversarial review → **opus + gpt-5.6-sol** (two families). **fable-5** is a strong reviewer alternative. Never use Haiku. Bulk/mechanical → gpt-5.6-terra. Escalate to a smarter model if output is weak — cost is a tie-breaker only.

---

## 7. Reliable agent orchestration mechanics (READ THIS — it took many failures to learn)

- **Workflows** (the `Workflow` tool) run subagents deterministically in the background. Use `isolation: 'worktree'` when agents mutate files. Keep Codex OUT of workflows (see below).
- **Driving gpt-5.6-sol / Codex:** do NOT use in-workflow `codex ... --wait` (dies at the ~10-min Bash tool timeout while Codex is still working) and do NOT rely on the `codex:codex-rescue` subagent for long tasks (it backgrounds and returns a stub). Instead drive the companion directly as a **background job + poll**:
  ```bash
  CJS="/Users/yaminyassin/.claude/plugins/cache/openai-codex/codex/1.0.6/scripts/codex-companion.mjs"
  node "$CJS" task --background --fresh --model gpt-5.6-sol --effort high "$(cat prompt.txt)"   # -> task-... id
  node "$CJS" status <id>    # poll (grep for 'completed')
  node "$CJS" result <id>    # fetch output
  ```
  Wrap the requested output in explicit markers (e.g. `<<<DOC_BEGIN>>>…<<<DOC_END>>>`) for clean extraction. Run the poller as a `run_in_background` Bash loop so it re-invokes you on completion.
- **Known instability (2026-07-14):** the Codex background **job registry can get wiped mid-run** ("No jobs recorded yet"), losing the result; **fable-5 hit a usage limit**. When the second-model reviewer can't complete, fall back to opus + your own direct verification (grep/read the diff, hand-check the math) + the test suite — and **say so honestly** in your report. The greenfield commit `476b8ea` was gated this weaker way (opus + direct verification + tests), NOT the full two-model pass. Re-running a gpt-5.6-sol review on `476b8ea` when Codex recovers is an open, optional follow-up.

---

## 8. What's next (pick up here)

**Immediate / small:**
- **DONE (uncommitted, see §11):** the participant importer was reconciled to the V2 model — `scripts/import_participants_from_csv.py` is deleted and replaced by a fail-closed TypeScript CLI `scripts/import-participants.mts`.
- Commit the §11 working-tree change once reviewed. It was gated by opus + fable + hand-verification + the full test suite; **gpt-5.6-sol was unavailable this session (hard usage-limit cooldown)**, so re-running a sol adversarial pass over the §11 diff is an open optional follow-up.

**Phase 1b (the natural next build) — blocked on auth:**
- In-app **config editor** (create/edit event categories, question types, assets in the UI) + **enforced freeze**/immutable archive once an event has scores.
- **Hard prerequisite:** the app has **no server-side auth** — `firestore.rules` expired 2024-12-24 and auth is a client-side `sessionStorage` password only. A real auth model (Firebase Auth / custom claims or a trusted backend + tested rules) must come first, or the editor/freeze are only advisory and spoofable. Start Phase 1b with an auth-first plan.

**Remaining PROMPT.md phases (2–9):** Quran page asset storage (off Firebase → CDN/object storage), Firebase library upgrade + live-update/subscription reliability, Tailwind migration, Vite+React migration, Quran rendering page fixes (active-participant detection), admin ergonomics + i18n gaps, performance-monitoring panel, and a full end-to-end QA sweep (Claude in Chrome). Each should follow the §5 discipline: design doc → trial → adversarial review → verify.

---

## 9. Pointers

- **Program spec & discipline:** `PROMPT.md`
- **Current design:** `docs/migrations/phase-1-greenfield.md` (authoritative); `phase-1-evaluation-model.md` (historical, engine §2 still accurate); `phase-0-test-harness.md`
- **Engine:** `src/evaluation/` · **Gate:** `src/components/EvaluationConfigGate.tsx` · **Config load:** `src/contexts/EventContext.tsx` · **Provision:** `scripts/provision-event.mts`
- **Tests:** `src/evaluation/__tests__/*` (unit), `e2e/*.spec.ts` (emulator)
- **Session memory:** `~/.claude/projects/-Users-yaminyassin-work-fip-hifz/memory/` — `hifz-greenfield-pivot.md`, `driving-gpt56sol-reliably.md`

## 10. Conventions

- Commit/PR messages: describe the change and intent as a human author would. **No AI attribution, no co-author trailers, no "generated with" lines** (user's global rule).
- Confirm outward-facing or hard-to-reverse actions before doing them. Report failures honestly with output.

## 11. Uncommitted working-tree change (this session)

A single **uncommitted** change sits on top of `476b8ea`. It began as the bounded importer reconciliation, then (at the user's direction) grew to keep the greenfield reader/scoring hardening that adversarial review surfaced. `tsc` clean · lint clean · **174** unit · **19/19** emulator e2e.

**Design docs:** `docs/migrations/phase-1-participant-import-v2.md` (new, the importer contract); `docs/migrations/phase-1-greenfield.md` is now tracked and de-cruft'd.

**Participant importer (Phase 1 cleanup):** `scripts/import_participants_from_csv.py` → `scripts/import-participants.mts` (`npm run insert-participants`). Fail-closed, dry-run by default (`--apply` to write), reuses `loadEvaluationConfig` + shared country data, validates all rows/collisions before an all-or-nothing atomic batch, requires exact config category IDs / positive age / recognized country, emoji flags, raw-base64-or-absent photo, inactive+unassigned defaults. Photo refs confined to the CSV dir. An ambiguous commit reports **`indeterminate`** (not "zero writes"). `scripts/participants.csv` was intentionally not modified (its legacy categories/blank ages must be fixed by an operator, not guessed).

**Greenfield reader/scoring hardening (in scope by user decision):**
- `useParticipants.ts` — strict V2 score/adjustment boundary decode; incomplete jury **omitted** (not fatal); duplicate logical keys fail closed; event-generation guard against cross-event publish.
- `evaluationScores.ts` — score/adjustment **document IDs are now a SHA-256 of the logical key** (was raw concatenation — fixed a real cross-participant collision); `createdAt` preserved on re-save; `clearEvaluationScores` uses atomic chunked batches. **Tests/tools must locate score docs by field query, not a reconstructed `pid_jid_q` id.**
- `participants.ts` — create restores same-name suffix allocation inside a transaction; delete cascades to score/adjustment docs in ≤500-op batches.
- `configValidation.ts` — recursive unknown-key rejection into override-rule `action`/`when`/`conditions`; non-string rule `id` rejected.
- `ParticipantForm.tsx` — categories come from the event config; generated-id validation only on create.

**HIGH product bugs from the multi-model adversarial review, fixed here:**
- `useParticipants.ts` scoring — an *incomplete* jury (missing question docs) is omitted, but a *complete* jury whose values fail the engine now **fails closed** (was silently skipped).
- `useParticipants.ts` publish gate — rankings publish only after all three listeners (participants/scores/adjustments) deliver their first snapshot per event generation, so a participant is never scored with default adjustments before jury inputs arrive.
- `participants.ts` cascade delete — dependents deleted first, participant doc **last**, so a >500-doc mid-failure leaves the participant (a re-run finishes cleanup) instead of orphaning scores under a reusable id.
- `configHash.ts` — canonicalization uses a null-prototype accumulator so an own `__proto__` config key can't collide two distinct configs to one hash.
- `evaluationScores.ts` `clearEvaluationScores` — reassignment now clears **both** `evaluationScores` and `juryEvaluationInputs`.

**Accepted risk (documented, deliberately NOT built — all reduce to "no server authority", i.e. Phase 1b):**
- **Hashed doc IDs are not backward-compatible with any score docs written under the old `pid_jid_q` scheme.** Greenfield has no such data (nothing deployed from this branch; `demo-2026` is re-provisioned fresh), so this is a *deploy-before-first-real-scoring* constraint, not a live bug — building a legacy dual-read migration would re-introduce exactly the migration code the greenfield pivot deleted.
- Cascade-delete is not atomic with a concurrent evaluation write (single-operator offline admin flow).
- No config-version re-check between validation and commit (importer apply) or on live score writes — reprovisioning an event mid-scoring is a destructive operator action regardless.
- A couple of niche CSV parser edges (leading quoted-blank delimiter detection; bare-CR-in-quote line numbering).

**Review caveat (honesty):** two-family adversarial review ran as **opus + fable**; **gpt-5.6-sol was hard-rate-limited all session**, and several fixer/reviewer subagents died on it — the final fixes and the scoring-regression corrections were applied and verified by hand plus the full test suite. A sol pass over this diff is the recommended optional follow-up before/after commit.

---

## 12. Performance & Firestore optimization pass (uncommitted)

Built on top of the §11 tree to reduce Firestore bandwidth/reads, browser CPU/memory, and static asset weight while keeping existing production events working without a mandatory migration:

- **External participant photos (`participantPhotos`):** New uploads are downscaled client-side (`src/lib/photo.ts`, ≤800px JPEG, ≤700k base64 chars) and stored at `events/{eventId}/participantPhotos/{participantId}` with `hasPhoto: boolean` on the participant doc (`src/services/participants.ts`, `firestore.rules`). `useParticipantPhoto` reads inline `participants.photo` with zero extra reads for unmigrated events and subscribes to `participantPhotos/{id}` only on `/big-screen` and `ParticipantForm`. `scripts/migrate-participant-photos.mts` moves inline photos off existing events in byte- and op-bounded atomic batches (dry-run by default; `--apply` to write). `scripts/import-participants.mts` writes photos there too, so use it only once the new rules and app are live: an older app does not show those photos.
- **Listener splitting, sharing, and lingering:** `useParticipantsList` lets admin screens subscribe to `participants` without opening `evaluationScores`/`juryEvaluationInputs`. `useFirestoreListener` scopes its shared registry per `QueryClient` and lingers listeners for 60 s across SPA navigation (evicting other events on switch and closing everything on logout), avoiding `persistentLocalCache` so children's PII is not written to shared-device IndexedDB.
- **Incremental scoring:** `IncrementalScoringStore` (`src/hooks/incrementalScoring.ts`) indexes decoded score/adjustment docs per participant, caches SHA-256 `assignmentHash`, skips rescoring when only non-scoring fields (`activeQuestion`, `isActive`) change, and ties collection readiness to open listener lifetimes so reopened listeners never mix fresh participants with stale scores.
- **Boot & asset pipeline:** Parallelized evaluation config prefetch (`src/services/evaluationConfig.ts`) and route prewarming (`<Prewarm*>` without publishing while config is loading), removed `framer-motion` from `/` in favor of CSS keyframes, converted all 8 Cera/CeraPRO `.ttf` fonts to lossless `.woff2` (`woff2_compress`) and `background.png` to lossless `.webp`, deferred `firebase/analytics` to idle post-load in real production only, split vendor/tab chunks with offline-safe `LazyBoundary` + idle preloading, added `Cache-Control: public, max-age=31536000, immutable` for `/assets/**` in `firebase.json`, eliminated `addJury`'s second write, and updated `RollingNumber` via DOM ref at 50 ms.
- **Safe deploy order:** deploy `firestore.rules` first (allows `hasPhoto` and `participantPhotos/{id}` while staying compatible with existing inline `photo`), then deploy Hosting, then optionally run `scripts/migrate-participant-photos.mts --project <id>` (dry-run first, then `--apply`) to realize the full bandwidth/latency reduction on existing events.
