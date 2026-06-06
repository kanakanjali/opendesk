// server/auth.js
// JWT middleware — guards manager-only endpoints.
const jwt = require('jsonwebtoken');

const JWT_SECRET  = process.env.JWT_SECRET  || 'dev-secret-change-in-production';
const JWT_EXPIRES = process.env.JWT_EXPIRES || '2h';

/**
 * Sign a short-lived JWT for a manager session.
 * @param {{ code: string, name: string }} workspace
 * @returns {string} signed token
 */
function signManagerToken(workspace) {
  return jwt.sign(
    { role: 'manager', code: workspace.code, name: workspace.name },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
}

/**
 * Express middleware — requires a valid manager JWT in Authorization header.
 * Attaches decoded payload to req.manager on success.
 */
function requireManager(req, res, next) {
  const header = req.headers.authorization || '';
  const token  = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.role !== 'manager') throw new Error('Insufficient role');
    req.manager = payload;
    next();
  } catch (err) {
    const msg = err.name === 'TokenExpiredError' ? 'Session expired — please log in again' : 'Invalid token';
    return res.status(401).json({ error: msg });
  }
}

module.exports = { signManagerToken, requireManager };
