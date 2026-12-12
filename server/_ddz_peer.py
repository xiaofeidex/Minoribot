"""斗地主自动玩家（联调/演示用）。

用法：
    python _ddz_peer.py --create --auto            # 建房并自动玩
    python _ddz_peer.py --code AB12 --auto --nobid # 加入并自动玩，但不抢地主

每行 stdout 输出一条收到的 JSON 消息。
"""

import argparse
import base64
import json
import os
import socket
import struct
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import doudizhu_ws as dz  # noqa: E402


def connect(port):
    sock = socket.create_connection(("127.0.0.1", port), timeout=15)
    key = base64.b64encode(os.urandom(16)).decode()
    sock.sendall(
        (
            f"GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
            "Upgrade: websocket\r\nConnection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
        ).encode()
    )
    buf = b""
    while b"\r\n\r\n" not in buf:
        buf += sock.recv(1024)
    return sock


def send(sock, obj):
    data = json.dumps(obj).encode()
    mask = os.urandom(4)
    header = bytearray([0x81])
    n = len(data)
    if n < 126:
        header.append(0x80 | n)
    else:
        header.append(0x80 | 126)
        header += struct.pack(">H", n)
    header += mask
    sock.sendall(bytes(header) + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))


def recv(sock, timeout=1.0):
    sock.settimeout(timeout)
    b1, b2 = exact(sock, 2)
    length = b2 & 0x7F
    if length == 126:
        length = struct.unpack(">H", exact(sock, 2))[0]
    elif length == 127:
        length = struct.unpack(">Q", exact(sock, 8))[0]
    return json.loads(exact(sock, length).decode())


def exact(sock, n):
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("closed")
        buf += chunk
    return buf


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8083)
    ap.add_argument("--create", action="store_true")
    ap.add_argument("--code")
    ap.add_argument("--auto", action="store_true")
    ap.add_argument("--nobid", action="store_true")
    ap.add_argument("--ready", action="store_true", default=True)
    ap.add_argument("--hold", type=float, default=40.0)
    args = ap.parse_args()

    sock = connect(args.port)
    if args.create:
        send(sock, {"t": "create"})
    else:
        send(sock, {"t": "join", "code": args.code})

    me = None
    hand = []
    last_combo = None
    last_seat = None
    started = time.time()
    acted_turn = None

    while time.time() - started < args.hold:
        try:
            msg = recv(sock, 0.35)
        except Exception:
            continue
        print(json.dumps(msg, ensure_ascii=False), flush=True)

        t = msg.get("t")
        if t in ("created", "joined", "lobby"):
            me = msg.get("seat", msg.get("you", me))
            if t == "lobby" and args.ready and msg.get("phase") == "lobby" and me is not None:
                seats = msg.get("seats", [])
                mine = seats[me] if me < len(seats) else None
                # 只看自己有没有准备，别人准没准备与我无关
                if mine and mine.get("online") and not mine.get("ready"):
                    send(sock, {"t": "ready", "value": True})
        elif t == "bid_start":
            hand = msg["hand"]
        elif t == "bid_turn":
            if msg["seat"] == me:
                send(sock, {"t": "bid", "grab": not args.nobid})
        elif t == "hand":
            hand = msg["cards"]
        elif t == "play_start":
            last_combo = None
            last_seat = None
        elif t == "played":
            last_combo = msg.get("combo")
            last_seat = msg.get("seat")
        elif t == "free":
            last_combo = None
        elif t == "turn" and args.auto:
            if msg["seat"] == me and acted_turn != time.time():
                acted_turn = time.time()
                play_auto(sock, hand, last_combo, last_seat, me)


def play_auto(sock, hand, last_combo, last_seat, me):
    """简单策略：自由出牌打最小的单张；跟上家就找更大的单张，没有就不要。"""
    if not hand:
        return
    ordered = sorted(hand, key=dz.card_value)

    if last_combo is None or last_seat == me:
        send(sock, {"t": "play", "cards": [ordered[0]]})
        return

    if last_combo["type"] == "single":
        bigger = [c for c in ordered if dz.card_value(c) > last_combo["main"]]
        if bigger:
            send(sock, {"t": "play", "cards": [bigger[0]]})
            return
    send(sock, {"t": "pass"})


if __name__ == "__main__":
    main()
