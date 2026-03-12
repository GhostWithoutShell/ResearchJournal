# Paper Titles as Vocabulary — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace dictionary-terms vocabulary with real paper titles from Semantic Scholar + idea titles from the user's library, and add optional LLM-powered naming via DeepSeek.

**Architecture:** New fetch script pulls paper titles from Semantic Scholar API by user-provided queries. Existing `generate-vocabulary-embeddings.mjs` is rewritten to read paper-titles.json + idea titles instead of dictionary-terms.json. `ConceptEntrySchema` gets a new `source` variant. `generateOffspringText` gets a mechanical mode (default) and an LLM mode (DeepSeek via OpenAI-compatible API). UI adds a toggle for naming mode.

**Tech Stack:** Semantic Scholar REST API (free, no key), Transformers.js for embeddings, DeepSeek API (OpenAI-compatible, optional), existing React/Astro stack.

---

## File Map

| File | Action | Responsibility |
|------|--------|---------------|
| `scripts/fetch-paper-titles.mjs` | Create | Fetch paper titles from Semantic Scholar API |
| `src/data/paper-titles.json` | Create (generated) | Raw paper titles store |
| `scripts/generate-vocabulary-embeddings.mjs` | Rewrite | Read paper-titles.json + idea titles, compute embeddings |
| `src/lib/schemas.ts` | Modify | Replace ConceptEntry source enum with `['ideas', 'paper']` |
| `src/lib/concept-vocabulary.ts` | Modify | Update `generateOffspringText` (mechanical), add `generateOffspringTextLLM` |
| `src/components/react/LabPage.tsx` | Modify | Add naming mode toggle, wire LLM naming |
| `src/components/react/LabOffspringCard.tsx` | Modify | Display decoded concepts with truncation for long titles |

---

### Task 1: Create fetch-paper-titles script

**Files:**
- Create: `scripts/fetch-paper-titles.mjs`

- [ ] **Step 1: Create the script**

```javascript
/**
 * Fetch paper titles from Semantic Scholar API.
 *
 * Usage:
 *   node scripts/fetch-paper-titles.mjs "machine learning" "evolutionary algorithms"
 *   node scripts/fetch-paper-titles.mjs "robotics" --limit 1000
 *   node scripts/fetch-paper-titles.mjs "deep learning" --limit 5000
 */

import { writeFileSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outputPath = join(__dirname, '..', 'src', 'data', 'paper-titles.json');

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
    console.error('Usage: node scripts/fetch-paper-titles.mjs <query1> [query2 ...] [--limit 5000]');
    console.error('Example: node scripts/fetch-paper-titles.mjs "machine learning" "evolutionary algorithms"');
    process.exit(1);
  }
  return { queries, limit };
}

async function fetchSemanticScholar(query, limit) {
  const titles = [];
  const batchSize = 100; // API max per request
  const perQuery = Math.min(limit, 9999); // API hard limit: offset + limit <= 9999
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

  console.log(`Fetching paper titles from Semantic Scholar`);
  console.log(`Queries: ${queries.join(', ')}`);
  console.log(`Target: ~${limit} titles (~${perQuery} per query)\n`);

  const allTitles = new Set();

  // Load existing if present (for incremental fetching)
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
  console.log(`\nDone. ${output.length} unique titles saved to src/data/paper-titles.json`);
}

main().catch(console.error);
```

- [ ] **Step 2: Test the script with a small limit**

Run: `node scripts/fetch-paper-titles.mjs "machine learning" --limit 10`
Expected: Creates `src/data/paper-titles.json` with ~10 entries, each having `{title}`.

- [ ] **Step 3: Commit**

```bash
git add scripts/fetch-paper-titles.mjs
git commit -m "feat: add script to fetch paper titles from Semantic Scholar"
```

---

### Task 2: Rewrite generate-vocabulary-embeddings to use paper titles + idea titles

**Files:**
- Modify: `scripts/generate-vocabulary-embeddings.mjs`

- [ ] **Step 1: Rewrite the script**

Replace the entire contents of `scripts/generate-vocabulary-embeddings.mjs` with:

