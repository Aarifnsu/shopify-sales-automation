# Shopify Sales Automation

Local dashboard for Shopify sales and Meta (Facebook) ad data for three stores:
Beauty Thai, Style Maniacs, Maniacs Man.

- Read-only. It never changes orders, products, campaigns or budgets.
- Runs only on your own PC, at `http://127.0.0.1:5000`.
- Tokens are never stored in this repository.

## Run it on Windows

Double-click one of these files:

| File | What it does |
|---|---|
| `start_with_data.bat` | Live mode. Reads real data from Shopify and Meta. |
| `start_without_data.bat` | Demo mode. Shows fake sample data, no API calls. |

The first run installs Python packages into `.venv`. This needs Python 3 on your PC
(install it from python.org and tick "Add python.exe to PATH").

## Enter tokens (Settings page)

1. Open the dashboard and click **সেটিংস**.
2. **Meta token** (one for all stores): paste it, click **সেভ**.
3. For each store:
   - Shopify: domain and Admin API token, then **সেভ**, then **টেস্ট**.
   - Meta: ad account ID (`act_...`), then **সেভ**, then **টেস্ট**.
4. Each store has on/off switches for Shopify and Meta.

Tokens are saved to `data/secrets.json` on your PC. The browser only sees the last
4 characters. The **টেস্ট** button shows green when the connection works and red with
the reason when it does not.

If a token stops working later, the home page shows a red notice naming the store
and the connection. Fix the token in Settings and test again; the notice clears when
the test passes.

## Files

- `backend/` - Flask server: Shopify and Meta clients, token storage, status.
- `frontend/` - home page and settings page (HTML, CSS, JS).
- `.env.example` - optional defaults (domains are pre-filled). Copy to `.env` if you
  prefer to put tokens there instead of the Settings page.
- `data/` - created at runtime. Holds tokens and status. Never commit it.

## Safety

- Only read-only API calls are made (Shopify orders and shop info; Meta insights and account info).
- The server listens on `127.0.0.1` only, so other devices on your network cannot reach it.
- `.env`, `data/` and `.venv/` are in `.gitignore`.
