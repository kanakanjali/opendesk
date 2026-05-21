# OpenDesk — Anonymous Workplace Feedback Board

A full-stack anonymous feedback platform. Employees submit feedback and get a one-time crypto token. Managers see aggregated themes and sentiment scores — **never who said what**.

## 🏗️ Architecture

```
opendesk/
├── server/
│   ├── index.js        ← Express entry point
│   ├── routes.js       ← All API endpoints
│   ├── models.js       ← Mongoose schemas (Workspace, Feedback, ActionItem)
│   └── sentiment.js    ← Keyword-based NLP sentiment analyser
├── public/
│   ├── index.html      ← Full UI (same design, wired to API)
│   └── js/
│       ├── api.js      ← Thin HTTP client (fetch wrapper)
│       └── app.js      ← All frontend logic & rendering
├── .env.example        ← Copy to .env and fill in
└── package.json
```

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- MongoDB running locally **or** a MongoDB Atlas URI

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
# Edit .env:
#   MONGODB_URI=mongodb://localhost:27017/opendesk
#   PORT=3000
```

### 3. Run
```bash
# Development (auto-restart)
npm run dev

# Production
npm start
```

Open **http://localhost:3000**

---

## 📡 API Reference

### Workspaces
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/workspaces` | Create workspace → returns `{ code, name }` |
| `GET`  | `/api/workspaces/:code` | Check workspace exists (public) |
| `POST` | `/api/workspaces/:code/auth` | Verify manager passcode |

### Feedback
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET`  | `/api/workspaces/:code/feedback` | List feedback (filter, search, sort params) |
| `POST` | `/api/workspaces/:code/feedback` | Submit → returns one-time token |
| `DELETE` | `/api/feedback/token/:token` | User self-delete by token |
| `POST` | `/api/workspaces/:code/feedback/:id/upvote` | Toggle upvote |

### Analytics (manager)
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET`  | `/api/workspaces/:code/analytics` | Sentiment totals, category breakdown, 7-day trend, health score |

### Action Items
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET`  | `/api/workspaces/:code/actions` | List action items |
| `POST` | `/api/workspaces/:code/actions` | Create action item |
| `PATCH`| `/api/actions/:id` | Toggle done |
| `DELETE`| `/api/actions/:id` | Remove |

---

## 🔐 Anonymity Model

1. On submission, the server generates a UUID-based token (`anon_xxxxxxxxxx`) using Node's `crypto` module via the `uuid` package.
2. The **full token is returned exactly once** — at submission time. It is stored hashed-comparable in MongoDB but the API never returns it again.
3. The feedback list returns only a `tokenPrefix` (first 12 chars + `…`) for display — not traceable back to the user.
4. Managers authenticate with a passcode per workspace. In production, replace the passcode check in `/auth` with a short-lived JWT (e.g. `jsonwebtoken`) and add middleware to guard analytics routes.

## 🧠 Sentiment Engine (`server/sentiment.js`)

Pure JS keyword scorer — no external ML dependency:
- Curated positive/negative word lists
- Handles negators (`not`, `never`, `no`) and intensifiers (`very`, `extremely`)
- Returns `{ label: 'positive'|'neutral'|'negative', score: 0–100 }`
- Upgrade path: swap for `compromise`, `sentiment`, or an Anthropic Claude API call

## 🛡️ Security Features

- **Rate limiting**: 20 submissions / 15 min per IP; 10 auth attempts / 10 min
- **Helmet.js**: Sets secure HTTP headers
- **Input validation**: Length limits, enum checks, trim on all text
- **No PII stored**: No usernames, emails, or IP addresses saved
- **CORS**: Configurable for production origins

## 🔧 Production Checklist

- [ ] Set `NODE_ENV=production` in `.env`
- [ ] Use **MongoDB Atlas** and store URI in `.env`
- [ ] Add JWT auth middleware to manager routes
- [ ] Set CORS `origin` to your domain in `server/index.js`
- [ ] Add HTTPS (Nginx reverse proxy or Railway/Render)
- [ ] Consider adding `bcrypt` to hash workspace passcodes at rest

## 🌐 Deploy Options

**Railway** (easiest):
```bash
railway login && railway init && railway up
# Add MONGODB_URI env var in the Railway dashboard
```

**Render**: Connect GitHub repo, add env vars, deploy as Node service.

**Docker**:
```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
EXPOSE 3000
CMD ["node", "server/index.js"]
```
