# FIP Hifz - Quranic Memorization Competition Judging System

A comprehensive web-based platform for managing and judging Quranic memorization competitions. Built with React, TypeScript, and Firebase, this system provides real-time scoring, participant management, and administrative tools for competition organizers.

## Features

### Competition Management
- **Participant Registration**: Complete participant profiles with photos, categories, and question assignments
- **Real-time Jury Scoring**: Multi-criteria evaluation system with instant updates
- **Question Assignment**: Automatic Quran page assignment and management
- **Live Competition Tracking**: Real-time status updates across all interfaces

### Jury Interface
- **Multi-criteria Scoring**: Hifdh (memorization), Tajweed, Waqf & Ibtida, and performance evaluation
- **Real-time Synchronization**: Automatic question navigation when admin changes active questions
- **Optimistic UI Updates**: Smooth user experience with pending save indicators
- **Accessibility Features**: Keyboard navigation and screen reader support

### Administrative Dashboard
- **Participant Management**: Add, edit, and organize competition participants
- **Jury Management**: Control jury member access and evaluation progress
- **Competition Control**: Manage active participants and question flow
- **Performance Monitoring**: Real-time system performance tracking

### Scoring System
- **Weighted Scoring**: Category-based point deduction system
- **Bonus Points**: Overall performance bonuses per participant
- **Score Validation**: Automatic validation rules (e.g., 3+ Hifdh corrections void question)
- **Export Capabilities**: Excel export of the results

## Tech Stack

