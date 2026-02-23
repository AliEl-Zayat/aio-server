# aio-server

TypeScript Express API server with PostgreSQL (Prisma), JWT authentication, and role-based authorization.

## Prerequisites

- Node.js 20+
- PostgreSQL (or Docker for the Compose setup below)

## Database with Docker

From `aio-server/`:

```bash
docker compose up -d
```

Uses PostgreSQL 16 (Alpine), port 5432, credentials `user` / `pass`, database `aio_db` — matches `.env.example`. Stop with `docker compose down`; data is kept in volume `postgres_data`.

## Setup

1. **Install dependencies**

   ```bash
   cd aio-server && npm install
   ```

2. **Environment**

   Copy `.env.example` to `.env` and set:

   - `DATABASE_URL` — PostgreSQL connection string (e.g. `postgresql://user:password@localhost:5432/aio_db?schema=public`)
   - `JWT_SECRET` — Secret for signing JWTs (min 32 chars recommended)
   - `PORT` — Server port (default 4000)
   - `CORS_ORIGIN` — Comma-separated allowed origins for CORS (default `http://localhost:3000,http://127.0.0.1:3000`)

3. **Database**

   ```bash
   npm run db:migrate
   npm run db:seed
   ```

   Seeded users:

   - `admin@example.com` / `admin123` (role: ADMIN)
   - `user@example.com` / `user123` (role: USER)

## Run

- Development: `npm run dev`
- Production: `npm run build && npm start`

## API

- **GET /health** — Health check (200)
- **POST /api/auth/login** — Body: `{ "email": "...", "password": "..." }` → `{ "token", "user": { "id", "email", "name", "role" } }`
- **GET /api/users/me** — Requires `Authorization: Bearer <token>`; returns current user.

## Tests

```bash
npm test
```

Unit tests for password and JWT; integration tests for health and auth (login/me) without DB. For full login/me with DB, run the server and use the seeded users.

## Project layout

- `src/` — App entry, Express app, routes, middleware, lib (jwt, password), config, Prisma client
- `prisma/` — Schema, migrations, seed
- `__tests__/` — Unit and integration tests
