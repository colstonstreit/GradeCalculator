# Grade Calculator

**Know where your grade stands, and what it'll take to get where you want.**

[![Build and deploy](https://github.com/colstonstreit/GradeCalculator/actions/workflows/deploy.yml/badge.svg)](https://github.com/colstonstreit/GradeCalculator/actions/workflows/deploy.yml)
&nbsp;**[Live demo →](https://colstonstreit.github.io/GradeCalculator/)**

Students enter their scores as the semester goes and set a target grade. The app shows their current grade and the average they need on everything that remains in order to reach the target. It handles nested categories, dropped assignments, bonus work and point-based grading correctly.

> **About the live demo:** GitHub Pages hosts only the static React client, so the demo runs in **offline mode** and saves courses to your browser's localStorage. Accounts and cloud saving use the Express + MongoDB server in `server/`. It isn't hosted anywhere right now, but it runs locally once configured (see [Running locally](#running-locally)).

## Screenshots

![Course page showing current grade, target grade, required average, a breakdown bar and the nested grade table](docs/CoursePage.PNG)

*The course page shows the current grade, a target grade with the average still needed, where the points come from, and a nested, weighted grade table. Here the lowest homework is dropped.*

![What-if chart plotting two ungraded items, with the combinations that reach the target shaded blue](docs/WhatIfChart.PNG)

*The What-if chart takes two ungraded items and shades every combination of scores that reaches the target. You can drag to pan and scroll to zoom. With more than two ungraded items left, additional sliders will appear where you can estimate your scores for those items.*

## Features

- **Nested categories** up to 4 levels deep, weighted equally, by custom weights, or by points
- **Drop the lowest N** items, **bonus** items, and an optional **cap at 100%** per category
- **Target grade:** shows the average you need on the remaining work, next to each ungraded item
- **What-if chart** for trading off scores on two ungraded items
- **Offline mode** (no account, saved in the browser) or an **account with autosave** to the server
- **Import/export** courses as files, including score-free templates to share with classmates
- Keyboard-friendly entry (Tab / Enter to move between fields), and usable on mobile

## Tech stack

| Area     | Tools                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------- |
| Frontend | React 19, TypeScript, Vite, React Router, CSS Modules                                             |
| Backend  | Node.js, Express 5, TypeScript, MongoDB                                                           |
| Quality  | Vitest, React Testing Library, Supertest + in-memory MongoDB, ESLint, Prettier, strict TypeScript |
| CI/CD    | GitHub Actions: checks run on every PR, and the client deploys to GitHub Pages                    |

## Project structure

```
client/   React + TypeScript app (Vite). Works on its own in offline mode. See client/README.md.
server/   Express + TypeScript API backed by MongoDB: accounts, sessions, saved courses.
common/   Types and validation shared by client and server.
docs/     Screenshots for this README.
```

## Architecture and design decisions

- **One course format, shared by both sides.** [`common/`](common/) holds the types, limits and validation for a saved course. The client and server compile the same files, so they can't disagree about what a valid course is. The format has a version number, and [`courseFormat.ts`](client/src/lib/courseFormat.ts) converts older saves and exports when it reads them.
- **Two stores behind one interface.** [`courseStore.ts`](client/src/lib/courseStore.ts) saves to localStorage when you're logged out and to the server when you're logged in. The rest of the app doesn't know which one it has, so offline mode needs almost no special cases.
- **Edits go through one pure reducer.** Components say what the user did, and [`courseEditor.ts`](client/src/lib/courseEditor.ts) works out the new state. The editing rules live in one place and are tested without React.
- **Autosave waits until typing stops.** [`useAutosave.ts`](client/src/hooks/useAutosave.ts) saves 900 ms after the last change, so typing a score sends one request instead of one per key. It also saves when the tab is hidden, when you leave the page and before logging out. When a save fails, [`saveRetry.ts`](client/src/lib/saveRetry.ts) decides what happens next: try again with growing waits (server down), wait for a login (session expired), or wait for the next edit (the name is taken).
- **Tabs and devices can't silently overwrite each other.** Each course has a revision number that goes up with every save, and a save says which revision it was based on. If the course has changed since, the save is refused and the user chooses: use the latest version, replace it, or keep both. The server checks the revision and saves in one database operation ([`courses.ts`](server/routes/courses.ts)), so two saves at once can't both get through. An open course also checks for a newer version when you come back to its tab.
- **Permanent ids instead of names.** Courses, categories and items each have an id that never changes. Renaming something doesn't change its URL or lose its What-if score.
- **Sessions are kept on the server.** Logging in sets an `httpOnly` cookie with a random token, and the database stores only a hash of it ([`sessions.ts`](server/sessions.ts)). Unlike a signed token such as a JWT, a session can be ended right away by deleting it. Sessions end after an hour without use, or 30 days after logging in. Passwords are hashed with scrypt, and repeated failed logins are blocked for a while.

## Running locally

Requires Node.js 22.13+ (or 20.19+).

**Client only (offline mode):**
```sh
cd client
npm install
npm run dev        # http://localhost:3000
```

**With the server (accounts and cloud saving):** create `server/config.env` containing `MONGO_CONN_STRING=<your MongoDB connection string>`, then:
```sh
cd client && npm install && cd ..
cd server
npm install
npm run dev        # builds the client, then serves everything at http://localhost:5000
```
For hot reloading, also run `npm run dev` in `client/` and use http://localhost:3000. It forwards `/api` requests to the server.

To run the compiled server, run `npm run build && npm start` from `server/`.

**Tests:** run `npm test` in `client/` or `server/`. The client's tests cover the grading logic and, in a simulated browser, flows like entering scores, autosave, import and delete. The server's tests send real requests to the API, backed by a throwaway in-memory MongoDB (version pinned in `server/package.json`; the first run downloads it). Use `npm run test:coverage` to see how much of the code they cover. **Linting and formatting:** `npm run lint` checks the code with ESLint, and `npm run format` applies [Prettier](https://prettier.io/) (in `server/`, both also cover `common/`).

When hosting the server, also set:
- `NODE_ENV=production`, so the login cookie is only sent over HTTPS.
- `TRUST_PROXY=1` if it runs behind one reverse proxy or load balancer (use the number of proxies in front). Login limits count attempts per client address, and without this every client looks like the proxy. Leave it unset otherwise, or clients could choose their own address.

## Deployment

Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). It checks formatting, lints, type-checks, tests and builds both the server and the client, and shows the test coverage on the run's summary page. **Only the client build (`client/build`) is deployed to GitHub Pages.** The server is built and tested in CI but not deployed. Pull requests run the same checks without deploying.

## License

[MIT](LICENSE)
