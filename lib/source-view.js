import 'server-only';
import { SOURCE_KINDS } from './sources';

// A lead source as the settings page sees it: secrets that must stay hidden are only marked as saved.
export function publicSource(s, base) {
  const spec = SOURCE_KINDS[s.kind]?.secrets ?? {};
  const secrets = {};
  for (const [key, def] of Object.entries(spec)) secrets[key] = def.shown ? s.secrets?.[key] ?? '' : Boolean(s.secrets?.[key]);
  return {
    id: s.id, kind: s.kind, name: s.name, source: s.source, tags: s.tags ?? [], assignTo: s.assign_to, assignName: s.assignName ?? null,
    settings: s.settings ?? {}, secrets, enabled: s.enabled, received: s.received, lastAt: s.last_at, createdAt: s.created_at, errors: s.errors ?? 0,
    url: `${base}/api/in/${s.token}`, ...(['zapier', 'api'].includes(s.kind) ? { keyUrl: `${base}/api/in`, apiKey: s.token } : {}), formUrl: s.kind === 'website' ? `${base}/f/${s.token}` : null,
  };
}
