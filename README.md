# Shadow Clash

Shadow Clash is a browser-based 3D martial arts fighting game built with React, TypeScript, Three.js, Vite, and an Express backend. It features a player-controlled fighter, an AI-controlled rival, multi-round matches, combat analytics, and server-side match verification.

> **Project status:** Active development. Review the deployment and security notes below before hosting this project publicly.

## Live Demo

Play Shadow Clash here: [https://shadow-clash-fight.netlify.app/](https://shadow-clash-fight.netlify.app/)

## Overview

Shadow Clash combines real-time 3D combat with an AI-controlled opponent and match-analysis tools.

The project currently includes:

- A 3D fighting arena rendered with Three.js.
- Player-versus-AI combat across three rounds.
- Combat actions such as punches, kicks, blocking, dodging, special attacks, and finishers.
- Combo tracking, hit detection, damage calculation, and round outcomes.
- AI difficulty settings and player-pattern telemetry.
- Match summaries, match history, player progression, and leaderboard-related functionality.
- A developer console with protected administrative operations.
- An Express server for authentication, persistence, match submission, and verification.

Feature availability depends on the current implementation and deployment configuration. See the security and deployment notes below for important limitations.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| 3D rendering | Three.js |
| Build tooling | Vite |
| Styling | Tailwind CSS 4 |
| Backend | Node.js, Express |
| AI integration | Google Gen AI SDK |
| Persistence | SQLite |
| Package manager / lockfile | Bun lockfile; npm scripts are also defined |

## Gameplay Screenshots

Add screenshots or short gameplay GIFs here to show the fighting arena, fighters, combat, and match results.

For example:

```md
![Shadow Clash gameplay](docs/images/gameplay.png)
```

Replace the example path with the actual location of an image committed to this repository.

## Getting Started

### Prerequisites

- Node.js compatible with the versions required by the project dependencies.
- npm or Bun.
- Git.

### 1. Clone the repository

```bash
git clone https://github.com/dipesh50061-blip/Shadow-Clash.git
cd Shadow-Clash
```

### 2. Install dependencies

Using npm:

```bash
npm install
```

Or using Bun:

```bash
bun install
```

### 3. Configure environment variables

Create a local `.env` file from the example:

```bash
cp .env.example .env
```

Review each variable and set the values required by your environment:

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Server-side Google Gemini API key, when AI API calls are enabled. |
| `APP_URL` | Public application URL used for origin and application URL configuration. |
| `SESSION_SIGNING_SECRET` | Strong, persistent secret used to sign session and match tokens. |
| `ADMIN_PASSCODE` | Optional server-side passcode for the initial administrator setup flow. |

Generate a strong random value for `SESSION_SIGNING_SECRET` and keep it private. Set production secrets in your hosting provider's environment-variable or secret-management settings.

Do not commit `.env`, API keys, signing secrets, administrator passcodes, or the SQLite database to source control.

### 4. Run the development server

```bash
npm run dev
```

The Express server starts the Vite development middleware. By default, it listens on port `3000`.

### 5. Create a production frontend build

```bash
npm run build
```

The Vite production output is written to `dist/`.

### 6. Run the production server

```bash
npm start
```

The production server serves the built frontend and the Express API. Configure `NODE_ENV=production` and the required environment variables in the deployment environment.

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the Express server with Vite development middleware. |
| `npm run build` | Build the frontend with Vite. |
| `npm run preview` | Preview the Vite build locally. |
| `npm start` | Start the application server. |
| `npm run lint` | Run TypeScript type checking with `tsc --noEmit`. |
| `npm run clean` | Remove generated build output and the generated server JavaScript file. |

## Architecture Notes

The repository is structured around a React client and an Express server:

- `src/` contains the application UI, game logic, components, and client services.
- `server/` contains authentication, request handling, match verification, rate limiting, security types, and persistent storage.
- `server.ts` starts the Express application and configures Vite middleware for development or static file serving for production.
- `firestore.rules` is a rules template for a possible future Firestore deployment.

### Persistence

The current runtime persistence implementation uses SQLite, stored at:

```text
data/shadow_clash.db
```

The database directory is intended to remain outside version control. The security walkthrough documents SQLite persistence for accounts, player profiles, match records, combat events, revoked tokens, security alerts, and administrator audit logs.

**Hosting requirement:** The SQLite database is a local file and is suitable for a single persistent server instance. Do not assume it will work safely on ephemeral or multi-instance hosting. For horizontal scaling, move persistence to a hosted database such as PostgreSQL or provision and secure a cloud database service.

Firestore is not currently provisioned as the active runtime database; the included `firestore.rules` file does not by itself enable Firestore.

## Security

Security-sensitive behavior is implemented in the Express backend. The repository's `walkthrough.md` documents the current security design, fixes, proof-of-concept scenarios, and remaining risks.

Documented protections include:

- Server-side session and match-token signing.
- Password verification and registration validation.
- Authenticated, role-protected administrator endpoints.
- Server-side match event validation and result calculation.
- Single-use match tokens and replay prevention.
- Rate limits, request-size limits, origin checks, and security headers.
- Parameterized SQLite queries and transactional match processing.
- Persistent administrator audit logs.

These controls should be independently tested in the deployment environment. A security walkthrough is not a guarantee that the application is free of vulnerabilities.

### Production Security Checklist

- Use HTTPS.
- Set a strong, persistent `SESSION_SIGNING_SECRET`.
- Configure `APP_URL` to the exact production origin.
- Store all secrets in the hosting provider's secret manager.
- Never expose server secrets in frontend code.
- Keep `.env` and `data/` out of Git.
- Configure persistent storage and database backups.
- Review administrator setup and access before public launch.
- Test authentication, authorization, match verification, rate limits, and database access against the deployed application.
- Do not deploy the SQLite-backed server on a platform that cannot provide durable local storage.

## Deployment

Shadow Clash is not a static-only frontend: it includes an Express API and local SQLite persistence.

A static hosting deployment that publishes only `dist/` will not run the Express backend or persist the SQLite database. To deploy the current architecture, use a Node.js hosting environment that supports a long-running server and durable persistent storage, or adapt the backend to a serverless-compatible API and managed database before choosing a static frontend host.

If deploying the frontend and backend separately, configure the frontend API base URL, CORS/origin validation, authentication callbacks, and secrets for the production domains.

## Development Documentation

See [walkthrough.md](./walkthrough.md) for the detailed security summary, issues addressed, proof-of-concept verification notes, and remaining deployment risks.

## AI Development & Acknowledgements

Shadow Clash was developed using an AI-assisted development workflow, combining human direction and decision-making with AI-powered development tools.

### AI Tools Used

- **Google AI Studio** — Used as the AI-powered development environment for building, generating, refining, and debugging application code.
- **Google Gemini** — Used for technical assistance, code generation, problem-solving, and implementation guidance.

These tools were part of the development workflow and supported the creation of Shadow Clash.

### Developer Contribution

The original game concept, project vision, feature planning, technical decisions, testing, integration, and overall development direction were managed by the project creator.

AI tools supported the development process but do not replace the developer's ownership of project direction and implementation decisions.

*Google and Gemini are acknowledged as tools used during development. Shadow Clash is not affiliated with or officially endorsed by Google.*

## Contributors

Shadow Clash is created and maintained by:

| Contributor | Role | Contribution |
|---|---|---|
| [Depesh Kumar](https://github.com/dipesh50061-blip) | Creator & Lead Developer | Game concept, project direction, development, integration, and testing |

Additional contributors may be added here with their GitHub profile links and a brief, accurate description of their contributions.

## Contributions & Feedback

Shadow Clash is currently maintained by its creator.

Bug reports, suggestions, and feedback are welcome through [GitHub Issues](https://github.com/dipesh50061-blip/Shadow-Clash/issues).

External code contributions are not currently accepted without prior permission from the project owner. Please do not include credentials, private user data, database files, or production logs in issue reports.

## Copyright & License

Copyright (c) 2026 Depesh Kumar. All rights reserved.

No open-source license is granted for this repository. Unless you receive prior written permission from the copyright owner, you may not copy, modify, distribute, sublicense, or commercially use this project's source code.

This notice does not override the licenses of third-party dependencies, assets, or tools used by the project. Those remain subject to their respective terms.
