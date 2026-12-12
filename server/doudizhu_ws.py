"""斗地主联机服务（3 人局，纯标准库）。

启动：
    python doudizhu_ws.py --port 8083

协议见文件底部注释。房间支持 3 个座位 + 准备状态，后续加别的三人游戏可以照这个结构来。
"""

import argparse
import json
import random
import socket
import threading
import time

from wsutil import handshake, recv_frame, send_frame, send_close

MAX_SEATS = 3
TURN_SECONDS = 20  # 每次行动的时间限制

# 牌面：0-51 是 4 种花色 × 13 个点数，52 小王 53 大王
SUITS = ["♠", "♥", "♣", "♦"]
RANKS = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"]
JOKER_SMALL, JOKER_BIG = 52, 53


def card_value(cid):
    """比大小用的点数：3..15（2=15），小王 16，大王 17。"""
    if cid == JOKER_SMALL:
        return 16
    if cid == JOKER_BIG:
        return 17
    return cid % 13 + 3


def card_label(cid):
    if cid == JOKER_SMALL:
        return "小王"
    if cid == JOKER_BIG:
        return "大王"
    return SUITS[cid // 13] + RANKS[cid % 13]


def card_rank(cid):
    if cid == JOKER_SMALL:
        return "小王"
    if cid == JOKER_BIG:
        return "大王"
    return RANKS[cid % 13]


# --------------------------------------------------------------------------
# 牌型判定
# --------------------------------------------------------------------------
TYPE_NAMES = {
    "single": "单张",
    "pair": "对子",
    "trio": "三张",
    "trio1": "三带一",
    "trio2": "三带二",
    "straight": "顺子",
    "dstraight": "连对",
    "plane": "飞机",
    "plane1": "飞机带单",
    "four2": "四带二",
    "bomb": "炸弹",
    "rocket": "王炸",
}


def _groups(values):
    """把点数列表按出现次数分组：{点数: 张数}"""
    out = {}
    for v in values:
        out[v] = out.get(v, 0) + 1
    return out


def analyze(cards):
    """识别牌型，返回 {type, main, len, cards} 或 None（非法）。"""
    if not cards:
        return None
    cards = sorted(cards)
    values = sorted(card_value(c) for c in cards)
    n = len(cards)
    g = _groups(values)
    counts = sorted(g.values(), reverse=True)
    keys = sorted(g.keys())

    # 王炸
    if n == 2 and JOKER_SMALL in cards and JOKER_BIG in cards:
        return {"type": "rocket", "main": 17, "len": 2, "cards": cards}

    # 炸弹
    if n == 4 and counts == [4]:
        return {"type": "bomb", "main": keys[0], "len": 4, "cards": cards}

    if n == 1:
        return {"type": "single", "main": values[0], "len": 1, "cards": cards}

    if n == 2 and counts == [2]:
        return {"type": "pair", "main": keys[0], "len": 2, "cards": cards}

    if n == 3 and counts == [3]:
        return {"type": "trio", "main": keys[0], "len": 3, "cards": cards}

    if n == 4 and counts == [3, 1]:
        main = [v for v, c in g.items() if c == 3][0]
        return {"type": "trio1", "main": main, "len": 4, "cards": cards}

    if n == 5 and counts == [3, 2]:
        main = [v for v, c in g.items() if c == 3][0]
        return {"type": "trio2", "main": main, "len": 5, "cards": cards}

    # 顺子：5 张以上连续单牌，不含 2 和王
    if n >= 5 and counts == [1] * n and keys[-1] <= 14 and keys[-1] - keys[0] == n - 1:
        return {"type": "straight", "main": keys[-1], "len": n, "cards": cards}

    # 连对：3 对以上连续，不含 2 和王
    if n >= 6 and n % 2 == 0 and all(c == 2 for c in counts) and len(keys) == n // 2:
        if keys[-1] <= 14 and keys[-1] - keys[0] == len(keys) - 1:
            return {"type": "dstraight", "main": keys[-1], "len": n, "cards": cards}

    # 飞机（连续三张，不带）
    if n >= 6 and n % 3 == 0 and all(c == 3 for c in counts) and len(keys) == n // 3:
        if keys[-1] <= 14 and keys[-1] - keys[0] == len(keys) - 1:
            return {"type": "plane", "main": keys[-1], "len": n, "cards": cards}

    # 飞机带单：n = 4k，k 个连续三张 + k 张单
    if n >= 8 and n % 4 == 0:
        k = n // 4
        trios = sorted([v for v, c in g.items() if c >= 3])
        if len(trios) >= k and any(
            trios[i + k - 1] - trios[i] == k - 1 and trios[i + k - 1] <= 14
            for i in range(len(trios) - k + 1)
        ):
            # 允许带的数量凑齐即可（含拆开的单张）
            return {"type": "plane1", "main": trios[-1], "len": n, "cards": cards}

    # 四带二（两个单张）
    if n == 6 and sorted(g.values(), reverse=True)[:1] == [4]:
        main = [v for v, c in g.items() if c == 4][0]
        return {"type": "four2", "main": main, "len": 6, "cards": cards}

    return None


def beats(a, b):
    """a 能否压过 b（b 为上家牌型，None 表示自由出牌）。"""
    if a is None:
        return False
    if b is None:
        return True
    if a["type"] == "rocket":
        return True
    if b["type"] == "rocket":
        return False
    if a["type"] == "bomb" and b["type"] != "bomb":
        return True
    if a["type"] != "bomb" and b["type"] == "bomb":
        return False
    if a["type"] != b["type"] or a["len"] != b["len"]:
        return False
    return a["main"] > b["main"]


# --------------------------------------------------------------------------
# 机器人出牌：能找到最小可压的牌就打，找不到就过
# --------------------------------------------------------------------------
def _by_value(hand):
    return sorted(hand, key=card_value)


def find_play(hand, last):
    """返回要出的牌列表，None 表示过。"""
    if not hand:
        return None
    cards = _by_value(hand)

    if last is None:
        # 自由出牌：先出最小的单张，手里牌少时优先出大牌
        return [cards[0]]

    kind = last["type"]
    main = last["main"]

    if kind == "single":
        for c in cards:
            if card_value(c) > main:
                return [c]
    elif kind == "pair":
        g = _groups([card_value(c) for c in cards])
        for v in sorted(g):
            if g[v] >= 2 and v > main:
                sel = [c for c in cards if card_value(c) == v][:2]
                return sel
    elif kind in ("trio", "trio1", "trio2"):
        g = _groups([card_value(c) for c in cards])
        for v in sorted(g):
            if g[v] >= 3 and v > main:
                trio = [c for c in cards if card_value(c) == v][:3]
                if kind == "trio":
                    return trio
                need = 1 if kind == "trio1" else 2
                rest = [c for c in cards if card_value(c) != v]
                # 带牌尽量挑最小的
                if len(rest) >= need:
                    return trio + rest[:need]
    elif kind == "straight":
        n = last["len"]
        vals = sorted({card_value(c) for c in cards if card_value(c) <= 14})
        for start in range(3, 15 - n + 1):
            if start + n - 1 > main:
                seq = list(range(start, start + n))
                if all(v in vals for v in seq):
                    return [next(c for c in cards if card_value(c) == v) for v in seq]
    elif kind == "dstraight":
        n = len(last["len"] and []) or 0
        pairs_needed = last["len"] // 2
        g = _groups([card_value(c) for c in cards])
        for start in range(3, 15 - pairs_needed + 1):
            seq = list(range(start, start + pairs_needed))
            if seq[-1] > main and all(g.get(v, 0) >= 2 for v in seq):
                out = []
                for v in seq:
                    out += [c for c in cards if card_value(c) == v][:2]
                return out

    # 兜底：炸弹 / 王炸
    g = _groups([card_value(c) for c in cards])
    for v in sorted(g):
        if g[v] == 4:
            return [c for c in cards if card_value(c) == v]
    if JOKER_SMALL in cards and JOKER_BIG in cards:
        return [JOKER_SMALL, JOKER_BIG]
    return None


def bot_should_grab(hand):
    """手牌里大牌多就抢地主。"""
    big = sum(1 for c in hand if card_value(c) >= 15)
    bombs = sum(1 for v, n in _groups([card_value(c) for c in hand]).items() if n == 4)
    return big >= 2 or bombs >= 1


# --------------------------------------------------------------------------
# 房间
# --------------------------------------------------------------------------
class Player:
    def __init__(self, sock, addr):
        self.sock = sock
        self.addr = addr
        self.seat = None
        self.room = None
        self.alive = True
        self.ready = False
        self.lock = threading.Lock()

    def send(self, obj):
        if not self.alive:
            return
        try:
            with self.lock:
                send_frame(self.sock, json.dumps(obj, ensure_ascii=False))
        except Exception:
            self.alive = False


class Bot:
    """座位上的机器人：不发消息，只占位。"""

    def __init__(self, seat):
        self.seat = seat
        self.room = None
        self.alive = True
        self.ready = True

    def send(self, obj):
        pass


class Room:
    def __init__(self, code):
        self.code = code
        self.seats = [None] * MAX_SEATS
        self.hands = [[] for _ in range(MAX_SEATS)]
        self.bottom = []
        self.landlord = None
        self.turn = 0
        self.last_play = None  # {seat, combo}
        self.pass_count = 0
        self.phase = "lobby"  # lobby | bid | play | over
        self.bid_index = 0
        self.bid_round = 0
        self.winner = None
        self.log = []
        self.bots = set()  # 机器人座位号
        self.turn_token = 0
        self.turn_deadline = 0

    # ---- 座位 ----
    def occupied(self):
        return [i for i, p in enumerate(self.seats) if p]

    def find_seat(self, player):
        for i, p in enumerate(self.seats):
            if p is player:
                return i
        return None

    def lobby_state(self):
        return {
            "t": "lobby",
            "code": self.code,
            "phase": self.phase,
            "seats": [
                {"online": bool(p and p.alive), "ready": bool(p and p.ready)} for p in self.seats
            ],
        }

    def broadcast(self, extra=None):
        base = self.lobby_state()
        for i, p in enumerate(self.seats):
            if not p:
                continue
            payload = dict(base)
            payload["you"] = i
            if extra:
                payload.update(extra)
            p.send(payload)

    # ---- 回合倒计时 ----
    def arm_timer(self, seconds=TURN_SECONDS):
        """给当前行动方上倒计时，超时自动处理。"""
        self.turn_token += 1
        token = self.turn_token
        self.turn_deadline = int(time.time() * 1000) + seconds * 1000
        threading.Timer(seconds, lambda: self._timeout(token)).start()

    def _timeout(self, token):
        with lock:
            if token != self.turn_token:
                return
            if self.phase == "bid":
                self.do_bid(self.bid_index, False)
            elif self.phase == "play":
                leading = self.last_play is None or self.last_play["seat"] == self.turn
                if leading:
                    cards = find_play(self.hands[self.turn], None)
                    ok, _ = self.play(self.turn, cards) if cards else (False, None)
                    if not ok:
                        self.do_pass(self.turn)
                else:
                    self.do_pass(self.turn)

    # ---- 机器人 ----
    def add_bot(self, seat):
        bot = Bot(seat)
        bot.room = self
        self.seats[seat] = bot
        self.bots.add(seat)

    def schedule_bot(self, delay=0.55):
        """轮到机器人就延迟一步自动行动。"""
        if self.phase == "bid":
            seat = self.bid_index
            if seat in self.bots:
                threading.Timer(delay, lambda: self._bot_bid(seat)).start()
        elif self.phase == "play":
            seat = self.turn
            if seat in self.bots:
                threading.Timer(delay, lambda: self._bot_play(seat)).start()

    def _bot_bid(self, seat):
        with lock:
            if self.phase != "bid" or self.bid_index != seat:
                return
            self.do_bid(seat, bot_should_grab(self.hands[seat]))

    def _bot_play(self, seat):
        with lock:
            if self.phase != "play" or self.turn != seat:
                return
            hand = self.hands[seat]
            last = None
            if self.last_play and self.last_play["seat"] != seat:
                last = self.last_play["combo"]
            cards = find_play(hand, last)
            if cards:
                ok, _err = self.play(seat, cards)
                if not ok:
                    self.do_pass(seat)
            else:
                self.do_pass(seat)

    # ---- 发牌 ----
    def deal(self):
        deck = list(range(54))
        random.shuffle(deck)
        self.hands = [sorted(deck[i * 17 : (i + 1) * 17], key=card_value, reverse=True) for i in range(3)]
        self.bottom = sorted(deck[51:], key=card_value, reverse=True)
        self.landlord = None
        self.turn = 0
        self.last_play = None
        self.pass_count = 0
        self.phase = "bid"
        self.bid_index = 0
        self.winner = None
        self.log = []

    def start_bid(self):
        self.deal()
        for i, p in enumerate(self.seats):
            if p:
                p.send({"t": "bid_start", "hand": self.hands[i], "seat": i})
        self.arm_timer()
        self.broadcast({"t": "bid_turn", "seat": self.bid_index, "deadline": self.turn_deadline})
        self.schedule_bot()

    def do_bid(self, seat, grab):
        if self.phase != "bid" or seat != self.bid_index:
            return
        if grab:
            self.landlord = seat
            self.turn = seat
            self.phase = "play"
            self.hands[seat] = sorted(self.hands[seat] + self.bottom, key=card_value, reverse=True)
            self.arm_timer()
            self.broadcast(
                {
                    "t": "play_start",
                    "landlord": seat,
                    "turn": self.turn,
                    "bottom": self.bottom,
                    "counts": [len(h) for h in self.hands],
                    "landlord_hand_size": len(self.hands[seat]),
                    "deadline": self.turn_deadline,
                }
            )
            for i, p in enumerate(self.seats):
                if p:
                    p.send({"t": "hand", "cards": self.hands[i]})
            self.schedule_bot()
            return

        self.bid_index += 1
        self.bid_round += 1
        if self.bid_index >= MAX_SEATS:
            self.schedule_bot()
            # 一轮没人抢：重发
            self.start_bid()
            return
        self.arm_timer()
        self.broadcast({"t": "bid_turn", "seat": self.bid_index, "deadline": self.turn_deadline})
        self.schedule_bot()

    # ---- 出牌 ----
    def play(self, seat, cards):
        if self.phase != "play" or seat != self.turn:
            return False, "还没轮到你"
        hand = self.hands[seat]
        if len(set(cards)) != len(cards) or any(c not in hand for c in cards):
            return False, "你手里没有这些牌"

        combo = analyze(cards)
        if not combo:
            return False, "这个牌型不合法"

        if self.last_play and self.last_play["seat"] != seat:
            if not beats(combo, self.last_play["combo"]):
                return False, "压不过上家"

        for c in cards:
            hand.remove(c)

        self.last_play = {"seat": seat, "combo": combo, "cards": cards}
        self.pass_count = 0
        self.log.append({"seat": seat, "cards": cards, "type": combo["type"]})

        self.broadcast(
            {
                "t": "played",
                "seat": seat,
                "cards": cards,
                "combo": combo,
                "counts": [len(h) for h in self.hands],
                "turn": (seat + 1) % MAX_SEATS,
            }
        )

        if not hand:
            self.phase = "over"
            self.winner = "landlord" if seat == self.landlord else "farmer"
            self.broadcast(
                {
                    "t": "over",
                    "winner": self.winner,
                    "seat": seat,
                    "landlord": self.landlord,
                    "hands": self.hands,
                }
            )
            return True, None

        self.turn = (seat + 1) % MAX_SEATS
        self.arm_timer()
        self.broadcast({"t": "turn", "seat": self.turn, "counts": [len(h) for h in self.hands], "deadline": self.turn_deadline})
        self.schedule_bot()
        return True, None

    def do_pass(self, seat):
        if self.phase != "play" or seat != self.turn:
            return False, "还没轮到你"
        if not self.last_play or self.last_play["seat"] == seat:
            return False, "你是本轮首出，必须出牌"

        self.pass_count += 1
        self.turn = (seat + 1) % MAX_SEATS
        self.broadcast({"t": "passed", "seat": seat, "turn": self.turn})

        # 两家都过：回到最后出牌的人自由出牌
        if self.pass_count >= 2:
            self.pass_count = 0
            owner = self.last_play["seat"]
            self.last_play = None
            self.turn = owner
            self.arm_timer()
            self.broadcast({"t": "free", "seat": owner, "deadline": self.turn_deadline})
        self.schedule_bot()
        return True, None


rooms = {}
lock = threading.RLock()


def make_code():
    while True:
        code = "".join(random.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(4))
        if code not in rooms:
            return code


# --------------------------------------------------------------------------
# 消息处理
# --------------------------------------------------------------------------
def handle(player, msg):
    t = msg.get("t")

    if t == "create":
        with lock:
            code = make_code()
            room = Room(code)
            rooms[code] = room
            room.seats[0] = player
            player.seat = 0
            player.room = room
            # 机器人房：剩下的座位直接坐满 AI
            try:
                bots = max(0, min(2, int(msg.get("bots", 0))))
            except (TypeError, ValueError):
                bots = 0
            for i in range(1, 1 + bots):
                room.add_bot(i)
        player.send({"t": "created", "code": code, "seat": 0})
        room.broadcast()
        return

    if t == "join":
        code = str(msg.get("code", "")).strip().upper()
        with lock:
            room = rooms.get(code)
            if not room:
                player.send({"t": "error", "msg": "房间不存在"})
                return
            if room.phase != "lobby":
                player.send({"t": "error", "msg": "这局已经开始了"})
                return
            seat = next((i for i in range(MAX_SEATS) if room.seats[i] is None), None)
            if seat is None:
                player.send({"t": "error", "msg": "房间满了"})
                return
            room.seats[seat] = player
            player.seat = seat
            player.room = room
        player.send({"t": "joined", "seat": seat, "code": code})
        room.broadcast()
        return

    room = player.room
    if not room:
        player.send({"t": "error", "msg": "还没进房间"})
        return
    seat = room.find_seat(player)

    if t == "ready":
        with lock:
            player.ready = bool(msg.get("value", True))
            ready_count = sum(1 for p in room.seats if p and p.ready)
            seated = len(room.occupied())
            if room.phase == "lobby" and seated == MAX_SEATS and ready_count == MAX_SEATS:
                room.start_bid()
            else:
                room.broadcast()
        return

    if t == "bid":
        with lock:
            room.do_bid(seat, bool(msg.get("grab")))
        return

    if t == "play":
        with lock:
            ok, err = room.play(seat, [int(c) for c in msg.get("cards", [])])
        if not ok:
            player.send({"t": "error", "msg": err, "kind": "play"})
        return

    if t == "pass":
        with lock:
            ok, err = room.do_pass(seat)
        if not ok:
            player.send({"t": "error", "msg": err, "kind": "pass"})
        return

    if t == "again":
        with lock:
            for i, p in enumerate(room.seats):
                if not p:
                    continue
                # 机器人永远准备好，只重置真人
                p.ready = i in room.bots
            room.phase = "lobby"
            room.hands = [[] for _ in range(MAX_SEATS)]
            room.bottom = []
            room.landlord = None
            room.winner = None
            room.last_play = None
        room.broadcast()
        return

    if t == "leave":
        raise ConnectionError("主动离开")


def serve(sock, addr):
    player = Player(sock, addr)
    try:
        handshake(sock)
        while True:
            opcode, payload = recv_frame(sock)
            if opcode == 0x8:
                break
            if opcode == 0x9:
                continue
            if opcode not in (0x1, 0x2):
                continue
            try:
                msg = json.loads(payload.decode("utf-8"))
            except Exception:
                continue
            handle(player, msg)
    except Exception:
        pass
    finally:
        player.alive = False
        room = player.room
        if room:
            with lock:
                seat = room.find_seat(player)
                if seat is not None:
                    room.seats[seat] = None
                    player.ready = False
                if not any(room.seats):
                    rooms.pop(room.code, None)
                else:
                    if room.phase != "lobby":
                        # 有人掉线，本局作废
                        room.phase = "lobby"
                        room.hands = [[] for _ in range(MAX_SEATS)]
                        room.last_play = None
            room.broadcast({"t": "peer", "event": "left", "seat": seat})
        send_close(sock)
        try:
            sock.close()
        except OSError:
            pass


def main():
    ap = argparse.ArgumentParser(description="花花Bot 斗地主联机服务")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8083)
    args = ap.parse_args()

    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((args.host, args.port))
    srv.listen(64)

    print("=" * 46, flush=True)
    print(" 花花Bot · 斗地主联机服务（3 人）", flush=True)
    print(f" 监听：ws://{args.host}:{args.port}", flush=True)
    print("=" * 46, flush=True)

    try:
        while True:
            conn, addr = srv.accept()
            threading.Thread(target=serve, args=(conn, addr), daemon=True).start()
    except KeyboardInterrupt:
        print("\n已停止", flush=True)
    finally:
        srv.close()


if __name__ == "__main__":
    main()
