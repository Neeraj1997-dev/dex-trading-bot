# Automated Trading Platform for Delta Exchange

A trading bot for gold, Bitcoin and Ethereum on [Delta Exchange](https://docs.delta.exchange/#introduction). OpenAI suggests trades, fixed risk rules decide whether they are allowed, and a React dashboard shows what the bot is doing. Built with Python, FastAPI and MongoDB.

> Fills are simulated by default. Real orders are possible once `DELTA_LIVE_TRADING=true` and Delta API keys are set. Read [Real orders](#real-orders) before you do that.
>
> This project is not financial advice. Trading can lose money.

**Contents:** [Screenshots](#screenshots) · [Architecture](#architecture) · [Quick start](#quick-start-docker) · [Trading modes](#trading-modes) · [Real orders](#real-orders) · [Configuration](#configuration) · [Local development](#local-development) · [Deployment](#deployment-notes)

## Screenshots

These use sample data, not real trades or results. They show the new terminal design, which is on the [`ui-terminal`](https://github.com/Neeraj1997-dev/dex-trading-bot/tree/ui-terminal) branch and not yet in `main`.

### Terminal

Price chart, positions, approvals and risk limits on one screen.

![Trading terminal, dark theme](docs/screenshots/terminal.png)

<details>
<summary>Light theme</summary>

![Trading terminal, light theme](docs/screenshots/terminal-light.png)

</details>

### Pages

| Signals | Positions |
|---|---|
| ![Signals page](docs/screenshots/signals.png) | ![Positions page](docs/screenshots/positions.png) |

| Orders | History |
|---|---|
| ![Orders page](docs/screenshots/orders.png) | ![History page](docs/screenshots/history.png) |

| Markets | Chat |
|---|---|
| ![Markets page](docs/screenshots/markets.png) | ![Chat page](docs/screenshots/chat.png) |

| Settings | Sign in |
|---|---|
| ![Settings page](docs/screenshots/settings.png) | ![Sign-in page](docs/screenshots/sign-in.png) |

### Phone

| Terminal | Signals | Positions |
|---|---|---|
| ![Terminal on a phone](docs/screenshots/phone-terminal.png) | ![Signals on a phone](docs/screenshots/phone-signals.png) | ![Positions on a phone](docs/screenshots/phone-positions.png) |

## Architecture

Notes: [design summary](docs/png/README.md) and [full system design](docs/SYSTEM_DESIGN.md)

```
Market Data → Strategy / AI Analysis → Risk Engine → Trade Executor → Position Manager → Monitoring
```

| Layer | Responsibility |
|---|---|
| **Market** | Fetch prices, volume and liquidity from Delta and store history in MongoDB |
| **AI** | OpenAI structured JSON analysis (`BUY` / `SELL` / `NO_TRADE`) with Pydantic validation |
| **Agent** | Walks observe → analyze → risk → act, records the step, and never sends an order itself |
| **Risk** | Deterministic limits: size, daily loss, trades, exposure, SL/TP, slippage, liquidity, gas, confidence |
| **Executor** | Submit orders, record request/response/tx hash; duplicate-signal protection |
| **Positions** | Track entry/current/PnL/fees; auto-close on take-profit or stop-loss |
| **Circuit breaker** | Trips on volatility spikes, repeated failures, or excessive daily loss |
| **Kill switch** | Stops all trading, including automatic exits, until you reset it |
| **Chat** | Answers questions about prices, positions and the bot. It never places orders |

## Stack

- **Backend:** Python 3.12, FastAPI, Beanie/Motor (async MongoDB)
- **Database:** MongoDB 7
- **Exchange:** [Delta Exchange API](https://docs.delta.exchange/#introduction) (`DEX_PROVIDER=delta`)
- **AI:** OpenAI Chat Completions with JSON object response + schema validation
- **Frontend:** React + Vite TypeScript dashboard
- **Ops:** Docker Compose, structured JSON logs, audit trail

## Quick start (Docker)

```bash
cp .env.example .env
# Change JWT_SECRET and ADMIN_PASSWORD in .env
docker compose up -d --build
```

- Dashboard: http://localhost:3000
- API docs: http://localhost:8080/docs

Sign in with the `ADMIN_EMAIL` and `ADMIN_PASSWORD` from your `.env`, then press **Start**. The bot is stopped until you do.

You don't need any API keys to try it. Prices come from Delta's public tickers for gold (`XAUTUSD`), Bitcoin (`BTCUSD`) and Ethereum (`ETHUSD`), and fills are simulated. Without `OPENAI_API_KEY`, a simple built-in analysis is used instead of OpenAI.

## Local development

### Prerequisites

- Python 3.11+
- Node.js 20+
- MongoDB 7 (`docker run -d -p 27017:27017 mongo:7`)

### Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
cp ../.env.example ../.env
# set MONGODB_URI=mongodb://localhost:27017
uvicorn app.main:app --reload --port 8080
```

### Frontend

```bash
cd frontend
npm install
echo 'VITE_API_URL=http://localhost:8080/api/v1' > .env
npm run dev
```

### Tests

```bash
cd backend
pytest -q
```

## Trading modes

| Mode | Behavior |
|---|---|
| **PAPER** | Trades that pass the risk checks are placed automatically. This is the default |
| **MANUAL_APPROVAL** | Trades that pass the risk checks wait for you to approve them in the dashboard |
| **AUTO** | Trades that pass the risk checks are placed automatically |

The mode does not decide whether an order is real. That depends on the settings below.

## Real orders

With `DEX_PROVIDER=delta`, an order is real only when **all three** are set in `.env`:

- `DELTA_LIVE_TRADING=true`
- `DELTA_API_KEY`
- `DELTA_API_SECRET`

If any of them is missing, the fill is simulated at the live Delta price.

> **Warning:** once all three are set, orders are real in **every** mode, including `PAPER`. For simulated trading, keep `DELTA_LIVE_TRADING=false`.

Also know this before going live:

- **Exits only run while the bot is running.** Stop-loss and take-profit are checked by the bot, not placed on the exchange. Stop, pause, the kill switch and an open circuit breaker all halt them, so close open positions on Delta yourself.
- **Order size is approximate.** It is worked out from price, not from Delta's contract value, and is never below one contract. Check real sizes on the [Delta testnet](https://cdn-ind.testnet.deltaex.org) first by changing `DEX_BASE_URL`.

## WhatsApp notifications (optional)

WhatsApp alerts are **disabled by default**. To enable:

1. Create a free [CallMeBot](https://www.callmebot.com/blog/free-api-whatsapp-messages/) API key (or use Twilio / Meta).
2. Set in `.env`:

```bash
WHATSAPP_ENABLED=true
WHATSAPP_TO=your_whatsapp_number
WHATSAPP_PROVIDER=callmebot
CALLMEBOT_APIKEY=your_key_here
```

3. Restart API: `docker compose up -d --build api`
4. In the dashboard → **Settings → WhatsApp alerts → Send test**

When enabled, alerts cover bot start/stop/kill, signals, order fills/failures, position exits, and circuit breaker.

## Safety

- AI responses must pass `AiAnalysis` schema validation before risk/execution
- Risk engine independently enforces all limits
- Signal fingerprints prevent duplicate execution in the same time bucket
- Stale market data, kill switch, and circuit breaker block new entries
- The app refuses to start with `ENVIRONMENT=production` if the default `JWT_SECRET` or `ADMIN_PASSWORD` is still in use
- Audit logs redact secrets (`key`, `secret`, `password`, `private`, …)
- API secrets and private keys are never sent to the frontend or OpenAI
- Live 1inch orders are disabled in this project

## Configuration

See [`.env.example`](.env.example) for the full list. The main ones:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` / `MONGODB_DB` | MongoDB connection |
| `JWT_SECRET` | Signs logins (at least 32 characters) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | First admin account |
| `OPENAI_API_KEY` | Optional. A built-in analysis is used if unset |
| `DEX_PROVIDER` | `delta` (default) \| `paper` \| `mock` \| `oneinch` |
| `DEX_BASE_URL` | Delta API address (production or testnet) |
| `DELTA_API_KEY` / `DELTA_API_SECRET` | Needed only for real orders |
| `DELTA_LIVE_TRADING` | `false` by default. See [Real orders](#real-orders) |
| `TRADING_MODE` | `PAPER` \| `MANUAL_APPROVAL` \| `AUTO` |
| `TRADING_PAIRS` | Markets to trade, separated by commas |

- **First start only:** the admin account, trading mode, markets, risk limits and starting balance are saved to MongoDB the first time the app starts. Later changes in `.env` don't affect them. Change the mode, markets and risk limits in the dashboard under **Settings**.
- **Docker:** `docker-compose.yml` sets `MONGODB_URI`, `MONGODB_DB`, `DEX_PROVIDER`, `DEX_BASE_URL`, `TRADING_MODE`, `TRADING_PAIRS` and `CORS_ORIGINS` itself, which overrides `.env`. Edit them there.

## API documentation

See [docs/API.md](docs/API.md) and OpenAPI at `/docs`.

## Repository layout

```
backend/app/
  api/routes/        # FastAPI routes
  core/              # config, enums, logging
  db/                # MongoDB bootstrap
  models/            # Beanie documents + Pydantic schemas
  services/
    market/ ai/ risk/ executor/ position/
    dex/ engine/ agent/ circuit/ audit/ auth/
    chat/ notify/
  workers/           # APScheduler cycles
backend/tests/       # Unit and integration tests
frontend/            # React dashboard
docs/                # API docs, system design, screenshots
docker-compose.yml
```

## Deployment notes

1. Set `ENVIRONMENT=production`, and change `JWT_SECRET` and `ADMIN_PASSWORD` before the first start
2. Keep `DELTA_LIVE_TRADING=false` until simulated results look sane
3. Store `OPENAI_API_KEY`, `DELTA_API_KEY` and `DELTA_API_SECRET` in a secrets manager
4. Put TLS termination in front of the API
5. Restrict MongoDB network access
6. Monitor audit logs and circuit-breaker events

## License

Apache License 2.0. See [LICENSE](LICENSE).
