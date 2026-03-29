# Offspring Naming via Flan-T5-small

> **Date:** 2026-03-29
> **Status:** Approved

## Problem

After crossover, offspring get mechanical template-based titles like `"Anomaly Detection for Transfer Learning"` from `generateOffspringText()`. These titles are constructed by picking top decoded concepts and slotting them into a fixed pattern. The result is uninspiring and doesn't capture the creative synthesis that crossover represents.

## Solution

Use `Xenova/flan-t5-small` (~300MB, ONNX, Apache 2.0) via Transformers.js `text2text-generation` pipeline to generate natural-sounding titles and descriptions for offspring. The model runs in the browser, no backend needed.

## Architecture

### New module: `src/lib/text-generator.ts`

Responsibilities:
- Lazy-load `text2text-generation` pipeline with `Xenova/flan-t5-small`
- Export `preloadTextGenerator()` — starts loading the model, returns a promise
- Export `generateIdeaTexts(concepts, parentA, parentB)` — returns `{ title, description }`
- Fallback: if model fails to load, delegates to existing `generateOffspringText()` from `concept-vocabulary.ts`

### Model loading strategy

**Approach B: preload on Lab page open.** When `LabPage` mounts, call `preloadTextGenerator()` in a `useEffect`. The model downloads (~300MB first time, cached by browser after) and warms up. By the time the user selects parents and hits breed, the model is likely ready.

Loading state is internal to the module (module-level promise). No UI loading indicator needed — if the model isn't ready when breed is clicked, we await it transparently.

### Prompts

**Title generation:**
```
Combine these research concepts into a single idea title. Parent ideas: '{parentA.title}', '{parentB.title}'. Key concepts: {concepts.join(', ')}. Title:
```

**Description generation:**
```
Write a one-sentence description for a research idea. Parent ideas: '{parentA.title}', '{parentB.title}'. Key concepts: {concepts.join(', ')}. Description:
```

Both calls run in parallel via `Promise.all`. Parameters: `max_new_tokens: 50` for title, `max_new_tokens: 100` for description.

### Data flow

1. Lab page mounts → `preloadTextGenerator()` fires in background
2. User selects parents, adjusts weights, clicks breed
3. `generateOffspring()` produces offspring embeddings (synchronous math)
4. `decodeConcepts()` extracts concepts from vocabulary (synchronous)
5. For each offspring: `generateIdeaTexts(concepts, parentA, parentB)` — async, Flan-T5
6. Offspring batch added to store with generated titles/descriptions
7. Cards render with natural-language names

### Fallback

If Flan-T5 fails to load (offline, CDN down, WASM not supported):
- `generateIdeaTexts` catches the error and falls back to `generateOffspringText()` from `concept-vocabulary.ts`
- The mechanical naming is the existing behavior — user loses nothing
- Console warning logged for debugging

### CDN version alignment

`src/lib/embeddings.ts` currently imports Transformers.js v3.0.0 from CDN. Update to v3.8.1 to match `package.json` devDependency and ensure `text2text-generation` pipeline works correctly. Both `embeddings.ts` and `text-generator.ts` should use the same CDN version.

## Files changed

| File | Change |
|------|--------|
| `src/lib/text-generator.ts` | **New** — Flan-T5 pipeline, prompts, generation, fallback |
| `src/components/react/LabPage.tsx` | `handleBreed` becomes async; `useEffect` calls `preloadTextGenerator()` on mount |
| `src/lib/embeddings.ts` | Update CDN import from v3.0.0 to v3.8.1 |

## Files unchanged

- `src/lib/schemas.ts` — `LabOffspring` already has `suggestedTitle`/`suggestedDescription`
- `src/lib/genetics.ts` — crossover/mutation logic untouched
- `src/lib/concept-vocabulary.ts` — stays as fallback, no modifications
- `src/stores/lab.ts` — store logic unchanged

## Language

English only for now. Flan-T5-small handles English well; multilingual support deferred.

## Constraints

- No new npm dependencies (Transformers.js already in devDependencies, loaded via CDN at runtime)
- No backend required
- No UI changes beyond breed button showing async state
- Model cached by browser after first download
