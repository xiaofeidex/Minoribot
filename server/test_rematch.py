"""人机「再来一局」测试：机器人必须保持准备状态，重开能立刻发牌。

用法：python test_rematch.py
"""

import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from test_gomoku_ws import Client  # noqa: E402

PORT = 8103


def main():
    proc = subprocess.Popen(
        [sys.executable, str(HERE / "doudizhu_ws.py"), "--port", str(PORT)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(2.0)
    ok = True

    def check(name, cond, extra=""):
        nonlocal ok
        print(f"{'[OK]  ' if cond else '[FAIL]'} {name} {extra}")
        ok = ok and cond

    try:
        me = Client(PORT)
        me.send({"t": "create", "bots": 2})
        me.wait_for("created")

        me.send({"t": "ready", "value": True})
        first = me.wait_for("bid_start", timeout=8)
        check("第一次发牌", len(first["hand"]) == 17, f"{len(first['hand'])} 张")

        # 直接重开（不等打完），验证机器人准备状态
        me.send({"t": "again"})
        deadline = time.time() + 6
        lobby = None
        while time.time() < deadline:
            try:
                msg = me.recv(1.0)
            except Exception:
                continue
            if msg.get("t") == "lobby":
                lobby = msg
                if msg.get("phase") == "lobby" and not msg["seats"][0]["ready"]:
                    break
        check("重开后回到大厅", bool(lobby), lobby.get("phase") if lobby else "无")
        if lobby:
            bots_ready = [lobby["seats"][i]["ready"] for i in (1, 2)]
            check("机器人仍然准备着", all(bots_ready), str(bots_ready))
            check("自己变回未准备", lobby["seats"][0]["ready"] is False)

        # 再点准备，应当立刻重新发牌
        me.send({"t": "ready", "value": True})
        again = me.wait_for("bid_start", timeout=8)
        check("重开后再准备能直接发牌", len(again["hand"]) == 17, f"{len(again['hand'])} 张")
        me.close()
        return 0 if ok else 1
    finally:
        proc.terminate()


if __name__ == "__main__":
    sys.exit(main())
