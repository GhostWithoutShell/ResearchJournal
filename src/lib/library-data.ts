import privateIdeas from '../data/ideas.json';
import privateConnections from '../data/connections.json';
import { IdeaSchema, type Connection, type Idea } from './schemas';

export const isPublicDemo = import.meta.env.PUBLIC_RESEARCH_JOURNAL_DEMO === '1';

const generated = import.meta.glob('../data/demo-ideas.generated.json', {
  eager: true,
  import: 'default',
});
const samples = isPublicDemo
  ? IdeaSchema.array().min(2).parse(generated['../data/demo-ideas.generated.json'])
  : [];

export const ideasData = isPublicDemo ? samples : privateIdeas as Idea[];
export const connectionsData: Connection[] = isPublicDemo ? [] : privateConnections as Connection[];
