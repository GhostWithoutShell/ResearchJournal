import { appPath } from '../../lib/routes';
import { useEffect, useState } from 'react';
import { $allIdeas, initializeStore, saveLocalIdea } from '../../stores/ideas';
import { generateEmbedding } from '../../lib/embeddings';
import type { Idea, IdeaStatus } from '../../lib/schemas';

export default function AddEditIdeaForm({ ideas, editing = false }: { ideas?: Idea[]; editing?: boolean }) {
  if (editing && ideas) return <EditIdeaLoader ideas={ideas} />;
  return <IdeaForm />;
}

function EditIdeaLoader({ ideas }: { ideas: Idea[] }) {
  const [idea, setIdea] = useState<Idea | null | undefined>();
  useEffect(() => {
    initializeStore(ideas);
    const id = new URLSearchParams(window.location.search).get('id');
    setIdea($allIdeas.get().find((item) => item.id === id) ?? null);
  }, [ideas]);

  if (idea === undefined) return <p>Loading idea?</p>;
  if (idea === null) return <p>Idea not found. <a href={appPath('/')}>Back to library</a></p>;
  return <IdeaForm initial={idea} />;
}

function IdeaForm({ initial }: { initial?: Idea }) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [status, setStatus] = useState<IdeaStatus>(initial?.status ?? 'idea');
  const [tagsInput, setTagsInput] = useState(initial?.tags.join(', ') ?? '');
  const [results, setResults] = useState(initial?.results ?? '');
  const [repoLink, setRepoLink] = useState(initial?.repoLink ?? '');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;

    setSubmitting(true);
    setError('');
    try {
      const cleanTitle = title.trim();
      const cleanDescription = description.trim();
      const cleanLink = repoLink.trim();
      if (cleanLink && !['https:', 'http:'].includes(new URL(cleanLink).protocol)) {
        throw new Error('Use an HTTP or HTTPS repository link.');
      }
      const now = new Date().toISOString();
      const id = initial?.id ?? `idea-${crypto.randomUUID()}`;
      const unchangedText = initial?.title === cleanTitle && initial?.description === cleanDescription;
      const embedding = initial && (unchangedText || initial.geneticOrigin)
        ? initial.embedding
        : await generateEmbedding(`${cleanTitle} ${cleanDescription}`);
      saveLocalIdea({
        ...initial,
        id,
        title: cleanTitle,
        description: cleanDescription,
        status,
        results: results.trim() || null,
        repoLink: cleanLink || null,
        tags: tagsInput.split(',').map((tag) => tag.trim()).filter(Boolean),
        createdAt: initial?.createdAt ?? now,
        updatedAt: now,
        embedding,
      });
      window.location.assign(appPath(`/draft?id=${encodeURIComponent(id)}`));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Unable to save this idea.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ maxWidth: '640px' }}>
      <div className="form-group">
        <label className="form-label" htmlFor="title">
          title *
        </label>
        <input
          id="title"
          type="text"
          className="form-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What's the idea?"
          required
        />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="description">
          description *
        </label>
        <textarea
          id="description"
          className="form-textarea"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe the idea in detail. What problem does it solve? What makes it interesting?"
          required
        />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="status">
          status
        </label>
        <select
          id="status"
          className="form-select"
          value={status}
          onChange={(e) => setStatus(e.target.value as IdeaStatus)}
        >
          <option value="idea">idea</option>
          <option value="in-progress">in-progress</option>
          <option value="done">done</option>
          <option value="killed">killed</option>
        </select>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="tags">
          tags
        </label>
        <input
          id="tags"
          type="text"
          className="form-input"
          value={tagsInput}
          onChange={(e) => setTagsInput(e.target.value)}
          placeholder="audio, ML, research (comma separated)"
        />
        <p className="form-hint">Separate tags with commas</p>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="results">results</label>
        <textarea id="results" className="form-textarea" value={results}
          onChange={(e) => setResults(e.target.value)} />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="repo-link">repository link</label>
        <input id="repo-link" type="url" className="form-input" value={repoLink}
          onChange={(e) => setRepoLink(e.target.value)} />
      </div>

      {error && <p role="alert">{error}</p>}
      <div style={{ display: 'flex', gap: 'var(--spacing-md)', marginTop: 'var(--spacing-xl)' }}>
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          {submitting ? 'saving...' : initial ? '> save changes' : '> save draft'}
        </button>
        <a href={appPath(initial ? `/draft?id=${encodeURIComponent(initial.id)}` : '/')} className="btn">
          cancel
        </a>
      </div>

      <p className="form-hint" style={{ marginTop: 'var(--spacing-md)' }}>
        Changes are saved in this browser. Use the library export to back up your ideas.
      </p>
    </form>
  );
}
