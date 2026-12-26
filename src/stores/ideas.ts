import { atom, computed } from 'nanostores';
import { IdeaSchema, type Idea } from '../lib/schemas';

// Build-time ideas loaded from JSON
export const $buildTimeIdeas = atom<Idea[]>([]);

// Draft ideas stored in localStorage
export const $draftIdeas = atom<Idea[]>([]);

// Merged view: build-time + drafts
export const $allIdeas = computed(
  [$buildTimeIdeas, $draftIdeas],
  (buildTime, drafts) => [
    ...new Map([...buildTime, ...drafts].map((idea) => [idea.id, idea])).values(),
  ],
);

const DRAFTS_KEY = 'research-journal-drafts';

function readLocalIdeas(): Idea[] {
  return JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? '[]') as Idea[];
}

function writeLocalIdeas(ideas: Idea[]): void {
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(ideas));
  $draftIdeas.set(ideas);
}

export function saveLocalIdea(idea: Idea): void {
  const existing = readLocalIdeas();
  const byId = new Map(existing.map((item) => [item.id, item]));
  byId.set(idea.id, idea);
  writeLocalIdeas([...byId.values()]);
}

export function parseIdeaBackup(text: string): Idea[] {
  const data: unknown = JSON.parse(text);
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('Choose a JSON backup containing at least one idea.');
  }
  const ids = new Set<string>();
  return data.map((entry, i) => {
    const result = IdeaSchema.safeParse(entry);
    if (!result.success) throw new Error(`Idea ${i + 1} has an invalid format.`);
    const idea = result.data;
    if (!idea.id.trim() || ids.has(idea.id)) {
      throw new Error(`Idea ${i + 1} has an empty or duplicate ID.`);
    }
    if (!idea.embedding.every(Number.isFinite)) {
      throw new Error(`Idea ${i + 1} has an invalid embedding.`);
    }
    if (idea.repoLink && !['https:', 'http:'].includes(new URL(idea.repoLink).protocol)) {
      throw new Error(`Idea ${i + 1} has an unsupported repository link.`);
    }
    ids.add(idea.id);
    return idea;
  });
}

function planIdeaImport(ideas: Idea[], restoreSampleEdits: boolean) {
  const local = readLocalIdeas();
  const localIds = new Set(local.map((idea) => idea.id));
  const samples = new Map($buildTimeIdeas.get().map((idea) => [idea.id, idea]));
  const added: Idea[] = [];
  const restored: Idea[] = [];
  let skipped = 0;
  for (const idea of ideas) {
    const sample = samples.get(idea.id);
    if (localIds.has(idea.id)) {
      skipped++;
    } else if (!sample) {
      added.push(idea);
    } else if (restoreSampleEdits && idea.createdAt === sample.createdAt &&
               Date.parse(idea.updatedAt) > Date.parse(sample.updatedAt)) {
      restored.push(idea);
    } else {
      skipped++;
    }
  }
  return { local, added, restored, skipped };
}

export function importIdeas(ideas: Idea[], restoreSampleEdits: boolean, apply = false) {
  const { local, added, restored, skipped } = planIdeaImport(ideas, restoreSampleEdits);
  if (apply && (added.length > 0 || restored.length > 0)) {
    writeLocalIdeas([...local, ...added, ...restored]);
  }
  return { added: added.length, restored: restored.length, skipped };
}

/**
 * Initialize the store with build-time ideas and load drafts from localStorage.
 */
export function initializeStore(buildTimeIdeas: Idea[]): void {
  $buildTimeIdeas.set(buildTimeIdeas);
  loadDrafts();
}

/**
 * Load draft ideas from localStorage.
 */
export function loadDrafts(): void {
  if (typeof window === 'undefined') return;

  try {
    const stored = localStorage.getItem(DRAFTS_KEY);
    if (stored) {
      const drafts = JSON.parse(stored) as Idea[];
      $draftIdeas.set(drafts);
    }
  } catch (e) {
    console.warn('Failed to load drafts from localStorage:', e);
  }
}

/**
 * Save current drafts to localStorage.
 */
function saveDrafts(): void {
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify($draftIdeas.get()));
  } catch (e) {
    console.warn('Failed to save drafts to localStorage:', e);
  }
}

/**
 * Add a new draft idea.
 */
export function addDraft(idea: Idea): void {
  const current = $draftIdeas.get();
  $draftIdeas.set([...current, idea]);
  saveDrafts();
}

/**
 * Update an existing draft idea.
 */
export function updateDraft(id: string, updates: Partial<Idea>): void {
  const current = $draftIdeas.get();
  const updated = current.map((idea) =>
    idea.id === id ? { ...idea, ...updates, updatedAt: new Date().toISOString() } : idea,
  );
  $draftIdeas.set(updated);
  saveDrafts();
}

/**
 * Remove a draft idea.
 */
export function removeDraft(id: string): void {
  const current = $draftIdeas.get();
  $draftIdeas.set(current.filter((idea) => idea.id !== id));
  saveDrafts();
}

/**
 * Get all draft ideas.
 */
export function getDrafts(): Idea[] {
  return $draftIdeas.get();
}

/**
 * Export all ideas (build-time + drafts) as JSON.
 */
export function exportAll(): string {
  return JSON.stringify($allIdeas.get(), null, 2);
}

/**
 * Check if an idea is a draft.
 */
export function isDraft(id: string): boolean {
  return $draftIdeas.get().some((idea) => idea.id === id);
}
