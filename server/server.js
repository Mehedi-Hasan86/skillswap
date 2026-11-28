const express = require('express');
const path = require('path');
// Load server/.env relative to THIS file, not the process working directory.
// `npm start` at the repo root runs `node server/server.js`, and the default
// dotenv lookup would then miss server/.env entirely — leaving MongoDB,
// JWT_SECRET and Firebase Admin unconfigured and the server on port 5001
// instead of the 5000 the Vite proxy targets. That breaks every login path,
// including Google sign-in (POST /api/auth/google returns 503).
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { connectDB, dbConnected } = require('./config/db');
const { store, id, seedIfEmpty } = require('./utils/store');
const { seedMemory } = require('./seed');

const app = express();
// CORS must allow the Vercel front-end. Browsers send an `Origin` header on
// POST/PUT requests even when the client and /api share a host, so a strict
// allowlist is required. Allow ONLY exact matches from CLIENT_URL (plus
// localhost in dev). No wildcard and no loose `.vercel.app` catch-all.
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''));
// Localhost origins are a local-dev convenience only; never allow them in
// production, even if CLIENT_URL accidentally includes them.
if (process.env.NODE_ENV !== 'production') {
  allowedOrigins.push('http://127.0.0.1:3000', 'http://localhost:3000');
}
app.use((req, res, next) => {
  const origin = req.headers.origin;
  // No Origin header (curl, same-origin GET, server-to-server) — allow through.
  if (!origin) return next();
  const allowed = allowedOrigins.includes(origin);
  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});
app.use(express.json());

// public
app.get('/api/health', (req, res) => {
  res.json({ status: 'Server is Running', team: 'CodeXchange', mode: dbConnected() ? 'mongodb' : 'in-memory', time: new Date().toISOString() });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/skills', require('./routes/skills'));
app.use('/api/users', require('./routes/users'));
app.use('/api/requests', require('./routes/requests'));
app.use('/api/sessions', require('./routes/sessions'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/credits', require('./routes/credits'));
app.use('/api/admin', require('./routes/admin'));

// 404
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

const PORT = process.env.PORT || 5001;

// Initialization runs once per process (local dev or a warm serverless
// instance). Exporting `ready` lets the Vercel function await it.
const ready = (async () => {
  seedIfEmpty();
  await seedMemory(store, id);
  await connectDB();
  // if mongo connected, ensure skills exist there too (best-effort)
  if (dbConnected()) {
    try {
      const Skill = require('./models/Skill');
      const count = await Skill.countDocuments();
      if (count === 0) {
        await Skill.insertMany(store.skills.map((s) => ({ name: s.name, category: s.category, description: s.description })));
        console.log('Seeded skills to MongoDB');
      }
      const User = require('./models/User');
      // Seed every demo account (admin + students) into Mongo, not just the
      // admin. The login page advertises rahim@student.local / student123, so
      // those users must exist in Mongo mode too — otherwise the demo buttons
      // return "Invalid credentials" as soon as the database connects.
      for (const u of store.users) {
        const { _id, createdAt, ...data } = u; // let Mongo assign _id/timestamps
        try {
          await User.updateOne({ email: data.email }, { $setOnInsert: data }, { upsert: true });
        } catch (e) {
          // Concurrent Vercel instances may insert the same demo user at once.
          if (e.code !== 11000) throw e;
        }
      }
      console.log(`Seeded ${store.users.length} demo users to MongoDB`);
    } catch (e) {
      console.warn('Mongo seed skipped:', e.message);
    }
  } else {
    console.log('Demo logins — admin@skillswap.local / admin123, rahim@student.local / student123');
  }
})();

// Only start a HTTP listener when run directly (npm run dev / npm start).
// On Vercel the app is imported by api/index.js as a serverless function.
if (require.main === module) {
  ready.then(() => app.listen(PORT, () => console.log(`SkillSwap server running on ${PORT} [${dbConnected() ? 'mongodb' : 'in-memory'}]`)));
}

app.ready = ready;
module.exports = app;
