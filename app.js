const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();

// Import routes
const authRoutes = require('./routes/auth');
const freelancerRoutes = require('./routes/freelancer');
const associateRoutes = require('./routes/associate');
const adminRoutes = require('./routes/admin');
const adminAnalyticsRoutes = require('./routes/adminAnalytics');
const adminReportRoutes = require('./routes/adminReports');
const searchRoutes = require('./routes/search');
const messageRoutes = require('./routes/message');
const associateRequestRoutes = require('./routes/associateRequest');
const hiringRoutes = require('./routes/hiring');
const interviewRoutes = require('./routes/interview');
const visitorRoutes = require('./routes/visitor');

// Import middleware
const { allowedOrigins } = require('./config/origins');
const { hideInternalErrors, handleErrors } = require('./middleware/protection');
const { visitorTrackingRateLimit } = require('./middleware/visitorTracking');
const { PRIVATE_FOLDERS, servePrivateFile, serveProfileImage } = require('./utils/fileLinks');

// Initialize express app
const app = express();

// The host's proxy adds the visitor's address, which the limits below rely on
app.set('trust proxy', 1);

// Apply middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// CORS configuration
if (allowedOrigins.length === 0) {
  throw new Error('No CORS origins configured. Please set CLIENT_URL and/or MOBILE_URL environment variables.');
}

app.use(cors({
  origin: allowedOrigins,
  credentials: true,
  optionsSuccessStatus: 200
}));
app.use(hideInternalErrors);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Add visitor tracking middleware (before routes)
app.use(visitorTrackingRateLimit);

// Mount routes
app.use('/api/auth', authRoutes);
app.use('/api/freelancer', freelancerRoutes);
app.use('/api/associate', associateRoutes);
app.use('/api/admin/reports', adminReportRoutes);
app.use('/api/admin/analytics', adminAnalyticsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/message', messageRoutes);
app.use('/api/associate-request', associateRequestRoutes);
app.use('/api/hiring', hiringRoutes);
app.use('/api/interview', interviewRoutes);
app.use('/api/visitor', visitorRoutes);

app.get('/uploads/profile_images/:filename', serveProfileImage);
// CVs and contracts need a signed link; nothing else in uploads is served.
PRIVATE_FOLDERS.forEach((folder) => {
  app.get(`/uploads/${folder}/:filename`, servePrivateFile(folder));
});
app.get('/cv/:filename', servePrivateFile('cvs'));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    service: 'CV-Connect Backend',
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development'
  });
});

app.use((req, res) => res.status(404).json({ success: false, message: 'Not found' }));
app.use(handleErrors);

module.exports = { app };
