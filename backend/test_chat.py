import json
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from main import app, manager


@pytest.fixture(autouse=True)
def clean_manager():
    manager.active_connections.clear()
    yield
    manager.active_connections.clear()


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def _drain_system(ws, count):
    for _ in range(count):
        msg = ws.receive_json()
        assert msg.get("type") == "system", f"Ожидалось system, получено: {msg}"



def test_1_1_connect_islam(client):
    with client.websocket_connect("/ws/Islam") as ws:
        assert "Islam" in manager.active_connections
        assert manager.active_connections["Islam"] is not None
        ws.send_json({"text": "привет"})


def test_1_2_disconnect_islam(client):
    with client.websocket_connect("/ws/Islam") as ws:
        assert "Islam" in manager.active_connections
        ws.close()
    assert "Islam" not in manager.active_connections


def test_1_3_broadcast_to_all(client):
    with client.websocket_connect("/ws/A") as ws_a, \
         client.websocket_connect("/ws/B") as ws_b, \
         client.websocket_connect("/ws/C") as ws_c:

        _drain_system(ws_a, 2)
        _drain_system(ws_b, 1)

        ws_a.send_json({"text": "всем привет"})

        for ws in (ws_a, ws_b, ws_c):
            msg = ws.receive_json()
            assert msg["type"] == "message"
            assert msg["username"] == "A"
            assert msg["text"] == "всем привет"


def test_1_4_broadcast_after_disconnect(client):
    with client.websocket_connect("/ws/A") as ws_a, \
         client.websocket_connect("/ws/B") as ws_b, \
         client.websocket_connect("/ws/C") as ws_c:

        _drain_system(ws_a, 2)
        _drain_system(ws_b, 1)

        ws_b.close()
        _drain_system(ws_a, 1)
        _drain_system(ws_c, 1)

        ws_a.send_json({"text": "после отключения"})

        for ws in (ws_a, ws_c):
            msg = ws.receive_json()
            assert msg["type"] == "message"
            assert msg["text"] == "после отключения"

        assert "B" not in manager.active_connections
        assert "A" in manager.active_connections
        assert "C" in manager.active_connections


def test_2_1_message_structure(client):
    with client.websocket_connect("/ws/Alice") as ws_a, \
         client.websocket_connect("/ws/Bob") as ws_b:

        _drain_system(ws_a, 1) 

        ws_a.send_json({"text": "hello"})

        msg = ws_b.receive_json()
        assert set(msg.keys()) >= {"type", "username", "text", "timestamp"}
        assert msg["type"] == "message"
        assert msg["username"] == "Alice"
        assert msg["text"] == "hello"


def test_2_2_timestamp_format(client):
    with client.websocket_connect("/ws/Alice") as ws_a, \
         client.websocket_connect("/ws/Bob") as ws_b:

        _drain_system(ws_a, 1)

        ws_a.send_json({"text": "one"})
        ws_a.send_json({"text": "two"})

        timestamps = []
        for _ in range(2):
            msg = ws_b.receive_json()
            ts = msg["timestamp"]
            parsed = datetime.fromisoformat(ts)
            assert parsed.tzinfo is not None
            timestamps.append(ts)

        assert len(timestamps[0]) == len(timestamps[1])
        assert timestamps[0][-6:] == timestamps[1][-6:]


def test_2_3_invalid_json(client):
    with client.websocket_connect("/ws/Alice") as ws_a, \
         client.websocket_connect("/ws/Bob") as ws_b:

        _drain_system(ws_a, 1)

        ws_a.send_text("{not a json")

        err = ws_a.receive_json()
        assert err["type"] == "system"

        assert "Alice" in manager.active_connections
        assert "Bob" in manager.active_connections

        ws_b.send_json({"text": "я жив"})
        msg = ws_b.receive_json()
        assert msg["type"] == "message"
        assert msg["text"] == "я жив"

def test_2_4_utf8_cyrillic_and_emoji(client):
    username = "Иван"
    text = "Привет, мир!"

    with client.websocket_connect(f"/ws/{username}") as ws_a, \
         client.websocket_connect("/ws/Bob") as ws_b:

        _drain_system(ws_a, 1)

        ws_a.send_json({"text": text})

        msg = ws_b.receive_json()
        assert msg["username"] == username
        assert msg["text"] == text

        assert username in manager.active_connections