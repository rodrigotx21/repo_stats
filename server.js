const express = require('express');
const fetch = require('node-fetch');
//const crypto = require('crypto');
const rateLimit = require('express-rate-limit');

const PORT = Number(process.env.PORT) || 3000;
//const API_KEY = crypto.randomBytes(32).toString("hex");
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS) || 24 * 60 * 60 * 1000; // 24 hours
const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS) || 60 * 1000;
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX) || 30;

const responseCache = new Map();

//console.log(`Your API key: ${API_KEY}`);

const app = express();

const statsRateLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

// Middleware: require X-API-Key header matching the stored key
function requireApiKey(req, res, next) {
  const provided = req.headers['x-api-key'];
  if (!provided || provided !== API_KEY) {
    return res.status(401).json({ error: 'Unauthorized: invalid or missing API key' });
  }
  next();
}

// Returns ISO date string for N months ago
function monthsAgo(n) {
  const d = new Date();
  d.setMonth(d.getMonth() - n);
  return d.toISOString().split('T')[0];
}

function cacheKey(owner, repo) {
  return `${owner.toLowerCase()}/${repo.toLowerCase()}`;
}

function getCachedResponse(key) {
  const cached = responseCache.get(key);
  if (!cached) {
    return null;
  }

  if (Date.now() > cached.expiresAt) {
    responseCache.delete(key);
    return null;
  }

  return cached.data;
}

function setCachedResponse(key, data) {
  responseCache.set(key, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

// GET /stats?owner=OWNER&repo=REPO
// Header: X-API-Key: <your-key>
app.get('/:owner/:repo', requireApiKey, statsRateLimiter, async (req, res) => {
  const { owner, repo } = req.params;
  if (!owner || !repo) {
    return res.status(400).json({ error: 'Missing required path params: owner, repo' });
  }

  const key = cacheKey(owner, repo);
  const cached = getCachedResponse(key);
  if (cached) {
    res.set('X-Cache', 'HIT');
    return res.json(cached);
  }

  const since = monthsAgo(1);
  const githubToken = process.env.GITHUB_TOKEN;
  const githubHeaders = { 'Accept': 'application/vnd.github+json' };
  if (githubToken) {
    githubHeaders['Authorization'] = `Bearer ${githubToken}`;
  }

  try {
    const [locRes, commitsRes, repoRes] = await Promise.all([
      fetch(`https://api.codetabs.com/v1/loc?github=${owner}/${repo}`),
      fetch(
        `https://api.github.com/search/commits?q=repo:${owner}/${repo}+committer-date:>=${since}&per_page=1`,
        { headers: githubHeaders }
      ),
      fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers: githubHeaders }),
    ]);

    // LOC
    let loc = null;
    if (locRes.ok) {
      const locData = await locRes.json();
      // codetabs returns an array of language entries; find the "Total" entry
      const total = Array.isArray(locData) && locData.find(e => e.language === 'Total');
      loc = total ? total.linesOfCode : null;
    }

    // Commits in the last month
    let commits = null;
    if (commitsRes.ok) {
      const commitsData = await commitsRes.json();
      commits = commitsData.total_count ?? null;
    }

    // Stars
    let stars = null;
    if (repoRes.ok) {
      const repoData = await repoRes.json();
      stars = repoData.stargazers_count ?? null;
    }

    const payload = {
      owner,
      repo,
      loc,
      commits_last_month: commits,
      stars,
      commits_since: since,
    };

    setCachedResponse(key, payload);
    res.set('X-Cache', 'MISS');
    return res.json(payload);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to fetch repository statistics' });
  }
});

app.listen(PORT, () => {
  console.log(`repo_stats server listening on port ${PORT}`);
  console.log(`Example: curl "http://localhost:${PORT}/OWNER/REPO"`);
});