```javascript
/**
 * Pre-compute embeddings for the vocabulary using paraphrase-multilingual-MiniLM-L12-v2.
 * Vocabulary sources:
 *   1. Paper titles from src/data/paper-titles.json (fetched by fetch-paper-titles.mjs)
 *   2. Idea titles from src/data/ideas.json (user's own ideas)
 *
 * Usage: node scripts/generate-vocabulary-embeddings.mjs
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { pipeline } from '@huggingface/transformers';

const __dirname = dirname(fileURLToPath(import.meta.url));
const paperTitlesPath = join(__dirname, '..', 'src', 'data', 'paper-titles.json');
const ideasPath = join(__dirname, '..', 'src', 'data', 'ideas.json');
const outputPath = join(__dirname, '..', 'src', 'data', 'vocabulary.json');

async function main() {
  // Load paper titles
  let paperTitles = [];
  if (existsSync(paperTitlesPath)) {
    const raw = JSON.parse(readFileSync(paperTitlesPath, 'utf-8'));
    paperTitles = raw.map(entry => ({ term: entry.title, source: 'paper' }));
    console.log(`Loaded ${paperTitles.length} paper titles`);
  } else {
    console.log('No paper-titles.json found. Run fetch-paper-titles.mjs first.');
    console.log('Continuing with idea titles only...');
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

  if (allTerms.length === 0) {
    console.log('No terms to process. Exiting.');
    process.exit(0);
  }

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

  console.log('\nWriting vocabulary.json...');
  writeFileSync(outputPath, JSON.stringify(vocabulary, null, 2) + '\n');
  console.log(`Done. ${vocabulary.length} terms with embeddings saved.`);
}

main().catch(console.error);
```

- [ ] **Step 2: Verify it runs with current data**

Run: `node scripts/generate-vocabulary-embeddings.mjs`
Expected: Reads paper-titles.json (if exists) + ideas.json, writes vocabulary.json.

- [ ] **Step 3: Commit**

```bash
git add scripts/generate-vocabulary-embeddings.mjs
git commit -m "refactor: rewrite vocabulary embeddings script to use paper titles + idea titles"
```

---

### Task 3: Update ConceptEntry schema

**Files:**
- Modify: `src/lib/schemas.ts:71-77`

- [ ] **Step 1: Replace source enum — remove dead 'dictionary' and 'web' values**

In `src/lib/schemas.ts`, update the `ConceptEntrySchema`:

```typescript
export const ConceptEntrySchema = z.object({
  term: z.string(),
  embedding: z.array(z.number()).length(384),
  source: z.enum(['ideas', 'paper']),
});
```

- [ ] **Step 2: Build to verify**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/schemas.ts
git commit -m "feat: add 'paper' source to ConceptEntry schema"
```

---

### Task 4: Update generateOffspringText for mechanical mode

**Files:**
- Modify: `src/lib/concept-vocabulary.ts:104-147`

- [ ] **Step 1: Replace generateOffspringText**

Replace the existing `generateOffspringText` function (and `pickDistinctive` + `titleCase` helpers above it) with:

```typescript
/**
 * Generate a suggested title and description for an offspring (mechanical mode).
 * Uses parent titles as the name basis, decoded concepts as context.
 */
export function generateOffspringText(
  concepts: string[],
  parentA?: { title: string; description: string },
  parentB?: { title: string; description: string },
): { title: string; description: string } {
  // Title: "Parent A × Parent B"
  let title: string;
  if (parentA && parentB) {
    title = `${parentA.title} × ${parentB.title}`;
  } else if (parentA) {
    title = `Mutation of ${parentA.title}`;
  } else {
    title = 'Untitled Offspring';
  }

  // Description: related papers/concepts
  const parts: string[] = [];

  if (parentA && parentB) {
    parts.push(`Hybrid of "${parentA.title}" and "${parentB.title}".`);
  }

  if (concepts.length > 0) {
    // Truncate long paper titles for display
    const truncated = concepts.slice(0, 5).map(c =>
      c.length > 80 ? c.slice(0, 77) + '...' : c
    );
    parts.push(`Related: ${truncated.join('; ')}.`);
  }

  return { title, description: parts.join(' ') };
}
```

Note: `titleCase` and `pickDistinctive` helpers are no longer needed — remove them.

- [ ] **Step 2: Build to verify**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/concept-vocabulary.ts
git commit -m "refactor: update generateOffspringText for paper-title vocabulary"
```

---

### Task 5: Add LLM naming function

**Files:**
- Modify: `src/lib/concept-vocabulary.ts`

- [ ] **Step 1: Add generateOffspringTextLLM function**

Add after `generateOffspringText`:

