# FitAI — Backend (Express + MongoDB)

## Setup

```bash
cp .env.example .env
npm install
npm run dev
```

Health checks:

- `GET /health` — process up
- `GET /api/v1/ready` — DB + AI config flags (AI is optional)

## Env

See `.env.example` for `PORT`, `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, etc.

Do not commit `.env`.
# HealthApp_BaCKEND
