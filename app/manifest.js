// The phone app: "Add to Home Screen" / "Install app" uses this.
export default function manifest() {
  return {
    name: 'TAG CRM',
    short_name: 'TAG CRM',
    description: 'Calling CRM: your call queue, follow-ups and Ask TAG on your phone.',
    id: '/',
    start_url: '/?source=app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#4a0819',
    theme_color: '#4a0819',
    categories: ['business', 'productivity'],
    icons: [
      { src: '/app-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/app-icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Follow-ups due', url: '/?view=due', icons: [{ src: '/app-icon-192.png', sizes: '192x192' }] },
      { name: 'Tasks', url: '/tasks', icons: [{ src: '/app-icon-192.png', sizes: '192x192' }] },
    ],
  };
}
