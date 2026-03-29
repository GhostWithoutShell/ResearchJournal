/**
 * Text generation for offspring naming using Flan-T5-small.
 * Runs in browser via Transformers.js text2text-generation pipeline.
 * Falls back to mechanical naming if model fails to load.
 */

import { generateOffspringText } from './concept-vocabulary';

let generatorPipeline: any = null;
let loadingPromise: Promise<any> | null = null;

/**
 * Preload the text generation model. Call early (e.g. on Lab page mount)
 * so the model is ready by the time the user breeds.
 */
export function preloadTextGenerator(): Promise<any> {
  if (generatorPipeline) return Promise.resolve(generatorPipeline);
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      const { pipeline } = await import(
        // @ts-ignore - dynamic CDN import
        'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1'
      );
      generatorPipeline = await pipeline(
        'text2text-generation',
        'Xenova/flan-t5-base',
      );
      return generatorPipeline;
    } catch (e) {
      console.warn('Flan-T5 not available, will use mechanical naming:', e);
      return null;
    }
  })();

  return loadingPromise;
}

/**
 * Generate a title and description for an offspring using Flan-T5.
 * Falls back to mechanical generateOffspringText() if model unavailable.
 */
export async function generateIdeaTexts(
  concepts: string[],
  parentA?: { title: string; description: string },
  parentB?: { title: string; description: string },
): Promise<{ title: string; description: string }> {
  const pipe = await preloadTextGenerator();

  if (!pipe) {
    return generateOffspringText(concepts, parentA, parentB);
  }

  const conceptList = concepts.join(', ');
  const parentInfo = parentA && parentB
    ? `Parent ideas: '${parentA.title}', '${parentB.title}'. `
    : '';

  const titlePrompt = `Combine these research concepts into a single idea title. ${parentInfo}Key concepts: ${conceptList}. Title:`;
  const descPrompt = `Write a one-sentence description for a research idea. ${parentInfo}Key concepts: ${conceptList}. Description:`;

  try {
    const genOptions = {
      repetition_penalty: 1.5,
      no_repeat_ngram_size: 3,
    };

    const [titleResult, descResult] = await Promise.all([
      pipe(titlePrompt, { max_new_tokens: 30, ...genOptions }),
      pipe(descPrompt, { max_new_tokens: 80, ...genOptions }),
    ]);

    const title = (titleResult[0]?.generated_text ?? '').trim();
    const description = (descResult[0]?.generated_text ?? '').trim();

    if (!title) {
      return generateOffspringText(concepts, parentA, parentB);
    }

    return {
      title,
      description: description || `Hybrid idea exploring ${conceptList}.`,
    };
  } catch (e) {
    console.warn('Flan-T5 generation failed, using fallback:', e);
    return generateOffspringText(concepts, parentA, parentB);
  }
}