```typescript
/**
 * Generate offspring title and description using an LLM (DeepSeek via OpenAI-compatible API).
 * Falls back to mechanical mode if API call fails.
 */
export async function generateOffspringTextLLM(
  concepts: string[],
  parentA?: { title: string; description: string },
  parentB?: { title: string; description: string },
  apiKey?: string,
): Promise<{ title: string; description: string }> {
  if (!apiKey) {
    return generateOffspringText(concepts, parentA, parentB);
  }

  const relatedPapers = concepts.slice(0, 5).join('\n- ');

  const prompt = `You are a research idea generator. Given two parent research ideas and related papers, generate a novel research idea that combines them.

Parent A: "${parentA?.title || 'Unknown'}"
${parentA?.description ? `Description: ${parentA.description}` : ''}

Parent B: "${parentB?.title || 'Unknown'}"
${parentB?.description ? `Description: ${parentB.description}` : ''}

Related papers:
- ${relatedPapers}

Generate a concise research idea. Respond in JSON format:
{"title": "short title (5-10 words)", "description": "one paragraph description of the idea"}`;

  try {
    const resp = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.8,
        max_tokens: 300,
        response_format: { type: 'json_object' },
      }),
    });

    if (!resp.ok) {
      console.warn(`DeepSeek API error: ${resp.status}`);
      return generateOffspringText(concepts, parentA, parentB);
    }

    const data = await resp.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      return generateOffspringText(concepts, parentA, parentB);
    }

    const parsed = JSON.parse(content);
    return {
      title: parsed.title || generateOffspringText(concepts, parentA, parentB).title,
      description: parsed.description || '',
    };
  } catch (err) {
    console.warn('LLM naming failed, using mechanical mode:', err);
    return generateOffspringText(concepts, parentA, parentB);
  }
}
```

- [ ] **Step 2: Export the new function**

Verify the function is exported (it uses `export async function` so it is).

- [ ] **Step 3: Build to verify**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/concept-vocabulary.ts
git commit -m "feat: add LLM-powered offspring naming via DeepSeek API"
```

---

### Task 6: Wire up UI — naming mode toggle and LLM integration

**Files:**
- Modify: `src/components/react/LabPage.tsx`

- [ ] **Step 1: Add imports and state**

In `LabPage.tsx`, update the import from concept-vocabulary:

```typescript
import { loadVocabulary, decodeConcepts, generateOffspringText, generateOffspringTextLLM } from '../../lib/concept-vocabulary';
```

Add state variables after existing state declarations (after line 31):

```typescript
const [namingMode, setNamingMode] = useState<'mechanical' | 'llm'>('mechanical');
const [apiKey, setApiKey] = useState(() => {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('deepseek-api-key') || '';
  }
  return '';
});
```

- [ ] **Step 2: Update handleBreed to support LLM naming**

Replace the `handleBreed` function with:

```typescript
const handleBreed = () => {
  if (!parentA || !parentB) return;
  setBreeding(true);

  setTimeout(async () => {
    const vocab = loadVocabulary(vocabulary);
    const results = generateOffspring(parentA.embedding, parentB.embedding, {
      count,
      baseWeights: weights,
      mutationStrength,
    });

    const now = new Date().toISOString();

    // Decode concepts for all offspring (sync)
    const decoded = results.map(r => decodeConcepts(r.embedding, vocab));

    // Generate names — parallel for LLM, sync for mechanical
    let texts: { title: string; description: string }[];
    if (namingMode === 'llm' && apiKey) {
      texts = await Promise.all(
        decoded.map(concepts => generateOffspringTextLLM(concepts, parentA, parentB, apiKey))
      );
    } else {
      texts = decoded.map(concepts => generateOffspringText(concepts, parentA, parentB));
    }

    const batch: LabOffspring[] = results.map((r, i) => ({
      id: `offspring-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${i}`,
      parentA: parentA.id,
      parentB: parentB.id,
      embedding: r.embedding,
      decodedConcepts: decoded[i],
      suggestedTitle: texts[i].title,
      suggestedDescription: texts[i].description,
      crossoverWeights: r.crossoverWeights,
      mutationStrength: r.mutationStrength,
      generation: 1,
      createdAt: now,
    }));

    addOffspringBatch(batch);
    setBreeding(false);
  }, 50);
};
```

- [ ] **Step 3: Add naming mode UI**

Inside the crossover controls section (after the offspring count input, before the breed button — after the closing `</div>` of the `minWidth: '120px'` div around line 205), add:

```tsx
<div style={{ minWidth: '200px' }}>
  <div className="form-label" style={{ marginBottom: 'var(--spacing-xs)' }}>
    naming mode
  </div>
  <div style={{ display: 'flex', gap: '4px' }}>
    <button
      style={{
        padding: '4px 10px',
        fontSize: '0.75rem',
        fontFamily: 'inherit',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius)',
        cursor: 'pointer',
        background: namingMode === 'mechanical' ? 'var(--color-ink)' : 'transparent',
        color: namingMode === 'mechanical' ? 'var(--color-bg)' : 'var(--color-muted)',
      }}
      onClick={() => setNamingMode('mechanical')}
    >
      mechanical
    </button>
    <button
      style={{
        padding: '4px 10px',
        fontSize: '0.75rem',
        fontFamily: 'inherit',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius)',
        cursor: 'pointer',
        background: namingMode === 'llm' ? 'var(--color-ink)' : 'transparent',
        color: namingMode === 'llm' ? 'var(--color-bg)' : 'var(--color-muted)',
      }}
      onClick={() => setNamingMode('llm')}
    >
      LLM
    </button>
  </div>
  {namingMode === 'llm' && (
    <input
      type="password"
      className="form-input"
      placeholder="DeepSeek API key"
      value={apiKey}
      onChange={(e) => {
        setApiKey(e.target.value);
        localStorage.setItem('deepseek-api-key', e.target.value);
      }}
      style={{ marginTop: 'var(--spacing-xs)', fontSize: '0.75rem', width: '100%' }}
    />
  )}
