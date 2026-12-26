// Reads public GitHub data for the profile cards and saves it to profile/data/github.json.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { photoToPicture } from './photo.mjs';

const here = new URL('.', import.meta.url);
const config = JSON.parse(await readFile(new URL('config.json', here), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN found: skipping fetch. The cards will use sample data.');
  process.exit(0);
}

const query = `
query ($login: String!, $after: String) {
  user(login: $login) {
    avatarUrl(size: 460)
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
    repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        name
        stargazerCount
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

async function gql(variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  return json.data.user;
}

let after = null;
let first = null;
const repos = [];
do {
  const user = await gql({ login: config.username, after });
  first ??= user;
  repos.push(...user.repositories.nodes);
  after = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
} while (after);

const languages = {};
for (const repo of repos) {
  for (const edge of repo.languages.edges) {
    const name = edge.node.name;
    languages[name] ??= { name, color: edge.node.color, size: 0 };
    languages[name].size += edge.size;
  }
}

// Current name and link of each project repo. GitHub redirects an old repo name
// to the new one, so a renamed repo is found and its new name is used on the card.
const projects = {};
for (const p of config.projects) {
  const path = new URL(p.link).pathname.replace(/^\/|\/$/g, '');
  try {
    const res = await fetch(`https://api.github.com/repos/${path}`, {
      headers: { Authorization: `bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'profile-cards' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const repo = await res.json();
    projects[p.link] = { name: repo.name, link: repo.html_url, language: repo.language || p.language };
    if (repo.name !== p.name) console.log(`Repo renamed: ${p.name} -> ${repo.name}`);
  } catch (err) {
    console.log(`Could not look up ${path}: ${err.message}. Keeping the name from config.json.`);
  }
}

// The picture on the header card follows the GitHub profile photo.
let picture = null;
try {
  const res = await fetch(first.avatarUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  picture = await photoToPicture(Buffer.from(await res.arrayBuffer()));
  console.log(`Profile photo: ${picture.name || 'turned into squares'}.`);
} catch (err) {
  console.log(`Could not read the profile photo: ${err.message}. Using "${config.picture}" from config.json.`);
}

const cc = first.contributionsCollection;
const data = {
  fetchedAt: new Date().toISOString(),
  stats: {
    commits: cc.totalCommitContributions + cc.restrictedContributionsCount,
    prs: first.pullRequests.totalCount,
    issues: first.issues.totalCount,
    stars: repos.reduce((sum, r) => sum + r.stargazerCount, 0),
    repos: first.repositories.totalCount,
    followers: first.followers.totalCount,
  },
  picture,
  projects,
  languages: Object.values(languages).sort((a, b) => b.size - a.size),
  calendar: {
    total: cc.contributionCalendar.totalContributions,
    days: cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays).map((d) => ({ date: d.date, count: d.contributionCount })),
  },
};

await mkdir(new URL('data/', here), { recursive: true });
await writeFile(new URL('data/github.json', here), JSON.stringify(data, null, 2));
console.log(`Saved data: ${data.stats.commits} commits, ${data.stats.repos} repos, ${data.calendar.total} contributions.`);
