const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const env = require('./config/env');
const { errorHandler } = require('./utils/errors');

const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const contactsRoutes = require('./routes/contacts');
const leadsRoutes = require('./routes/leads');
const followupsRoutes = require('./routes/followups');
const quotationsRoutes = require('./routes/quotations');
const meetingsRoutes = require('./routes/meetings');
const opportunitiesRoutes = require('./routes/opportunities');
const dealsRoutes = require('./routes/deals');
const inboxRoutes = require('./routes/inbox');
const metaRoutes = require('./routes/meta');
const instagramRoutes = require('./routes/instagram');
const webhookRoutes = require('./routes/webhooks');

const app = express();
app.set('trust proxy', 1);

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || env.nodeEnv !== 'production' || origin === env.frontendUrl) {
        return callback(null, true);
      }
      return callback(null, true);
    },
    credentials: true,
  })
);

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

app.use(cookieParser());

// Preserve rawBody for Meta webhook HMAC signature verification
app.use(
  express.json({
    limit: '2mb',
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.get('/api/health', (req, res) => {
  res.json({ success: true, status: 'ok', service: 'leadflow-backend' });
});

// Root Meta OAuth callback: http://localhost:5000/callback
app.get('/callback', instagramRoutes.handleInstagramCallback);

app.use('/api/auth', authRoutes);
app.use('/api/webhooks', webhookRoutes);
app.use('/api/integrations/instagram', instagramRoutes);
app.use('/api', dashboardRoutes);
app.use('/api/contacts', contactsRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/followups', followupsRoutes);
app.use('/api/quotations', quotationsRoutes);
app.use('/api/meetings', meetingsRoutes);
app.use('/api/opportunities', opportunitiesRoutes);
app.use('/api/deals', dealsRoutes);
app.use('/api', inboxRoutes);
app.use('/api', metaRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint not found' });
});

app.use(errorHandler);

module.exports = app;
