# Working in this repository

React talks directly to Firestore. "Evaluation" means jury scoring. The app
does not call an LLM.

Read [Architecture](docs/architecture.md) for storage and scoring, and
[Operations](docs/operations.md) before running data scripts. If documentation
disagrees with the code, correct it in the same change.

## Protect live data

- Work on a branch. A push to `main` deploys rules, indexes and the app after CI.
  Treat Hosting previews as live.
- Use `npm run journey:up` for local work. Other commands can reach production.
  Some scripts write immediately and Admin scripts bypass Firestore rules.
  Never run against production unless explicitly asked.
- This repository is public. Participants include children. Keep real names,
  rosters, photos, access codes, credentials, reports and exports out of commits,
  issues and pull requests. Use invented people in tests and examples.

## Checks

| Task | Command |
| --- | --- |
| Lint and types | `npm run check` |
| Unit and component tests | `npm run test:unit` |
| One test file | `npx vp test run src/lib/photo.test.ts` |
| Rules tests | `npm run test:rules:emulator` |
| Browser tests | `npm run test:e2e:emulator` |
| Full CI checks | `npm run validate` |

Use the local Vite+ tools through npm, `npx vp` or `npx vpx`.
Emulators need JDK 25+. Use `mise exec --` if needed.
Match existing formatting and avoid unrelated reformatting.

## Preserve these behaviours

- In `src/evaluation/scoringEngine.ts`, process sections, inputs and adjustments
  by `order`, questions by number and jurors by ID. Round only the final mean.
- Check `configValidation.ts`, both hash field lists in `types.ts` and
  `PRESENTATION_ONLY_KEYS` when changing the config. Only exclude properties
  that cannot affect scoring. Hash changes may require a coordinated migration.
- Publish the event's `evaluation` descriptor and configuration atomically.
  Changing `configVersion` alone excludes earlier evaluations.
- Review `firestore.rules` and add rules tests when changing stored fields.
  New rules must accept writes from the app version still online.
- Score and adjustment IDs are hashes. Query by their stored fields.
- Quran pages are cached for a year. Correct images in a new edition folder.
  Update `QURAN_EDITION` in `src/hooks/useQuranPage.ts` and the URL tests.
- `vite.config.ts` stubs `re2js`. Restore it before using Firestore pipeline regexes.

## Conventions

- `@/` points to `src/`. Never edit generated `src/routeTree.gen.ts`.
- Put app writes in `src/services/`. Read live data with `useLive` and a source
  from `src/services/liveSources.ts`, which shares its Firestore listener.
  Open what a page needs in its route `loader` with `listenAhead`.
- Add UI text to both `src/locales/en` and `src/locales/pt` through i18next.
  The integrity test checks literal translation keys. Check dynamic keys yourself.
- Let the React Compiler handle routine memoisation. Compiler errors fail builds.
- Use `notifyError` for operator failures. Audience routes suppress toasts.
  Make failed saves visible.
- Base components live in `src/components/shadcn/`, app components in
  `src/components/ui/`, and theme settings in `src/index.css`.
- Prefer role, label or text selectors in tests. Use test IDs when necessary.
- Explain the reason for a decision in comments.
