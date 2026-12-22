# CV-Connect API

[![CI](https://github.com/1Mhondiwa/cv-connect-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/1Mhondiwa/cv-connect-backend/actions/workflows/ci.yml)

The API behind [CV-Connect](https://cv-connect-app.vercel.app), a platform where companies find and hire freelancers. It reads uploaded CVs, powers freelancer search and messaging, and tracks interviews and contracts.

Part of a three-repo project: **API** · [Web](https://github.com/1Mhondiwa/cv-connect-frontend) · [Mobile](https://github.com/1Mhondiwa/cv-connect-mobile)

## What it does

- **CV parsing:** extracts contact details, skills, education and work history from uploaded CVs
- **Four roles:** freelancers, associates (companies), admins and ECS employees, each with their own permissions
- **Messaging:** real-time conversations over Socket.io
- **Interviews:** scheduling, feedback and signaling for WebRTC video calls
- **Hiring:** contracts with status tracking and scheduled expiry
- **Admin:** user management, approvals, activity logs and analytics

## Stack

Node.js, Express 4, PostgreSQL, Socket.io, JWT, Jest

## Run it locally

You need Node.js 18 or later and a PostgreSQL database.

```bash
git clone https://github.com/1Mhondiwa/cv-connect-backend.git
cd cv-connect-backend
npm install
cp .env.example .env   # add your database details and secrets
npm run dev
```

The API starts on the `PORT` in your `.env`. Check it with `GET /api/health`.

> The repository doesn't include a schema file yet, so you need an existing CV-Connect database to use most endpoints.

With Docker:

```bash
docker build -t cv-connect-api .
docker run --env-file .env -p 5000:5000 cv-connect-api
```

## API overview

| Path | Purpose |
|---|---|
| `/api/auth` | Registration, login, password reset |
| `/api/freelancer` | Profiles, CV upload and skills |
| `/api/associate` | Company profiles and freelancer requests |
| `/api/associate-request` | Applications to join as a company |
| `/api/search` | Freelancer search |
| `/api/message` | Conversations and messages |
| `/api/interview` | Scheduling and feedback |
| `/api/hiring` | Hires and contracts |
| `/api/notifications` | In-app notifications |
| `/api/admin` | User management, approvals and analytics |

## Project structure

```
app.js              Express app: CORS, middleware, routes
server.js           HTTP server and Socket.io
signalingServer.js  WebRTC signaling
routes/             Endpoints by area
controllers/        Request handling
services/           CV parsing, notifications, contract scheduling
middleware/         Auth, uploads, validation, rate limits
tests/              Jest tests
```

## Tests

```bash
npm test
npm run lint
```

CI runs the tests against PostgreSQL 15 on every push and pull request to `main`.

## License

[MIT](LICENSE)
