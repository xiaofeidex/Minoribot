"""五子棋联机服务的自动化测试（纯标准库）。

用法：
    python test_gomoku_ws.py            # 自动起服务、跑完关掉
"""

import base64
import json
import os
import socket
import struct
import subprocess
import sys
import threading
import time
from pathlib import Path

HERE = Path(__file__).parent
PY = sys.executable
PORT = 8098


class Client:
    """极简 WebSocket 客户端。"""

    def __init__(self, port=PORT):
        self.sock = socket.create_connection(("127.0.0.1", port), timeout=10)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (
            f"GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
            "Upgrade: websocket\r\nConnection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.sock.recv(1024)
        assert b"101" in buf.split(b"\r\n")[0], buf[:60]

    def send(self, obj):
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
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        self.sock.sendall(bytes(header) + masked)

    def recv(self, timeout=5):
        self.sock.settimeout(timeout)
        b1, b2 = self._exact(2)
        length = b2 & 0x7F
        if length == 126:
            length = struct.unpack(">H", self._exact(2))[0]
        elif length == 127:
            length = struct.unpack(">Q", self._exact(8))[0]
        payload = self._exact(length)
        return json.loads(payload.decode())

    def _exact(self, n):
        buf = b""
        while len(buf) < n:
            chunk = self.sock.recv(n - len(buf))
            if not chunk:
                raise ConnectionError("closed")
            buf += chunk
        return buf

    def wait_for(self, t, timeout=5):
        deadline = time.time() + timeout
        while time.time() < deadline:
            msg = self.recv(max(0.5, deadline - time.time()))
            if msg.get("t") == t:
                return msg
        raise AssertionError(f"等不到 {t}")

    def drain(self, timeout=0.4):
        """把积压的消息读掉，避免拿到旧状态。"""
        try:
            while True:
                self.recv(timeout)
        except Exception:
            pass

    def wait_state(self, pred=lambda s: True, timeout=6):
        deadline = time.time() + timeout
        while time.time() < deadline:
            msg = self.recv(max(0.5, deadline - time.time()))
            if msg.get("t") == "state" and pred(msg):
                return msg
        raise AssertionError("等不到匹配的 state")

    def close(self):
        try:
            self.sock.close()
        except OSError:
            pass


def main():
    proc = subprocess.Popen(
        [PY, str(HERE / "gomoku_ws.py"), "--port", str(PORT)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(1.2)

    ok = True

    def check(name, cond, extra=""):
        nonlocal ok
        print(f"{'[OK]  ' if cond else '[FAIL]'} {name} {extra}")
        ok = ok and cond

    try:
        # 1. 建房 + 加入
        a = Client()
        a.send({"t": "create"})
        created = a.wait_for("created")
        code = created["code"]
        check("创建房间并拿到房间号", bool(code) and len(code) == 4, code)

        b = Client()
        b.send({"t": "join", "code": code})
        joined = b.wait_for("joined")
        check("对手加入成功", joined["color"] == "white", joined["color"])

        # 2. 黑方先下，白方抢下应被拒绝
        a.drain()
        b.drain()
        a.send({"t": "move", "x": 7, "y": 7})
        st = a.wait_state(lambda s: len(s["moves"]) == 1)
        check("黑子落到棋盘上", st["board"][7][7] == 1, str(st["board"][7][7]))
        check("轮到白方", st["turn"] == 2, str(st["turn"]))

        a.drain()
        a.send({"t": "move", "x": 0, "y": 0})
        err = a.wait_for("error")
        check("没轮到时不能落子", "轮" in err.get("msg", ""), err.get("msg"))

        # 3. 白方正常落子
        b.send({"t": "move", "x": 8, "y": 8})
        st = b.wait_state(lambda s: len(s["moves"]) == 2)
        check("白子落下", st["board"][8][8] == 2)

        # 4. 重复落子被拒
        a.drain()
        a.send({"t": "move", "x": 8, "y": 8})
        err = a.wait_for("error")
        check("已有子的位置不能下", "已经" in err.get("msg", ""), err.get("msg"))

        # 5. 黑方连成五子
        final = st
        for i in range(1, 5):
            a.drain()
            a.send({"t": "move", "x": 7 + i, "y": 7})
            final = a.wait_state(lambda s: not s["over"] or s["winner"])
            if final["over"]:
                break
            b.drain()
            b.send({"t": "move", "x": i, "y": 0})
            b.wait_state(lambda s: not s["over"])
        check("五连判胜", final["over"] and final["winner"] == 1, f"winner={final['winner']}")

        # 6. 结束后不能再落子
        b.drain()
        b.send({"t": "move", "x": 5, "y": 5})
        err = b.wait_for("error")
        check("结束后不能继续落子", "结束" in err.get("msg", ""), err.get("msg"))

        # 7. 重开
        a.drain()
        a.send({"t": "restart"})
        st = a.wait_state(lambda s: not s["over"] and s["turn"] == 1)
        check("重开后棋盘清空", not st["over"] and st["turn"] == 1 and sum(sum(r) for r in st["board"]) == 0)

        # 8. 对手离开通知
        b.close()
        peer = a.wait_for("peer", timeout=6)
        check("对手离开会收到通知", peer.get("event") == "left", str(peer))

        a.close()
        return 0 if ok else 1
    finally:
        proc.terminate()


if __name__ == "__main__":
    sys.exit(main())
