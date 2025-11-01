const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = 3000;
const HOST = '0.0.0.0'; // Allow access from other devices on network

// Current voting data
let currentData = { p1: 0, p2: 0, timestamp: Date.now() };

// Create HTTP server
const server = http.createServer((req, res) => {
  const url = req.url;
  
  // CORS headers for mobile access
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  
  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }
  
  if (url === '/') {
    // Serve mobile interface
    const mobileHtml = fs.readFileSync(path.join(__dirname, 'mobile.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(mobileHtml);
  } else if (url === '/api/data') {
    // API endpoint for current data
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(currentData));
  } else if (url === '/api/update' && req.method === 'POST') {
    // API endpoint to update data (called by main dashboard)
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const newData = JSON.parse(body);
        currentData = {
          p1: newData.p1 || 0,
          p2: newData.p2 || 0,
          timestamp: Date.now()
        };
        
        // Broadcast to all connected WebSocket clients
        wss.clients.forEach(client => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(currentData));
          }
        });
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

// Create WebSocket server for real-time updates
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws) => {
  console.log('Mobile client connected');
  
  // Send current data immediately
  ws.send(JSON.stringify(currentData));
  
  ws.on('close', () => {
    console.log('Mobile client disconnected');
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Voting results server running at http://${HOST}:${PORT}`);
  console.log(`Mobile interface: http://localhost:${PORT}`);
  console.log(`Network access: http://[YOUR_IP]:${PORT}`);
  console.log('Press Ctrl+C to stop');
});

// Get local IP for network access
const os = require('os');
const networkInterfaces = os.networkInterfaces();
let localIP = 'localhost';
for (const name of Object.keys(networkInterfaces)) {
  for (const net of networkInterfaces[name]) {
    if (net.family === 'IPv4' && !net.internal) {
      localIP = net.address;
      break;
    }
  }
}
console.log(`Access from mobile: http://${localIP}:${PORT}`);
