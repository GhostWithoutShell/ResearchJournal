/**
 * Compute embeddings for paper titles and idea titles → vocabulary-papers.json
 *
 * Prerequisites: Run fetch-paper-titles.mjs first to get paper-titles.json.
 *
 * Usage: node plugins/paper-vocabulary/generate-vocabulary.mjs
 *
 * Output: src/data/vocabulary-papers.json (same ConceptEntry format as vocabulary.json)
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { pipeline } from '@huggingface/transformers';

const __dirname = dirname(fileURLToPath(import.meta.url));
const paperTitlesPath = join(__dirname, 'paper-titles.json');
const ideasPath = join(__dirname, '..', '..', 'src', 'data', 'ideas.json');
const outputPath = join(__dirname, '..', '..', 'src', 'data', 'vocabulary-papers.json');

async function main() {
  // Load paper titles
  let paperTitles = [];
  if (existsSync(paperTitlesPath)) {
    const raw = JSON.parse(readFileSync(paperTitlesPath, 'utf-8'));
    paperTitles = raw.map(entry => ({ term: entry.title, source: 'paper' }));
    console.log(`Loaded ${paperTitles.length} paper titles`);
  } else {
    console.error('No paper-titles.json found. Run fetch-paper-titles.mjs first.');
    process.exit(1);
  }

  // Load idea titles
  let ideaTitles = [];
  if (existsSync(ideasPath)) {
    const ideas = JSON.parse(readFileSync(ideasPath, 'utf-8'));
    ideaTitles = ideas
      .filter(idea => idea.title && idea.title.trim())
      .map(idea => ({ term: idea.title.trim(), source: 'ideas' }));
    console.log(`Loaded ${ideaTitles.length} idea titles`);
  }

  // Deduplicate by lowercase term
  const seen = new Set();
  const allTerms = [];
  for (const entry of [...paperTitles, ...ideaTitles]) {
    const key = entry.term.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      allTerms.push(entry);
    }
  }

  console.log(`Total unique terms: ${allTerms.length}`);

  console.log('Loading model (Xenova/paraphrase-multilingual-MiniLM-L12-v2)...');
  const extractor = await pipeline('feature-extraction', 'Xenova/paraphrase-multilingual-MiniLM-L12-v2');

  const vocabulary = [];
  const batchSize = 32;

  for (let i = 0; i < allTerms.length; i += batchSize) {
    const batch = allTerms.slice(i, i + batchSize);
    const texts = batch.map(entry => entry.term);

    const outputs = await extractor(texts, { pooling: 'mean', normalize: true });

    for (let j = 0; j < batch.length; j++) {
      const embedding = Array.from(outputs[j].data);
      const rounded = embedding.map(v => parseFloat(v.toFixed(6)));
      vocabulary.push({ term: batch[j].term, embedding: rounded, source: batch[j].source });
    }

    const done = Math.min(i + batchSize, allTerms.length);
    process.stdout.write(`\r  ${done}/${allTerms.length} terms processed`);
  }

  console.log('\nWriting vocabulary-papers.json...');
  writeFileSync(outputPath, JSON.stringify(vocabulary, null, 2) + '\n');
  console.log(`Done. ${vocabulary.length} terms with embeddings saved to src/data/vocabulary-papers.json`);
}

main().catch(console.error);