- **Frontend**: React 19 with the React Compiler, TypeScript 7
- **Styling**: Tailwind CSS 4, Shadcn/ui components
- **Backend**: Firebase/Firestore
- **State Management**: TanStack Query (React Query)
- **Routing**: TanStack Router
- **Internationalization**: React i18next (English/Portuguese)
- **Tooling**: [Vite+](https://viteplus.dev) (Vite, Vitest and Oxlint behind one `vp` command); the React Compiler and the type check run on [Oxc](https://oxc.rs)

## Getting Started

### Prerequisites
- Node.js 24 (see `.node-version`)
- npm
- Java 25+ (only for the Firestore emulator)
- Firebase project with Firestore enabled

[mise](https://mise.jdx.dev) users get the right Node and Java with `mise install`.

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd fip-hifz
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Firebase Configuration**
   - Create a Firebase project at [console.firebase.google.com](https://console.firebase.google.com)
   - Enable Firestore Database
   - Add your Firebase config to the environment variables

4. **Environment Setup**
   Create a `.env` file with your Firebase configuration:
   ```env
   VITE_FIREBASE_API_KEY=your_api_key
   VITE_FIREBASE_AUTH_DOMAIN=your_auth_domain
   VITE_FIREBASE_PROJECT_ID=your_project_id
   VITE_FIREBASE_STORAGE_BUCKET=your_storage_bucket
   VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
   VITE_FIREBASE_APP_ID=your_app_id
   ```

5. **Start the development server**
   ```bash
   npm run dev
   ```

   To work without a Firebase project, `npm run journey:up` starts the app
   against a local Firestore emulator that keeps its data between runs.

### Building for Production

```bash
npm run build
```

### Checks

```bash
npm run validate             # everything below at the same time; what CI runs

npm run check                # lint and type check (vp check)
npm run test:unit            # unit and component tests
npm run test:rules:emulator  # Firestore rules, against the emulator
npm run test:e2e:emulator    # Playwright, against a seeded emulator
```

`validate` takes about 15 seconds on a 16-thread machine. The first run on a new
machine also needs `npx playwright install chromium`.

The browser tests run in parallel, each worker with its own database, reloaded
before every test, and its own copy of the production build. `E2E_WORKERS=2`
changes how many run at once, and `E2E_DEV=1` serves the dev server instead, for
readable stack traces. To run a single spec:

```bash
npx firebase emulators:exec --only firestore --project demo-fip-hifz \
  --config firebase.test.json "npx playwright test juryLogin"
```

## Project Structure

```
src/
├── components/           # Reusable UI components
│   ├── shadcn/          # Shadcn/ui components
│   └── ui/              # Custom UI components
├── hooks/               # Custom React hooks
├── routes/              # Application routes
├── services/            # Firebase and API services
├── models/              # TypeScript type definitions
├── locales/             # Internationalization files
├── assets/              # Static assets (fonts, images)
└── utils/               # Utility functions

scripts/                 # Database and utility scripts
public/                  # Public static files
```

## Key Components

### Scoring Categories

1. **Hifdh (Memorization)** - Base 100 points per question
   - Judge Corrections: -3 points each
   - Self Corrections: -2 points each
   - 3+ judge corrections void the question

2. **Tajweed** - Pronunciation and recitation rules
   - Major Mistakes: -2 points each
   - Minor Mistakes: -1 point each

3. **Waqf & Ibtida** - Pausing and starting
   - Incorrect Pause/Start: -0.3 points each
   - Meaning-altering Pause/Start: -0.7 points each

4. **Husn al-Ada** - Fluency and performance
   - Performance mistakes: -1 point each

5. **Overall Bonus** - Participant-level bonus (0-5 points)

### Performance Optimizations

- **External Participant Photos**: New and migrated participant photos are resized client-side (≤800px JPEG) and stored in `events/{eventId}/participantPhotos/{participantId}` (`hasPhoto` flag on the participant doc), fetched on demand only on `/big-screen` and the edit form. Existing events with inline `participants.photo` continue to work without requiring a migration.
- **Centralized, Lingering Firestore Listeners**: Shared per-`QueryClient` listeners (`useFirestoreListener`) stay open for 60 s across route transitions (`/participants` ↔ `/admin`) and are evicted on event switch or logout, avoiding persistent disk caching of children's personal data.
- **Split Listeners & Incremental Scoring**: Admin control screens subscribe to `useParticipantsList` (participants only, no scores/adjustments), while `/participants` maintains an incremental per-participant index (`IncrementalScoringStore`) with cached assignment hashes.
- **Static Assets & Code Splitting**: Vendor/route/tab chunking with offline-safe `LazyBoundary` + idle preloading, lossless WOFF2 fonts and lossless WebP randomizer background, deferred production-only Analytics, and `immutable` cache headers on `/assets/**` and `/quran/**`.

## Usage

### For Competition Administrators

1. **Setup Participants**: Add participant details, photos, and assign questions
2. **Configure Jury**: Set up jury members and assign them to participants
3. **Monitor Competition**: Track progress and manage active participants/questions
4. **Export Results**: Generate final scores and rankings

### For Jury Members

1. **Login**: Access the jury interface with provided credentials
2. **Score Participants**: Evaluate using the multi-criteria scoring system
3. **Navigate Questions**: Switch between assigned questions for each participant
4. **Real-time Updates**: Receive automatic notifications of competition changes

### For Public Display

- **Big Screen Mode**: Display current participant and competition status
- **Randomizer**: Generate random question assignments for participants

## Database Scripts

The `scripts/` directory contains utilities for:
- Participant data import/export (`scripts/import-participants.mts`)
- Offline photo migration (`scripts/migrate-participant-photos.mts` — dry-run by default, pass `--apply` to move inline participant photos to `participantPhotos/{id}`)
- Score management and cleanup
- Quran page image handling
- Database maintenance

See `scripts/README_database_scripts.md` for detailed information.

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development Guidelines

- Follow TypeScript best practices
- Use early returns for better readability
- Implement accessibility features (tabindex, aria-labels, keyboard navigation)
- Use descriptive variable and function names with "handle" prefix for event handlers
- Prefer Tailwind classes over custom CSS
- Use consts instead of functions where appropriate

## Performance Considerations

- **Firestore Optimization**: Centralized listeners prevent duplicate subscriptions
- **UI Responsiveness**: Optimistic updates with conflict resolution
- **Memory Management**: Proper cleanup of listeners and timeouts
- **Bundle Optimization**: Code splitting and lazy loading for better performance

## Internationalization

The application supports multiple languages:
- English (default)
- Portuguese

Language files are located in `src/locales/` and can be extended for additional languages.

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Support

For questions, issues, or contributions, please refer to the project's issue tracker or contact the development team.
