# repo_stats

A lightweight Express API that returns GitHub repository statistics — lines of code, recent commits, and star count — protected by a generated API key.

---

## Features

- **Auto-generates** a UUID API key on first run and saves it to a `.key` file. Subsequent runs reuse the same key.
- **`GET /stats`** endpoint returns:
  - `loc` — total lines of code (via [codetabs](https://api.codetabs.com))
  - `commits_last_month` — number of commits in the past 30 days (via GitHub Search API)
  - `stars` — repository star count (via GitHub REST API)
- Optionally accepts a `GITHUB_TOKEN` environment variable to increase GitHub API rate limits.

---

## Requirements

- [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/) **or** Node.js 18+

---

## Quick Start with Docker Compose

```bash
# Clone the repo
git clone https://github.com/rodrigotx21/repo_stats.git
cd repo_stats

# (Optional) Set your GitHub personal access token to avoid rate limiting
# Edit docker-compose.yml and uncomment: GITHUB_TOKEN=your_token_here

# Build and start the service
docker compose up -d --build
```

On first run the container creates a `.key` file in the project directory. Retrieve your key:

```bash
cat .key
```

---

## Usage

### Query the endpoint

```
GET http://localhost:3000/stats?owner=OWNER&repo=REPO
```

**Required header:** `X-API-Key: <your-api-key>`

### Example with curl

```bash
API_KEY=$(cat .key)

curl -H "X-API-Key: $API_KEY" \
  "http://localhost:3000/stats?owner=microsoft&repo=vscode"
```

### Example response

```json
{
  "owner": "microsoft",
  "repo": "vscode",
  "loc": 1234567,
  "commits_last_month": 312,
  "stars": 158000,
  "commits_since": "2026-01-23"
}
```

---

## Running without Docker

```bash
npm install
node server.js
```

Set `PORT` or `GITHUB_TOKEN` via environment variables as needed:

```bash
PORT=4000 GITHUB_TOKEN=ghp_xxx node server.js
```

---

## Using in Notion

You can embed live repo stats inside a Notion page using a Notion database formula or the **Embed** / **Synced block** feature together with an HTTP widget service. The recommended approach is to use **Make (Integromat)** or **Zapier** to call this API and push data into a Notion database automatically.

### Step-by-step (Make / Zapier)

1. **Deploy** this service on a public server (e.g. a VPS, Railway, Render, or Fly.io) so it has a public URL.
2. **Copy your API key** from the `.key` file.
3. In **Make** (or Zapier), create a scheduled workflow:
   - **HTTP module → Make a request**
     - URL: `https://your-domain.com/stats?owner=OWNER&repo=REPO`
     - Method: `GET`
     - Headers: `X-API-Key: <your-key>`
   - **Notion module → Update a database item** (map `loc`, `commits_last_month`, `stars` to Notion properties).
4. Run the workflow on a schedule (e.g. daily).

### Using Notion's `/embed` block directly

If you prefer a no-code approach, tools like [Apipheny](https://apipheny.io) or [Notion Automations](https://notion.so/integrations) can poll an API and write results into Notion. Point them at:

```
https://your-domain.com/stats?owner=OWNER&repo=REPO
```

with the header `X-API-Key: <your-key>`.

---

## Environment Variables

| Variable       | Default | Description                                            |
|----------------|---------|--------------------------------------------------------|
| `PORT`         | `3000`  | Port the server listens on                             |
| `GITHUB_TOKEN` | —       | GitHub personal access token (increases rate limits)   |

---

## Security

- The `.key` file is **excluded from version control** via `.gitignore`. Keep it secret.
- All requests without a valid `X-API-Key` header receive a `401 Unauthorized` response.
- Set `GITHUB_TOKEN` to avoid hitting GitHub's unauthenticated rate limit (60 req/hour).
