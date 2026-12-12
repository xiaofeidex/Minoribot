"""五子棋联机服务（纯标准库，无需 pip 安装）。

启动：
    python gomoku_ws.py --port 8082

浏览器用 ws://<地址>:8082 连接，协议是 JSON 文本帧：

  客户端 → 服务端
    {"t":"create"}                    创建房间
    {"t":"join","code":"ABCD"}        加入房间
    {"t":"move","x":7,"y":7}          落子
    {"t":"restart"}                   再来一局
    {"t":"leave"}                     离开

  服务端 → 客户端
    {"t":"created","code":"ABCD"}     房间已建好，等你对手
    {"t":"joined","color":"black"}    入座成功（black 先手）
    {"t":"state", ...}                棋盘状态（每次变化都广播）
    {"t":"error","msg":"..."}         出错提示
    {"t":"peer","event":"left"}       对手离开

棋盘是 15×15，1=黑 2=白。服务端做全部校验：轮次、是否已有子、胜负。
"""

import argparse
import base64
import hashlib
import json
import random
import socket
import string
import struct
import sys
import threading
import time

N = 15
EMPTY, BLACK, WHITE = 0, 1, 2
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

lock = threading.RLock()
rooms = {}  # code -> Room


# --------------------------------------------------------------------------
# 极简 WebSocket 实现（RFC 6455 子集）
# --------------------------------------------------------------------------
def _recv_exact(sock, n):
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("连接已断开")
        buf += chunk
    return buf


def handshake(sock):
    data = b""
    while b"\r\n\r\n" not in data:
        chunk = sock.recv(4096)
        if not chunk:
            raise ConnectionError("握手失败")
        data += chunk
        if len(data) > 65536:
            raise ConnectionError("请求头过大")

    headers = {}
    for line in data.decode("latin-1").split("\r\n")[1:]:
        if ": " in line:
            k, v = line.split(": ", 1)
            headers[k.lower()] = v

    key = headers.get("sec-websocket-key")
    if not key:
        raise ConnectionError("缺少 Sec-WebSocket-Key")

    accept = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
    sock.sendall(
        (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
        ).encode()
    )


def recv_frame(sock):
    b1, b2 = _recv_exact(sock, 2)
    opcode = b1 & 0x0F
    masked = b2 & 0x80
    length = b2 & 0x7F
    if length == 126:
        length = struct.unpack(">H", _recv_exact(sock, 2))[0]
    elif length == 127:
        length = struct.unpack(">Q", _recv_exact(sock, 8))[0]
    if length > 1 << 20:
        raise ConnectionError("帧过大")
    mask = _recv_exact(sock, 4) if masked else b"\x00\x00\x00\x00"
    payload = bytearray(_recv_exact(sock, length)) if length else bytearray()
    if masked:
        for i in range(len(payload)):
            payload[i] ^= mask[i % 4]
    return opcode, bytes(payload)


def send_frame(sock, text):
    payload = text.encode("utf-8")
    header = bytearray([0x81])
    n = len(payload)
    if n < 126:
        header.append(n)
    elif n < 65536:
        header.append(126)
        header += struct.pack(">H", n)
    else:
        header.append(127)
        header += struct.pack(">Q", n)
    sock.sendall(bytes(header) + payload)


def send_close(sock):
    try:
        sock.sendall(b"\x88\x00")
    except OSError:
        pass


# --------------------------------------------------------------------------
# 游戏逻辑
# --------------------------------------------------------------------------
def new_board():
    return [[EMPTY] * N for _ in range(N)]


def winner_at(board, x, y, p):
    for dx, dy in ((1, 0), (0, 1), (1, 1), (1, -1)):
        count = 1
        for sign in (1, -1):
            cx, cy = x + dx * sign, y + dy * sign
            while 0 <= cx < N and 0 <= cy < N and board[cy][cx] == p:
                count += 1
                cx += dx * sign
                cy += dy * sign
        if count >= 5:
            return True
    return False


class Player:
    def __init__(self, sock, addr):
        self.sock = sock
        self.addr = addr
        self.color = None
        self.room = None
        self.alive = True
        self.send_lock = threading.Lock()

    def send(self, obj):
        if not self.alive:
            return
        try:
            with self.send_lock:
                send_frame(self.sock, json.dumps(obj, ensure_ascii=False))
        except Exception:
            self.alive = False


