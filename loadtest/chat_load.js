import ws from 'k6/ws';
import { check } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const USERS = parseInt(__ENV.USERS) || 200;
const MSG_PER_USER = 120;
const BASE_URL = __ENV.WS_URL || 'ws://localhost:8000';

const msgLatency = new Trend('msg_latency', true);
const msgSent = new Counter('msg_sent');
const msgEchoed = new Counter('msg_echoed');
const wsErrors = new Counter('ws_errors');

export const options = {
  scenarios: {
    chat_load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '20s', target: USERS },
        { duration: '100s', target: USERS },
        { duration: '20s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    msg_latency: ['p(95)<500'],
    ws_errors: ['count==0'],
    msg_echoed: [`count>=${USERS * MSG_PER_USER * 0.95}`],
  },
};

export default function () {
  const username = `user_${__VU}_${__ITER}`;
  const url = `${BASE_URL}/ws/${encodeURIComponent(username)}`;
  const sentAt = {};

  const res = ws.connect(url, {}, function (socket) {
    socket.on('open', () => {
      let count = 0;
      const interval = socket.setInterval(() => {
        if (count >= MSG_PER_USER) {
          socket.clearInterval(interval);
          socket.close();
          return;
        }
        const id = `${__VU}_${count}_${Date.now()}`;
        sentAt[id] = Date.now();
        socket.send(JSON.stringify({ text: `msg ${id}` }));
        msgSent.add(1);
        count++;
      }, 800);
    });

    socket.on('message', (data) => {
      try {
        const msg = JSON.parse(data);
        if (msg.type === 'message' && msg.username === username) {
          const text = msg.text || '';
          const id = text.replace('msg ', '');
          if (sentAt[id]) {
            msgLatency.add(Date.now() - sentAt[id]);
            delete sentAt[id];
          }
          msgEchoed.add(1);
        }
      } catch (e) {
      }
    });

    socket.on('error', (e) => {
      if (e.error() !== 'websocket: close sent') {
        wsErrors.add(1);
        console.error(`VU ${__VU}: ${e.error()}`);
      }
    });

    socket.on('close', () => {});
  });

  check(res, { 'connected': (r) => r && r.status === 101 });
}