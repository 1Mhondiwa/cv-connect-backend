# CV Connect API

[![CI](https://github.com/1Mhondiwa/cv-connect-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/1Mhondiwa/cv-connect-backend/actions/workflows/ci.yml)

The API behind [CV Connect](https://cv-connect-app.vercel.app), a platform where companies find and hire freelancers.

Part of a three-repo project: **API** · [Web](https://github.com/1Mhondiwa/cv-connect-frontend) · [Mobile](https://github.com/1Mhondiwa/cv-connect-mobile)

## What it does

- **Reads CVs:** turns a PDF, Word or text file into a profile with skills, jobs and education
- **Hiring from start to finish:** a company asks for talent, staff recommend people, then interviews, contracts and signed copies
- **Live updates:** messages, typing, unread counts and interview changes arrive without a refresh
- **Video interviews:** introduces two browsers to each other, and admits only the two people on the interview
- **Private files:** CVs and contracts open only through signed links that expire
- **Measured statistics:** every number on the admin screens is counted when someone asks for it

## How it is built

Node.js, Express 5, PostgreSQL, Socket.io, JWT and Jest.

```
src/
  routes/       addresses, who may use them, and what they accept
  controllers/  read the request, call a service, answer
  services/     the rules and the SQL, one file per subject
    cvReader/   turns a CV into a profile
    demo/       invented people for visitors
  realtime/     live messages and video calls
  middleware/   sign-in, validation, uploads, rate limits, errors
  jobs/         the nightly job: completes contracts that have ended, and tidies up
  config/       database, settings, allowed websites
api/            the entry for Vercel
migrations/     the database schema
tests/          unit tests, and API tests on a real database
```

A few decisions worth knowing:

- **One way in:** a request passes a route, a controller and a service, in that order. SQL lives only in services.
- **One way to fail:** services throw an error with a status, and one handler turns it into the answer. It also removes the upload that came with a refused request.
- **The database guards the rules too:** one open interview per person and request, feedback once per side, and no contract that ends before it starts, even when two requests arrive at once.
- **No memory of its own:** live events, calls and rate limits go through PostgreSQL (`LISTEN`/`NOTIFY`), so any number of copies can run side by side. A test starts two and holds a call between them.
- **Files live in PostgreSQL** too, because a serverless host has no lasting disk.
- **"Associate"** is the product's word for a company that hires.

## Run it locally

You need Node.js 22.12 or later, and Docker for the database.

```bash
git clone https://github.com/1Mhondiwa/cv-connect-backend.git
cd cv-connect-backend
npm install
cp .env.example .env
docker compose up -d --wait
npm run migrate
npm run dev
```

The API starts on `http://localhost:5000` with invented people to try. Check it at `/api/health`.

To create the first administrator, use the `ADMIN_SECRET_KEY` from your `.env`:

```bash
curl -X POST localhost:5000/api/auth/create-admin -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"Choose!One42","secretKey":"change-me-too"}'
```

## Endpoints

| Path | For | Purpose |
|---|---|---|
| `/api/auth` | everyone | Sign in, register, passwords, demo |
| `/api/cv/read` | everyone | Shows what we read from a CV, without saving it |
| `/api/freelancer` | freelancers | Profile, CV, skills, jobs, education, contracts |
| `/api/associate` | companies | Profile, requests for talent, recommendations, people hired |
| `/api/associate-request` | visitors, staff | Companies apply for an account, staff review them |
| `/api/interview` | companies, freelancers | Invitations, answers, feedback, notifications |
| `/api/hiring` | companies, staff | Hire with a contract, recent hires |
| `/api/message` | companies, freelancers | Conversations and messages |
| `/api/search` | signed in | Find freelancers, companies and skills |
| `/api/admin` | staff | Accounts, approvals, recommendations, analytics, report |

Every answer has `success`. A refusal adds a `message`, and `errors` when it is about particular fields.

## Tests

```bash
npm test                # everything, needs the database
npm run test:unit       # without a database
npm run test:coverage
npm run lint
```

The API tests send real requests to a real PostgreSQL database, so they also prove that every query works. CI runs them on every push and pull request.

## Deploy

The live API runs for free on Vercel, next to a Neon database. [vercel.json](vercel.json) holds the setup: a push to `main` applies new migrations and then goes live. The settings are the ones in [.env.example](.env.example), plus `CRON_SECRET` for the nightly job and `DATABASE_URL_UNPOOLED`, which Neon provides.

Vercel ends every live connection after five minutes. The website reconnects by itself, and a video call goes on meanwhile, because its picture and sound travel directly between the two browsers.

Anywhere else, the [Dockerfile](Dockerfile) runs the same API as one ordinary server. Run `npm run migrate` before each new version.

## License

[MIT](LICENSE)
