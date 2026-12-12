"""联调用的最小对手：建房/加入房间，按脚本落子，把收到的状态打到 stdout。

用法：
    python _peer.py --create --move 7,7 --delay 2 --hold 12
    python _peer.py --code AB12 --move 8,8 --delay 1 --hold 8
每一行输出都是 JSON，方便上层解析。
"""

import argparse
import base64
import json
import os
import socket
import struct
import sys
import time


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
    ap.add_argument("--port", type=int, default=8082)
    ap.add_argument("--create", action="store_true")
    ap.add_argument("--code")
    ap.add_argument("--move", default="")
    ap.add_argument("--delay", type=float, default=2.0)
    ap.add_argument("--hold", type=float, default=10.0)
    args = ap.parse_args()

    sock = connect(args.port)
    if args.create:
        send(sock, {"t": "create"})
    else:
        send(sock, {"t": "join", "code": args.code})

    started = time.time()
    move_sent = False
    while time.time() - started < args.hold:
        # 先看时间再读消息，避免一直没人说话就永远不下子
        if not move_sent and args.move and time.time() - started >= args.delay:
            x, y = (int(v) for v in args.move.split(","))
            send(sock, {"t": "move", "x": x, "y": y})
            move_sent = True
        try:
            msg = recv(sock, 0.3)
        except Exception:
            continue
        print(json.dumps(msg, ensure_ascii=False), flush=True)
    sock.close()


if __name__ == "__main__":
    main()
