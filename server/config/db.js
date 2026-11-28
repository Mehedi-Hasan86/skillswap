const mongoose = require('mongoose');

// Cache the connection across serverless invocations. Vercel reuses the Node
// process for warm invocations but starts a fresh one for each cold start;
// keeping the promise on globalThis prevents duplicate connections when
// several invocations warm up at the same time.
const globalCache = globalThis.__skillswapMongo || (globalThis.__skillswapMongo = { promise: null });

function dbConnected() {
  return mongoose.connection.readyState === 1;
}

async function connectDB() {
  if (dbConnected()) return true;

  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.log('No MONGO_URI set — running in in-memory mode (data resets on restart).');
    return false;
  }

  if (!globalCache.promise) {
    // Fail fast so the app falls back to in-memory mode instead of leaving
    // the frontend waiting ~30s for a MongoDB that may not be reachable.
    globalCache.promise = mongoose
      .connect(uri, { serverSelectionTimeoutMS: 2000 })
      .then(() => {
        console.log('MongoDB connected');
        return true;
      })
      .catch((err) => {
        console.warn('MongoDB connection failed, falling back to in-memory mode:', err.message);
        return false;
      });
  }

  const ok = await globalCache.promise;
  if (!ok || !dbConnected()) {
    // Don't cache a dead/failed connection — allow a later request to retry.
    globalCache.promise = null;
  }
  return ok && dbConnected();
}

module.exports = { connectDB, dbConnected };
