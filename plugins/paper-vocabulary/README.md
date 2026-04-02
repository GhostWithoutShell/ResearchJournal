# Paper Vocabulary Plugin

Optional plugin that fetches paper titles from Semantic Scholar and generates a vocabulary file for the Genetics Lab.

## Usage

### 1. Fetch paper titles

```bash
node plugins/paper-vocabulary/fetch-paper-titles.mjs "machine learning" "audio processing" "evolutionary algorithms" --limit 5000
```

Saves to `plugins/paper-vocabulary/paper-titles.json` (cached locally, re-fetchable).

### 2. Generate vocabulary embeddings

```bash
node plugins/paper-vocabulary/generate-vocabulary.mjs
```

Reads paper titles + idea titles from `src/data/ideas.json`, computes embeddings, writes to `src/data/vocabulary-papers.json`.

### 3. Use in the Genetics Lab

After generating `vocabulary-papers.json`, the "Papers" toggle in the Lab UI becomes active. Select it before breeding to use paper titles as the vocabulary for decoded concepts.

## API

Uses [Semantic Scholar Academic Graph API](https://api.semanticscholar.org/) — free, no API key required. Rate limit: 100 req/sec (we use 1 req/sec for search).
