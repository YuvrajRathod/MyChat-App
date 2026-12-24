import 'dotenv/config';
import { cleanup } from './cleanup.js';
import { prepareGoogleKeys } from './google-keys.js';
import { MongoClient } from 'mongodb';
import { createApp } from './app.js';
try {
  const mongo = await MongoClient.connect(
    process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/mychat_v2',
    { serverSelectionTimeoutMS: 5000 },
  );
  const db = mongo.db();
  const { http, origin, port } = await createApp(db);
  http.on('error', (err) => {
    console.error(err.message);
    process.exit(1);
  });
  function preload(force = false) {
    prepareGoogleKeys(undefined, force)
      .then(({ until }) => {
        console.log('Google verification ready until', new Date(until).toISOString());
        const ttl = until - Date.now();
        const lead = ttl > 60000 ? Math.min(300000, ttl / 5) : 0;
        setTimeout(() => preload(true), Math.max(1000, ttl - lead)).unref();
      })
      .catch(() => setTimeout(() => preload(true), 30000).unref());
  }
  preload();
  http.listen(port, '127.0.0.1', () => {
    console.log('MyChat ready at ' + origin);
    cleanup().catch(() => console.warn('Legacy port check unavailable'));
  });
} catch (err) {
  console.error('MyChat startup failed. Check MongoDB and your local configuration.', err.message);
  process.exit(1);
}
