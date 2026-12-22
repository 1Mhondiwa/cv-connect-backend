// Browser addresses that may call the API and open a live connection.
const allowedOrigins = [process.env.CLIENT_URL, process.env.MOBILE_URL].filter(Boolean);

if (process.env.NODE_ENV !== 'production') {
  allowedOrigins.push('http://localhost:3000', 'http://localhost:5173');
}

module.exports = { allowedOrigins };
