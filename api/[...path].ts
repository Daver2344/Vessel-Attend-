import { createApiApp } from '../server';

// Vercel routes /api/* requests through the existing Express API handlers.
export default createApiApp();
