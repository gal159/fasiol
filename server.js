const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const app = express();

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => res.status(200).send('ok'));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// paprastas state (jei „hostas“ atsiunčia stateUpdate – store’inam ir retransliuojam)
let gameState = null;

function broadcastState() {
  const msg = JSON.stringify({ type: 'stateUpdate', state: gameState });
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(msg);
  }
}

wss.on('connection', (ws) => {
  // atsiunčiam dabartinį state naujam klientui
  if (gameState) {
    ws.send(JSON.stringify({ type: 'stateUpdate', state: gameState }));
  }

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw);

      if (msg.type === 'stateUpdate' && msg.state) {
        gameState = msg.state;
        // garantuojam versijos didėjimą
        gameState.version = (gameState.version || 0) + 1;
        broadcastState();
      }

      if (msg.type === 'join' && typeof msg.playerIndex === 'number') {
        ws.send(JSON.stringify({ type: 'roleConfirmed', playerIndex: msg.playerIndex }));
      }
    } catch (e) {
      console.error('WS message error:', e);
    }
  });

  // ping/pong – kad proxy neužmigtų
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
});

const interval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on('close', () => clearInterval(interval));

server.listen(PORT, () => {
  console.log(`HTTP+WS listening on http://localhost:${PORT} (path /ws)`);
});
