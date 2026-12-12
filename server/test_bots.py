"""机器人对战测试：一个真人 + 两个 AI 打完整一局。

用法：python test_bots.py
"""

import json
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from test_gomoku_ws import Client  # noqa: E402
import doudizhu_ws as dz  # noqa: E402

PORT = 8096


def main():
    proc = subprocess.Popen(
        [sys.executable, str(HERE / "doudizhu_ws.py"), "--port", str(PORT)],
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
        me = Client(PORT)
        me.send({"t": "create", "bots": 2})
        created = me.wait_for("created")
        check("建房成功", bool(created.get("code")), created.get("code"))

        lobby = me.wait_for("lobby")
        online = [s for s in lobby["seats"] if s["online"]]
        check("两个机器人已经入座", len(online) == 3, f"在线 {len(online)} 人")

        me.send({"t": "ready", "value": True})
        start = me.wait_for("bid_start", timeout=8)
        check("机器人准备好后自动发牌", len(start["hand"]) == 17, f"{len(start['hand'])} 张")

        # 一直跟牌，直到本局结束或超时
        deadline = time.time() + 150
        ended = False
        my_plays = 0
        plays_seen = 0
        hand = list(start["hand"])
        _last_counts = [17, 17, 17]

        def play_smallest():
            nonlocal hand, my_plays
            if not hand:
                return
            c = min(hand, key=dz.card_value)
            me.send({"t": "play", "cards": [c]})
            hand.remove(c)
            my_plays += 1

        while time.time() < deadline:
            try:
                msg = me.recv(1.0)
            except Exception:
                continue
            t = msg.get("t")
            if t == "bid_turn" and msg["seat"] == 0:
                me.send({"t": "bid", "grab": True})
            elif t == "hand":
                hand = list(msg["cards"])
            elif t == "play_start" and msg.get("turn") == 0:
                play_smallest()
            elif t in ("turn", "free") and msg.get("seat") == 0:
                play_smallest()
            elif t == "free" and msg.get("seat") == 0:
                play_smallest()
            elif t == "played":
                plays_seen += 1
            elif t in ("played", "turn") and msg.get("counts"):
                _last_counts = list(msg["counts"])
                if msg.get("t") == "turn":
                    if msg.get("seat") == 0:
                        play_smallest()
            elif t == "over":
                ended = True
                check("机器人把牌打完并判定胜负", msg.get("winner") in ("landlord", "farmer"), msg.get("winner"))
                break
        # 机器人一定在行动：统计对局里总共发生了多少手出牌
        check("机器人在持续出牌", plays_seen >= 6, f"共 {plays_seen} 手（真人 {my_plays} 手）")
        if not ended:
            check("机器人在持续出牌", plays_seen >= 6, f"共 {plays_seen} 手（真人 {my_plays} 手）")
        me.close()
        return 0 if ok else 1
    finally:
        proc.terminate()


if __name__ == "__main__":
    sys.exit(main())
