import { useState, useRef, useEffect, useCallback } from 'react';

export default function App() {
  const [username, setUsername] = useState('');
  const [joined, setJoined] = useState(false);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const wsRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const connect = useCallback((name) => {
    const ws = new WebSocket(`ws://localhost:8000/ws/${encodeURIComponent(name)}`);

    ws.onopen = () => {
      setJoined(true);
      setError('');
    };

    ws.onmessage = (e) => {
      const data = JSON.parse(e.data);
      setMessages((prev) => [...prev, data]);
    };

    ws.onclose = (e) => {
      if (e.code === 1008) {
        setError('Имя занято');
        setJoined(false);
      } else {
        setError('Соединение потеряно');
        setJoined(false);
      }
    };

    ws.onerror = () => {
      setError('Ошибка подключения');
    };

    wsRef.current = ws;
  }, []);

  const handleJoin = (e) => {
    e.preventDefault();
    const name = username.trim();
    if (!name) return;
    connect(name);
  };

  const handleSend = (e) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg || !wsRef.current) return;
    wsRef.current.send(JSON.stringify({ text: msg }));
    setText('');
  };

  const handleLeave = () => {
    wsRef.current?.close();
    setJoined(false);
    setMessages([]);
    setUsername('');
  };

  if (!joined) {
    return (
      <div className="login">
        <h2>Войти в чат</h2>
        {error && <p className="error">{error}</p>}
        <form onSubmit={handleJoin}>
          <input
            type="text"
            placeholder="Ваше имя"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
          />
          <button type="submit">Войти</button>
        </form>
      </div>
    );
  }

  return (
    <div className="chat">
      <div className="chat-header">
        <span>{username}</span>
        <button onClick={handleLeave}>Выйти</button>
      </div>

      <div className="messages">
        {messages.map((m, i) => {
          if (m.type === 'system') {
            return (
              <div key={i} className="msg-system">
                {m.text}
              </div>
            );
          }
          const mine = m.username === username;
          return (
            <div key={i} className={`msg ${mine ? 'msg-mine' : 'msg-other'}`}>
              <span className="msg-user">{m.username}</span>
              <span className="msg-text">{m.text}</span>
              <span className="msg-time">{formatTime(m.timestamp)}</span>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form className="input-bar" onSubmit={handleSend}>
        <input
          type="text"
          placeholder="Сообщение..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus
        />
        <button type="submit">→</button>
      </form>
    </div>
  );
}

function formatTime(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}