// Vercel serverless function: every /api/* and /uploads/* request is routed here (see vercel.json).
// The website itself is served as static files from public/.
const { handle } = require('../app');

module.exports = async (req, res) => {
  if (!(await handle(req, res))) { res.statusCode = 404; res.end('Not found'); }
};
