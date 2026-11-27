const env = require('./config/env');
const app = require('./app');
const { startScheduler } = require('./jobs/scheduler');

const server = app.listen(env.port, () => {
  console.log(`LeadFlow backend listening on http://localhost:${env.port}`);
  startScheduler();
});

process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});

