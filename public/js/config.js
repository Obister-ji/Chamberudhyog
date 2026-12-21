// Site configuration.
// backend: 'auto'  → use the live API (server + MongoDB). If the API does not answer
//                    (for example MONGODB_URI is not set on Vercel yet), the site
//                    falls back to the read-only demo in /demo-data.json.
// backend: true    → always use the live API.
// backend: false   → always the read-only demo (pure static hosting, no database).
window.CHAMBER_CONFIG = {
  backend: 'auto',
  dataUrl: '/demo-data.json',
};
