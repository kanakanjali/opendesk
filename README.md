# OpenDesk — Anonymous Workplace Feedback Platform

> Live demo: https://opendesk-b6ot.onrender.com

A full-stack web application that lets employees submit honest, **anonymous** workplace feedback. Managers unlock an analytics dashboard — protected by JWT authentication — to review sentiment trends, category breakdowns, and action items without ever seeing who wrote what.

---

## Highlights

- **Privacy-first architecture** — full tokens returned once at submission, never again; list responses expose only a short display prefix
- **JWT-protected manager routes** — bcrypt-hashed passcodes, short-lived tokens (2 h), role-checked on every protected endpoint
- **Custom NLP sentiment engine** — keyword-based analyser with negation handling, intensity modifiers, and per-response explainability signals (`"great", "!toxic"`)
- **Paginated, indexed feedback API** — MongoDB text index for full-text search, compound indexes for common sort/filter patterns, ReDoS-safe regex escaping
- **Automated tests + CI** — Jest + Supertest integration tests (no DB required), GitHub Actions CI across Node 18 & 20
- **Live deployed** on Render with MongoDB Atlas

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, Vanilla JS |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas + Mongoose |
| Auth | bcryptjs (hashing) + jsonwebtoken (sessions) |
| Testing | Jest, Supertest |
| CI/CD | GitHub Actions |
| Hosting | Render |

---

## Project structure

```
opendesk/
├── server/
│   ├── index.js       — DB boot + server start
│   ├── app.js         — Express app factory (exported for testing)
│   ├── routes.js      — All API endpoints
│   ├── models.js      — Mongoose schemas + indexes
│   ├── sentiment.js   — NLP engine (negation, intensifiers, explainability)
│   └── auth.js        — JWT sign + verify middleware
├── public/
│   ├── index.html     — Single-page application
│   └── js/
│       ├── api.js     — HTTP client (handles JWT transparently)
│       └── app.js     — UI state + rendering
├── tests/
│   └── api.test.js    — Integration tests (mocked DB)
├── .github/
│   └── workflows/
│       └── ci.yml     — GitHub Actions pipeline
├── .env.example
└── README.md
```

---

## API reference

### Public

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/workspaces` | Create workspace |
| GET | `/api/workspaces/:code` | Get workspace info |
| POST | `/api/workspaces/:code/auth` | Authenticate → returns JWT |
| GET | `/api/workspaces/:code/feedback` | List feedback (paginated) |
| POST | `/api/workspaces/:code/feedback` | Submit anonymous feedback |
| DELETE | `/api/feedback/token/:token` | Delete own feedback by token |
| POST | `/api/workspaces/:code/feedback/:id/upvote` | Upvote feedback |

**Feedback query params:** `filter=positive\|neutral\|negative`, `search=<text>`, `sort=newest\|upvotes\|relevance`, `page=1`, `limit=20`, `includeMeta=1`

### Manager-protected (requires `Authorization: Bearer <token>`)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/workspaces/:code/analytics` | Sentiment + category analytics |
| GET | `/api/workspaces/:code/actions` | List action items |
| POST | `/api/workspaces/:code/actions` | Create action item |
| PATCH | `/api/actions/:id` | Toggle action completion |
| DELETE | `/api/actions/:id` | Delete action item |

---

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env — set MONGODB_URI and JWT_SECRET

# 3. Start the server
npm start          # production
npm run dev        # development (nodemon)

# 4. Run tests
npm test
```

Open `http://localhost:3000`

---

## Security design

- Manager passcodes stored as **bcrypt hashes** — plaintext never persists
- **JWT sessions** expire after 2 hours; role is checked on every protected endpoint
- Every manager action verifies the JWT's workspace code matches the URL — prevents cross-workspace access
- Feedback list responses **never include tokens** — only a safe `tokenPrefix` for display
- Full token returned **once** at submission time only
- Input is regex-escaped before DB search — prevents ReDoS
- MongoDB text index used for searches ≥ 3 chars (faster, safer)
- Rate limiting on submission (20/15 min) and auth (10/10 min) endpoints
- `helmet` security headers on all responses
- Request body capped at 50 KB

---

## Sentiment engine

`server/sentiment.js` implements a lightweight NLP scorer with:

- **Negation handling** — "not toxic" flips a negative word to positive
- **Intensity modifiers** — "very great" weights 2× compared to just "great"
- **Confidence score** — based on signal density; reduced for hedged statements ("sometimes", "however")
- **Explainability signals** — each response includes the matched words that drove the score (e.g. `["great", "!toxic", "-burnout"]`)

This was built from scratch rather than using a library — a deliberate choice to understand the problem space and keep the dependency footprint minimal.
