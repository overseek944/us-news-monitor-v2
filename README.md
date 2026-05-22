# US News Monitor v2 — Production-grade local server

React 19 + Hono + SQLite + Drizzle, fully local. No paid services, no cloud, no API keys.
AI thesis-scoring runs through your local `claude` CLI (Claude Code).

## Run

```bash
cd us-news-monitor-v2
npm install                  # installs root + workspaces (api + web)
npm run dev                  # starts api on :3001 and web on :5173 concurrently
```

Open <http://localhost:5173>.

## Stack

| Layer | Tech |
| --- | --- |
| Frontend | React 19 + Vite + TypeScript + Tailwind v4 + TanStack Query + React Router |
| Backend | Hono on Node + Drizzle ORM + better-sqlite3 |
| Real-time | Server-Sent Events |
| Scheduler | In-process setInterval |
| AI | `claude -p` subprocess (no API key needed) |
| Storage | SQLite single file at `data/monitor.db` |

## Scope of this scaffold

This is the first migration commit. Currently ported:

- ✅ Full monorepo + dev tooling (Vite proxy → Hono API)
- ✅ Drizzle schema + idempotent SQLite bootstrap
- ✅ Watchlist CRUD via REST + SSE notifications
- ✅ SEC EDGAR source (atom feed → DB)
- ✅ Ticker → CIK lookup against SEC's official mapping
- ✅ Claude CLI thesis-scoring with concurrency cap
- ✅ React UI: sidebar watchlist + filterable feed + sources page
- ✅ Purist mode default (after-add-only filter)
- ✅ Live SSE updates (no more 30s polling for fresh items)

Still to port from the Python POC:

- ⏳ Yahoo Finance, Google News, Reddit, HN, OpenInsider, Stocktwits, Press Wires sources
- ⏳ Custom RSS source
- ⏳ Custom IMAP source
- ⏳ /sources page Add forms wired up
- ⏳ Alerts (push when relevance ≥ N → webhook / Telegram / email)
- ⏳ Per-ticker detail page with charts
- ⏳ Full-text search
- ⏳ Production deployment (Docker Compose)

## Directory

```
us-news-monitor-v2/
├── package.json            # workspaces root
├── data/                   # SQLite + SEC ticker cache
├── api/                    # Hono backend
│   ├── src/
│   │   ├── index.ts        # Hono app + routing
│   │   ├── scheduler.ts    # 5-min poll loop
│   │   ├── ingest.ts       # fan-out per ticker, dedupe, persist
│   │   ├── db/
│   │   │   ├── schema.ts   # Drizzle schema
│   │   │   └── client.ts   # DB + ensureSchema bootstrap
│   │   ├── sources/
│   │   │   ├── base.ts     # Source interface
│   │   │   ├── sec-edgar.ts
│   │   │   └── registry.ts
│   │   ├── ai/analyst.ts   # spawn `claude -p`
│   │   ├── lib/
│   │   │   ├── ticker-lookup.ts
│   │   │   └── event-bus.ts
│   │   └── routes/
│   │       ├── tickers.ts  /api/tickers
│   │       ├── feed.ts     /api/feed
│   │       ├── stats.ts    /api/stats
│   │       ├── events.ts   /api/events (SSE)
│   │       └── poll.ts     /api/poll
└── web/                    # React frontend
    ├── vite.config.ts      # proxies /api to :3001
    ├── src/
    │   ├── App.tsx         # shell + nav
    │   ├── routes/
    │   │   ├── Dashboard.tsx
    │   │   └── Sources.tsx
    │   ├── components/
    │   │   ├── Sidebar.tsx
    │   │   ├── FeedCard.tsx
    │   │   └── Filters.tsx
    │   ├── hooks/useSSE.ts
    │   └── lib/{api,utils,types}.ts
```

## Configuration

`api/` reads these env vars:

| Var | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | Hono server port |
| `POLL_INTERVAL_SECONDS` | `300` | Poll cadence per cycle |
| `SEC_USER_AGENT` | `"US News Monitor contact@example.com"` | SEC requires this header |

Set them in `api/.env` (not yet wired — for now, env vars passed via shell or your process manager).

## Production notes

- **Auth**: none, designed for localhost. If you expose this beyond your machine, gate it with Cloudflare Tunnel + Access, or a reverse proxy with basic auth.
- **Backups**: copy `data/monitor.db` periodically. SQLite WAL mode is enabled so live copies are safe.
- **Updating ticker→CIK map**: delete `data/sec_tickers.json` to force a refresh.
- **AI cost**: each scored article calls `claude -p` with Haiku (~$0.005 in cached system context per call). Capped to 12 newest items per ticker per poll cycle.
