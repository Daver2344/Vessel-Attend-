import { createApiApp } from '../server.js';

// Vercel routes /api/* requests through the existing Express API handlers.
export default createApiApp();
