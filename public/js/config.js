// Site configuration.
// backend: false → static demo mode. No server or database is used; pages read
//                  /demo-data.json and every save/login/form is turned off.
//                  Use this for static hosting (Vercel, Netlify, GitHub Pages).
// backend: true  → full website. Run `npm start` (server.js + SQLite database).
window.CHAMBER_CONFIG = {
  backend: false,
  dataUrl: '/demo-data.json',
};
