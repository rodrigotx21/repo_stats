const express = require('express');
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEY_FILE = path.join(__dirname, '.key');
const PORT = process.env.PORT || 3000;

// Generate or load the API key
function getApiKey() {
  if (fs.existsSync(KEY_FILE)) {
    const key = fs.readFileSync(KEY_FILE, 'utf8').trim();
    console.log(`Loaded existing API key from ${KEY_FILE}`);
    return key;
  }
  const key = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(KEY_FILE, key, 'utf8');
  console.log(`Generated new API key and saved to ${KEY_FILE}`);
  return key;
}

const API_KEY = getApiKey();
console.log(`Your API key: ${API_KEY}`);

const app = express();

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

// GET /stats?owner=OWNER&repo=REPO
// Header: X-API-Key: <your-key>
app.get('/stats', requireApiKey, async (req, res) => {
  const { owner, repo } = req.query;
  if (!owner || !repo) {
    return res.status(400).json({ error: 'Missing required query params: owner, repo' });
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

    return res.json({
      owner,
      repo,
      loc,
      commits_last_month: commits,
      stars,
      commits_since: since,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to fetch repository statistics' });
  }
});

app.listen(PORT, () => {
  console.log(`repo_stats server listening on port ${PORT}`);
  console.log(`Example: curl -H "X-API-Key: ${API_KEY}" "http://localhost:${PORT}/stats?owner=OWNER&repo=REPO"`);
});