</div>
```

- [ ] **Step 4: Build to verify**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/react/LabPage.tsx
git commit -m "feat: add naming mode toggle (mechanical/LLM) to genetics lab"
```

---

### Task 7: Update LabOffspringCard for long titles

**Files:**
- Modify: `src/components/react/LabOffspringCard.tsx:44-48`

- [ ] **Step 1: Update decoded concepts display**

Replace the concepts display section (lines 44-48) with:

```tsx
<div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: 'var(--spacing-sm)' }}>
  <div style={{ fontSize: '0.625rem', color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
    related
  </div>
  {offspring.decodedConcepts.slice(0, 5).map((concept) => (
    <span key={concept} className="tag" style={{ fontSize: '0.6875rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%', display: 'block' }}>
      {concept}
    </span>
  ))}
</div>
```

- [ ] **Step 2: Build to verify**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/react/LabOffspringCard.tsx
git commit -m "feat: display decoded concepts as related papers on offspring cards"
```

---

### Task 8: Fetch paper titles and regenerate vocabulary

- [ ] **Step 1: Fetch paper titles with full limit**

Run: `node scripts/fetch-paper-titles.mjs "machine learning" "evolutionary algorithms" "generative models" "knowledge representation" "creative computing" --limit 5000`

Expected: Creates `src/data/paper-titles.json` with ~5000 titles. Takes ~5 minutes (50 batches × 5 queries × 1.1s per request).

- [ ] **Step 2: Regenerate vocabulary embeddings**

Run: `node scripts/generate-vocabulary-embeddings.mjs`

Expected: Reads paper-titles.json + ideas.json, writes vocabulary.json. Takes ~10 min for ~5000 terms.

- [ ] **Step 3: Build full site**

Run: `npm run build`
Expected: Build succeeds.

- [ ] **Step 4: Commit generated data**

```bash
git add src/data/paper-titles.json src/data/vocabulary.json
git commit -m "data: regenerate vocabulary from paper titles and idea titles"
```

---

### Task 9: Cleanup — remove unused files

- [ ] **Step 1: Delete dictionary-terms.json and enrich-vocabulary.mjs**

These are no longer used:

```bash
git rm src/data/dictionary-terms.json
git rm scripts/enrich-vocabulary.mjs
```

- [ ] **Step 2: Build to verify nothing depends on them**

Run: `npm run build`
Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "chore: remove unused dictionary-terms.json and enrich-vocabulary.mjs"
```

---

### Task 10: Run E2E tests and push

- [ ] **Step 1: Build**

Run: `npm run build`
Expected: Build succeeds.

- [ ] **Step 2: Run E2E tests**

Run: `npx playwright test`
Expected: All tests pass.

- [ ] **Step 3: Fix any regressions**

If tests fail, investigate and fix. Commit fixes separately.

- [ ] **Step 4: Push**

```bash
git push
```