class Room:
    def __init__(self, code):
        self.code = code
        self.board = new_board()
        self.turn = BLACK
        self.over = False
        self.winner = None
        self.moves = []
        self.players = {BLACK: None, WHITE: None}
        self.created_at = time.time()

    def reset(self):
        self.board = new_board()
        self.turn = BLACK
        self.over = False
        self.winner = None
        self.moves = []

    def state(self):
        return {
            "t": "state",
            "code": self.code,
            "board": self.board,
            "turn": self.turn,
            "over": self.over,
            "winner": self.winner,
            "moves": self.moves,
            "players": {
                "black": bool(self.players[BLACK] and self.players[BLACK].alive),
                "white": bool(self.players[WHITE] and self.players[WHITE].alive),
            },
        }

    def broadcast(self):
        payload = self.state()
        for p in self.players.values():
            if p:
                p.send(payload)

    def other(self, player):
        other_color = WHITE if player.color == BLACK else BLACK
        return self.players[other_color]


def make_code():
    while True:
        code = "".join(random.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(4))
        if code not in rooms:
            return code


# --------------------------------------------------------------------------
# 连接处理
# --------------------------------------------------------------------------
def handle_message(player, msg):
    t = msg.get("t")

    if t == "create":
        with lock:
            code = make_code()
            room = Room(code)
            rooms[code] = room
            room.players[BLACK] = player
            player.color = BLACK
            player.room = room
        player.send({"t": "created", "code": code})
        player.send({"t": "joined", "color": "black"})
        room.broadcast()
        return

    if t == "join":
        code = str(msg.get("code", "")).strip().upper()
        with lock:
            room = rooms.get(code)
            if not room:
                player.send({"t": "error", "msg": "房间不存在"})
                return
            if room.players[BLACK] is None:
                room.players[BLACK] = player
                room.turn = BLACK
            elif room.players[WHITE] is None:
                room.players[WHITE] = player
            else:
                player.send({"t": "error", "msg": "房间已满"})
                return
            player.color = WHITE if room.players[WHITE] is player else BLACK
            player.room = room
        player.send({"t": "joined", "color": "white" if player.color == WHITE else "black"})
        room.broadcast()
        return

    room = player.room
    if not room:
        player.send({"t": "error", "msg": "还没进房间"})
        return

    if t == "move":
        with lock:
            if room.over:
                player.send({"t": "error", "msg": "这局已经结束了"})
                return
            if player.color != room.turn:
                player.send({"t": "error", "msg": "还没轮到你"})
                return
            try:
                x, y = int(msg.get("x")), int(msg.get("y"))
            except (TypeError, ValueError):
                return
            if not (0 <= x < N and 0 <= y < N):
                return
            if room.board[y][x] != EMPTY:
                player.send({"t": "error", "msg": "这里已经有子了"})
                return

            room.board[y][x] = player.color
            room.moves.append({"x": x, "y": y, "p": player.color})

            if winner_at(room.board, x, y, player.color):
                room.over = True
                room.winner = player.color
            elif len(room.moves) >= N * N:
                room.over = True
                room.winner = 0
            else:
                room.turn = WHITE if room.turn == BLACK else BLACK
        room.broadcast()
        return

    if t == "restart":
        with lock:
            if not room.players[BLACK] or not room.players[WHITE]:
                player.send({"t": "error", "msg": "还没等到对手"})
                return
            room.reset()
        room.broadcast()
        return

    if t == "leave":
        raise ConnectionError("主动离开")


def serve_player(sock, addr):
    player = Player(sock, addr)
    try:
        handshake(sock)
        sock.settimeout(None)
        while True:
            opcode, payload = recv_frame(sock)
            if opcode == 0x8:  # close
                break
            if opcode == 0x9:  # ping
                continue
            if opcode not in (0x1, 0x2):
                continue
            try:
                msg = json.loads(payload.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                continue
            handle_message(player, msg)
    except Exception:
        pass
    finally:
        player.alive = False
        room = player.room
        if room:
            with lock:
                for color in (BLACK, WHITE):
                    if room.players[color] is player:
                        room.players[color] = None
                still_in = any(p and p.alive for p in room.players.values())
                if not still_in:
                    rooms.pop(room.code, None)
            for p in room.players.values():
                if p and p.alive:
                    p.send({"t": "peer", "event": "left"})
                    p.send(room.state())
        send_close(sock)
        try:
            sock.close()
        except OSError:
            pass


def main():
    ap = argparse.ArgumentParser(description="花花Bot 五子棋联机服务")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8082)
    args = ap.parse_args()

    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((args.host, args.port))
    srv.listen(64)

    print("=" * 46, flush=True)
    print(" 花花Bot · 五子棋联机服务", flush=True)
    print(f" 监听：ws://{args.host}:{args.port}", flush=True)
    print(" 按 Ctrl + C 停止", flush=True)
    print("=" * 46, flush=True)

    try:
        while True:
            conn, addr = srv.accept()
            threading.Thread(target=serve_player, args=(conn, addr), daemon=True).start()
    except KeyboardInterrupt:
        print("\n已停止", flush=True)
    finally:
        srv.close()


if __name__ == "__main__":
    main()
