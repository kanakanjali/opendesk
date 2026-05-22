# OpenDesk — Anonymous Workplace Feedback Board

🚀 Live Demo: https://opendesk-b6ot.onrender.com/

A full-stack anonymous workplace feedback platform that allows employees to share honest feedback without revealing their identity. Managers can view sentiment trends, analytics, and actionable insights while maintaining complete anonymity.

---

## ✨ Features

- Create and manage workspaces
- Anonymous feedback submission
- Workspace access using unique codes
- Sentiment analysis (Positive, Neutral, Negative)
- Search, filter, and sort feedback
- Upvote valuable feedback
- Action item management
- Analytics dashboard
- MongoDB Atlas cloud database integration
- Fully deployed on Render

---

## 🛠️ Tech Stack

### Frontend
- HTML5
- CSS3
- JavaScript (Vanilla JS)

### Backend
- Node.js
- Express.js

### Database
- MongoDB Atlas
- Mongoose

### Deployment
- GitHub
- Render

---

## 🏗️ Project Structure

```
opendesk/
├── server/
│   ├── index.js
│   ├── routes.js
│   ├── models.js
│   └── sentiment.js
├── public/
│   ├── index.html
│   └── js/
│       ├── api.js
│       └── app.js
├── .env.example
├── package.json
└── README.md
```

---

## 🚀 Quick Start

### Prerequisites

- Node.js 18+
- MongoDB Atlas account or local MongoDB installation

### Install Dependencies

```bash
npm install
```

### Configure Environment Variables

Create a `.env` file:

```env
MONGODB_URI=your_mongodb_connection_string
PORT=3000
NODE_ENV=development
```

### Run Locally

Development mode:

```bash
npm run dev
```

Production mode:

```bash
npm start
```

Open:

```
http://localhost:3000
```

---

## 📡 API Endpoints

### Workspaces

| Method | Endpoint | Description |
|----------|----------|----------|
| POST | `/api/workspaces` | Create workspace |
| GET | `/api/workspaces/:code` | Get workspace |
| POST | `/api/workspaces/:code/auth` | Authenticate manager |

### Feedback

| Method | Endpoint | Description |
|----------|----------|----------|
| GET | `/api/workspaces/:code/feedback` | Get feedback |
| POST | `/api/workspaces/:code/feedback` | Submit feedback |
| DELETE | `/api/feedback/token/:token` | Delete feedback |
| POST | `/api/workspaces/:code/feedback/:id/upvote` | Upvote feedback |

### Analytics

| Method | Endpoint | Description |
|----------|----------|----------|
| GET | `/api/workspaces/:code/analytics` | Workspace analytics |

### Action Items

| Method | Endpoint | Description |
|----------|----------|----------|
| GET | `/api/workspaces/:code/actions` | List action items |
| POST | `/api/workspaces/:code/actions` | Create action item |
| PATCH | `/api/actions/:id` | Toggle completion |
| DELETE | `/api/actions/:id` | Delete action item |

---

## 🔐 Privacy & Security

- Anonymous feedback submissions
- No usernames or emails stored
- Helmet.js security headers
- Express rate limiting
- Input validation and sanitization
- MongoDB Atlas secure cloud database
- CORS support

---

## 🧠 Sentiment Analysis

The application includes a lightweight keyword-based sentiment engine that:

- Detects positive, neutral, and negative feedback
- Handles negation words
- Supports intensity modifiers
- Generates sentiment labels automatically

---

## 📊 Analytics Dashboard

Managers can view:

- Total feedback count
- Positive, neutral, and negative sentiment distribution
- Category breakdown
- Weekly feedback trends
- Workspace health score
- Open action items

---

## 🌐 Deployment

The application is deployed using:

- Render (Hosting)
- MongoDB Atlas (Database)
- GitHub (Version Control)

Live Demo:

https://opendesk-b6ot.onrender.com/

---

## 🔧 Current Status

- [x] MongoDB Atlas connected
- [x] Render deployment completed
- [x] Anonymous feedback system working
- [x] Analytics dashboard implemented
- [x] Workspace management implemented
- [x] Production environment configured

 
---

## 👩‍💻 Author

Built as a full-stack web development project using Node.js, Express.js, MongoDB Atlas, and Render deployment.
