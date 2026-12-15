# Grade Calculator
This project aims to allow students to easily calculate their grades at any point in the semester.

## Structure
- `client/` — React + TypeScript app built with Vite. Works on its own (offline mode saves to localStorage). See [client/README.md](client/README.md).
- `server/` — Express + TypeScript API backed by MongoDB, used for accounts and online saving.

## Running locally
Requires Node.js 22.13+ (or 20.19+).

**Client only (offline mode):**
```sh
cd client
npm install
npm run dev        # http://localhost:3000
```

**With the server:** create `server/config.env` containing `MONGO_CONN_STRING=<your MongoDB connection string>`, then:
```sh
cd client && npm install && cd ..
cd server
npm install
npm run dev        # builds the client, then serves everything at http://localhost:5000
```
Or, for hot reloading, run `npm run dev` in `client/` as well and use http://localhost:3000. It forwards `/api` requests to the server.

To run the compiled server: `npm run build && npm start` (from `server/`).

## Deployment
Every push to `main` runs `.github/workflows/deploy.yml`, which type-checks the server, then lints and builds the client and deploys it to GitHub Pages. Pull requests run the same checks without deploying.
