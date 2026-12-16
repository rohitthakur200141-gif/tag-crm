import { route, json, fail, readBody, text } from '@/lib/api';
import { askClaude } from '@/lib/ai';
import { readBrochureText } from '@/lib/properties';
import { setupOf } from '@/lib/industries';

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['name', 'kind', 'price', 'location', 'features', 'description'],
  properties: {
    name: { type: 'string', description: 'Name of the project, product, plan, course or service, or empty if not found.' },
    kind: { type: 'string', description: 'What is on sale, e.g. "2 & 3 BHK Apartments", "Annual plan", "6-month course". Empty if unclear.' },
    price: { type: 'string', description: 'Starting price as written, e.g. "Starting ₹1.2 Cr*". Empty if not given.' },
    location: { type: 'string', description: 'For property: locality and city, e.g. "Baner, Pune". Otherwise empty.' },
    features: { type: 'array', items: { type: 'string' }, description: 'Up to 8 short highlights a buyer cares about (features, benefits, inclusions; for property: amenities, connectivity, RERA no.).' },
    description: { type: 'string', description: 'Two plain sentences describing it for a buyer.' },
  },
};

// POST { text, fileName } → details read from a brochure's text: { kind, price, location, features, description, name }.
export const POST = route(async ({ request, user }) => {
  const setup = setupOf(user);
  const body = await readBody(request);
  const words = text(body?.text, 12000);
  if (!words) return fail('No text found in the brochure.');
  const ai = await askClaude({
    system: `You read brochures for an Indian business in ${setup.label.toLowerCase()} (it sells ${setup.terms.items}) and pull out the facts a sales caller needs. Only use facts written in the brochure; leave a field empty when it is not there.`,
    messages: [{ role: 'user', content: `File name: ${text(body?.fileName, 200)}\n\nBrochure text:\n${words}` }],
    schema: SCHEMA, maxTokens: 1500,
  });
  if (ai) return json({ ...ai, features: ai.features.slice(0, 10), by: 'claude' });
  const found = readBrochureText(words);
  // The built-in reader knows property brochures; for other businesses keep only what applies anywhere.
  if (!setup.terms.places) found.location = '';
  return json({ ...found, name: '', by: 'rules' });
}, { requires: 'active' });
