# Grade Calculator — client

React + TypeScript single-page app, built with [Vite](https://vite.dev/).

## Scripts

| Command           | What it does                                                                  |
| ----------------- | ----------------------------------------------------------------------------- |
| `npm run dev`     | Dev server at http://localhost:3000. `/api` requests go to localhost:5000.    |
| `npm run build`   | Type-checks, then builds to `build/` (served by GitHub Pages and the server). |
| `npm run preview` | Serves the production build locally.                                          |
| `npm run lint`    | Runs ESLint.                                                                  |
| `npm test`        | Runs the Vitest tests.                                                        |
| `npm run format`  | Formats the code with Prettier (`format:check` only checks).                  |

Without the server running, the app works in offline mode and saves courses to the browser's localStorage.

## Deployment

Pushing to `main` builds and deploys the app to GitHub Pages using `.github/workflows/deploy.yml`.
