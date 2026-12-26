const jwt = require('jsonwebtoken');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not set');
  }
  return secret;
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const [scheme, token] = authHeader.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ message: 'Authentication required. Please log in.' });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = decoded;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Session expired. Please log in again.' });
    }
    return res.status(401).json({ message: 'Invalid authentication token.' });
  }
}

const ALLOWED_COORDINATOR_ROLES = new Set(['coordinator', 'admin']);

function requireCoordinator(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required. Please log in.' });
  }
  const role = String(req.user.role || '').trim().toLowerCase();
  if (!ALLOWED_COORDINATOR_ROLES.has(role)) {
    return res.status(403).json({
      code: 'FORBIDDEN',
      message: 'Only authorized coordinators have permission to edit submitted attendance.',
    });
  }
  return next();
}

module.exports = { authMiddleware, requireCoordinator, getJwtSecret };
