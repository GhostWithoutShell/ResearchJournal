# ResearchJournal

A personal idea library with a genetics lab. Write down two ideas, combine their embeddings, and save the offspring with a visual fingerprint and its parent links.

## Try it

1. Open **Library** to browse the example ideas or choose **+ add** to write your own.
2. Open **Lab**, pick two parent ideas, and click **breed**. Adjust the crossover weights or mutation to explore different combinations.
3. Save a result to the library. Open its card to see its fingerprint and ancestry, or choose **edit idea** to refine it.

The lab is a tool for exploring associations between ideas. Its generated concepts are starting points for your own notes.

## Run locally

Use Node.js 24 and npm. From a local checkout:

```sh
npm ci
npm run dev
```

Open the URL Astro prints. To build and preview the static site:

```sh
npm run build
npm run preview
```

## Public demo build

`npm run build:demo` generates embeddings for three fictional English samples and builds a static site for the `/ResearchJournal/` path. It uses only those examples and the English dictionary terms in the public lab. The first run needs internet access to fetch the embedding model.

The **Publish ResearchJournal demo** workflow runs manually. It builds and checks the sample-only site before uploading it to GitHub Pages.

## Your ideas and backups

- New ideas and edits are stored in the browser on the current site. They are not synced across browsers or devices.
- Use **export JSON** in the library to download your ideas, then **import JSON** to preview and restore them in another browser. Import skips existing local IDs. Restoring newer edits to the bundled samples is optional.
- The first attempt to generate a text embedding can download a model. If it cannot load, the app can still save the idea with a fallback vector. Treat similarities based on fallback vectors as approximate.
- Backups contain ideas, embeddings and saved ancestry. Export before clearing site data or changing the site URL.

## Checks

```sh
npx playwright install --only-shell chromium
npm run test:e2e -- tests/e2e/edit-idea.spec.ts tests/e2e/import-ideas.spec.ts --reporter=line
```

Built with Astro, React, Transformers.js, D3 and UMAP.
