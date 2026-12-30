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

## Saved courses

Courses are saved in the format defined in `../common/course.ts` (currently version 3), in localStorage, on the server and in export files alike. Every item and category has an `id` that stays the same when it's renamed or moved, and the What-if settings refer to items by it. `src/lib/courseFormat.ts` still reads older formats: it adds missing ids and numbers repeated names, e.g. "Item 1 (2)".

Each course also has an `id`, which its page's address and the API use to find it, so renaming a course doesn't change its address. The id belongs to where the course is saved, not to the format: the server uses MongoDB's `_id`, and `src/lib/courseStore.ts` makes one up for courses in localStorage. Export files leave it out, so importing always makes a new course.

## Deployment

Pushing to `main` builds and deploys the app to GitHub Pages using `.github/workflows/deploy.yml`.
