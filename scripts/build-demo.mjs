import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { pipeline } from '@huggingface/transformers';

const descriptions = [
  {
    id: 'demo-sound-map',
    title: 'Neighborhood Sound Map',
    description: 'Record the sounds of a walk and pin them to a map. Group the clips by place and time so listeners can compare how the neighborhood changes throughout the day.',
    tags: ['audio', 'maps'],
  },
  {
    id: 'demo-story-seeds',
    title: 'One-Minute Story Seeds',
    description: 'Turn a place, an object, and a mood into a short fiction prompt. Collect prompts from local walks and link each one to the place that inspired it.',
    tags: ['writing', 'places'],
  },
  {
    id: 'demo-printable-atlas',
    title: 'Pocket Field Atlas',
    description: 'Make a printable field guide from photos and annotations. Give every observation a map pin, a date, and a short note so teams can compare field visits.',
    tags: ['design', 'field notes'],
  },
];

const extract = await pipeline('feature-extraction', 'Xenova/paraphrase-multilingual-MiniLM-L12-v2');
const samples = [];
for (const idea of descriptions) {
  const result = await extract(`${idea.title} ${idea.description}`, { pooling: 'mean', normalize: true });
  const embedding = Array.from(result.data);
  if (embedding.length !== 384 || !embedding.every(Number.isFinite)) {
    throw new Error(`Unexpected embedding for ${idea.id}`);
  }
  samples.push({
    ...idea, embedding, status: 'idea', results: null, repoLink: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  });
}
await writeFile(new URL('../src/data/demo-ideas.generated.json', import.meta.url), JSON.stringify(samples));

process.env.PUBLIC_RESEARCH_JOURNAL_DEMO = '1';
process.env.RESEARCH_JOURNAL_BASE ||= '/ResearchJournal';
const { build } = await import('astro');
await build({});

const ideaRoutes = (await readdir(new URL('../dist/idea/', import.meta.url))).sort();
const expected = samples.map(({ id }) => id).sort();
if (JSON.stringify(ideaRoutes) !== JSON.stringify(expected)) {
  throw new Error('The public build contains unexpected idea routes.');
}
const home = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
const base = process.env.RESEARCH_JOURNAL_BASE.replace(/\/$/, '');
if (!home.includes(`href="${base}/lab?parentA=${samples[0].id}`)) {
  throw new Error('The public build is missing the demo lab link.');
}

const privateIdeas = JSON.parse(await readFile(new URL('../src/data/ideas.json', import.meta.url), 'utf8'));
const privateIds = privateIdeas.map(({ id }) => id);
const dist = new URL('../dist/', import.meta.url);
for (const file of await readdir(dist, { recursive: true })) {
  if (!/\.(?:html|js|json|xml)$/.test(file)) continue;
  const content = await readFile(join(fileURLToPath(dist), file), 'utf8');
  if (privateIds.some((id) => content.includes(id))) {
    throw new Error(`Private idea identifiers found in public output: ${file}`);
  }
}
