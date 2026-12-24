import 'dotenv/config';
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
  function preload() {
    prepareGoogleKeys()
      .then(({ until }) => {
        console.log('Google verification ready until', new Date(until).toISOString());
        setTimeout(preload, Math.max(1000, until - Date.now() + 10)).unref();
      })
      .catch(() => setTimeout(preload, 60000).unref());
  }
  preload();
  http.listen(port, '127.0.0.1', () => console.log('MyChat ready at ' + origin));
} catch (err) {
  console.error('MyChat startup failed. Check MongoDB and your local configuration.', err.message);
  process.exit(1);
}
