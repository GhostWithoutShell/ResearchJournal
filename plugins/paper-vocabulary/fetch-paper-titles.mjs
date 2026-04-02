/**
 * Fetch paper titles from Semantic Scholar API.
 *
 * Usage:
 *   node plugins/paper-vocabulary/fetch-paper-titles.mjs "machine learning" "evolutionary algorithms"
 *   node plugins/paper-vocabulary/fetch-paper-titles.mjs "deep learning" --limit 5000
 *
 * Output: plugins/paper-vocabulary/paper-titles.json
 */

import { writeFileSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outputPath = join(__dirname, 'paper-titles.json');

function parseArgs(argv) {
  const queries = [];
  let limit = 5000;
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--limit') {
      limit = parseInt(argv[++i], 10);
    } else if (!argv[i].startsWith('--')) {
      queries.push(argv[i]);
    }
  }
  if (queries.length === 0) {
    console.error('Usage: node plugins/paper-vocabulary/fetch-paper-titles.mjs <query1> [query2 ...] [--limit 5000]');
    console.error('Example: node plugins/paper-vocabulary/fetch-paper-titles.mjs "machine learning" "audio processing"');
    process.exit(1);
  }
  return { queries, limit };
}

async function fetchSemanticScholar(query, limit) {
  const titles = [];
  const batchSize = 100;
  const perQuery = Math.min(limit, 9999);
  let offset = 0;

  while (offset < perQuery) {
    const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${batchSize}&offset=${offset}&fields=title`;

    const resp = await fetch(url);
    if (!resp.ok) {
      if (resp.status === 429) {
        console.log('  Rate limited, waiting 3s...');
        await new Promise(r => setTimeout(r, 3000));
        continue;
      }
      console.warn(`  API error: ${resp.status} at offset ${offset}`);
      break;
    }

    const data = await resp.json();
    const papers = data.data || [];
    if (papers.length === 0) break;

    for (const paper of papers) {
      if (paper.title && paper.title.trim()) {
        titles.push(paper.title.trim());
      }
    }

    offset += batchSize;
    const total = data.total || '?';
    process.stdout.write(`\r  "${query}": ${titles.length} titles (${total} available)`);

    // Respect rate limits: 1 req/sec for search endpoint
    await new Promise(r => setTimeout(r, 1100));
  }

  console.log();
  return titles;
}

async function main() {
  const { queries, limit } = parseArgs(process.argv);
  const perQuery = Math.ceil(limit / queries.length);

  console.log('Fetching paper titles from Semantic Scholar');
  console.log(`Queries: ${queries.join(', ')}`);
  console.log(`Target: ~${limit} titles (~${perQuery} per query)\n`);

  const allTitles = new Set();

  // Load existing if present (incremental fetching)
  if (existsSync(outputPath)) {
    const existing = JSON.parse(readFileSync(outputPath, 'utf-8'));
    for (const entry of existing) {
      allTitles.add(entry.title);
    }
    console.log(`Loaded ${allTitles.size} existing titles\n`);
  }

  for (const query of queries) {
    console.log(`Fetching: "${query}"...`);
    const titles = await fetchSemanticScholar(query, perQuery);
    for (const t of titles) {
      allTitles.add(t);
    }
  }

  const output = Array.from(allTitles).map(title => ({ title }));

  writeFileSync(outputPath, JSON.stringify(output, null, 2) + '\n');
  console.log(`\nDone. ${output.length} unique titles saved to plugins/paper-vocabulary/paper-titles.json`);
}

main().catch(console.error);
