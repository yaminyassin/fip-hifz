# fip-hifz

A web app for Quran memorisation (hifz) competitions. Organisers draw the
pages to recite, jurors enter marks and audience screens follow the event live.

The React app reads and writes Firestore directly. It has no application server.

Each event has an organiser code and a juror code, checked by the database.
Read [Access](docs/architecture.md#access) for what they do and do not protect.

## Run the demo locally

You need Node 24 and JDK 25. `mise install` installs both.

```sh
npm ci
npm run journey:up
```

Leave this terminal running. The app opens at <http://127.0.0.1:5273> and
uses local Firebase emulators.

**The next command clears all data in the selected emulator database.**
Skip it if you want to keep an existing local event.

In a second terminal, from the project directory, run:

```sh
VITE_FIREBASE_PROJECT_ID=demo-fip-hifz \
FIRESTORE_EMULATOR_HOST=127.0.0.1:8082 npm run seed:emulator
```

Open the app, select **Demo 2026** and enter `demo-organiser`, or
`demo-juror-code` to see what a juror sees. Open **Admin** to manage
the event or **Participants** to see a sample ranking.

Press Ctrl+C once in the first terminal and wait for shutdown. The emulator
saves its data in `.emulator-data/chrome`.

**Other commands have their own database settings.** `npm run dev` uses
the configured Firebase project unless the emulator is explicitly enabled.
See [.env.example](.env.example). Changes to a live project are live immediately.

## Pages

Choose an event at `/`. Its ID travels in the URL, for example
`/jury?event=demo-2026`. Each tab needs a code. The juror code opens only
`/jury`, `/big-screen`, `/quran-page` and `/randomizer-audience`.

| Page | What you can do or see |
| --- | --- |
| `/` | Choose an event or open its menu |
| `/login` | Enter the organiser or juror code |
| `/admin` | Run the event, manage participants and jurors, edit rules and view performance |
| `/randomizer` | Draw pages for the active participant |
| `/jury` | Select a juror, enter marks and open the active Quran page |
| `/participants` | Check rankings and score details, export to Excel |
| `/big-screen` | Show the active page, participant details and photo |
| `/quran-page` | Show the page, participant name, category, country and question |
| `/randomizer-audience` | Show the assigned pages and participant without draw controls |

## Check a change

```sh
npm run check       # Lint and type checks
npm run test:unit   # Unit and component tests
```

For the full CI checks, install Chromium once, then run:

```sh
npx playwright install chromium
npm run validate
```

The full checks also start Firebase emulators for the rules and browser tests.

## Deployment and documentation

**A push to `main` triggers deployment to production after checks pass.**
Treat pull-request previews as live data too.

- [Operations](docs/operations.md) covers events, scripts and deployment.
- [Architecture](docs/architecture.md) explains storage, scoring and known gaps.
- [AGENTS.md](AGENTS.md) contains instructions for coding agents.

## License

[MIT](LICENSE)
