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

**Tests:** run `npm test` in `client/` or `server/`. The client's tests cover the grading logic and, in a simulated browser, flows like entering scores, autosave, import and delete. The server's tests send real requests to the API, backed by a throwaway in-memory MongoDB (version pinned in `server/package.json`; the first run downloads it). **Formatting:** `npm run format` in either one applies [Prettier](https://prettier.io/) (the server's also covers `common/`).

When hosting the server, also set:
- `NODE_ENV=production`, so the login cookie is only sent over HTTPS.
- `TRUST_PROXY=1` if it runs behind one reverse proxy or load balancer (use the number of proxies in front). Login limits count attempts per client address, and without this every client looks like the proxy. Leave it unset otherwise, or clients could choose their own address.

## Deployment

Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). It checks formatting, then type-checks, tests and builds the server, and lints, tests and builds the client. **Only the client build (`client/build`) is deployed to GitHub Pages.** The server is built and tested in CI but not deployed. Pull requests run the same checks without deploying.

## License

[MIT](LICENSE)
