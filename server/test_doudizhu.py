"""斗地主服务测试：牌型逻辑 + 三人房间流程。

用法：python test_doudizhu.py
"""

import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))

import doudizhu_ws as dz  # noqa: E402
from test_gomoku_ws import Client  # 复用极简 WS 客户端  # noqa: E402

PORT = 8097
ok = True


def check(name, cond, extra=""):
    global ok
    print(f"{'[OK]  ' if cond else '[FAIL]'} {name} {extra}")
    ok = ok and cond


def logic_tests():
    # 构造牌：点数 v 用 (v-3) 取第一张
    def card(v):
        if v == 16:
            return dz.JOKER_SMALL
        if v == 17:
            return dz.JOKER_BIG
        return v - 3

    check("单张识别", dz.analyze([card(5)])["type"] == "single")
    check("对子识别", dz.analyze([card(5), card(5)])["type"] == "pair")
    check("三张识别", dz.analyze([card(5)] * 3)["type"] == "trio")
    check("三带一", dz.analyze([card(5)] * 3 + [card(9)])["type"] == "trio1")
    check("三带二", dz.analyze([card(5)] * 3 + [card(9)] * 2)["type"] == "trio2")
    check("顺子", dz.analyze([card(v) for v in range(3, 8)])["type"] == "straight")
    check("顺子不能含 2", dz.analyze([card(v) for v in [11, 12, 13, 14, 15]]) is None)
    check("连对", dz.analyze([card(v) for v in (3, 3, 4, 4, 5, 5)])["type"] == "dstraight")
    check("炸弹", dz.analyze([card(7)] * 4)["type"] == "bomb")
    check("王炸", dz.analyze([dz.JOKER_SMALL, dz.JOKER_BIG])["type"] == "rocket")
    check("乱七八糟不算牌型", dz.analyze([card(3), card(5), card(9)]) is None)

    pair5 = dz.analyze([card(5), card(5)])
    pair9 = dz.analyze([card(9), card(9)])
    bomb = dz.analyze([card(4)] * 4)
    rocket = dz.analyze([dz.JOKER_SMALL, dz.JOKER_BIG])
    check("大对压小对", dz.beats(pair9, pair5))
    check("小对压不过大对", not dz.beats(pair5, pair9))
    check("炸弹压对子", dz.beats(bomb, pair9))
    check("对子压不过炸弹", not dz.beats(pair9, bomb))
    check("王炸最大", dz.beats(rocket, bomb))
    check("不同牌型不能互压", not dz.beats(dz.analyze([card(v) for v in range(3, 8)]), pair5))


def flow_tests():
    proc = subprocess.Popen(
        [sys.executable, str(HERE / "doudizhu_ws.py"), "--port", str(PORT)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(1.2)
    try:
        a = Client(PORT)
        a.send({"t": "create"})
        code = a.wait_for("created")["code"]
        check("房主建房", len(code) == 4, code)

        b = Client(PORT)
        b.send({"t": "join", "code": code})
        check("第二人入座", b.wait_for("joined")["seat"] == 1)

        c = Client(PORT)
        c.send({"t": "join", "code": code})
        check("第三人入座", c.wait_for("joined")["seat"] == 2)

        # 未准备时不该开局
        lobby = a.wait_for("lobby")
        check("大厅显示 3 个座位", len(lobby["seats"]) == 3, str(len(lobby["seats"])))

        for p in (a, b, c):
            p.send({"t": "ready", "value": True})

        start = a.wait_for("bid_start")
        check("三人准备后开始发牌", len(start["hand"]) == 17, f"手牌 {len(start['hand'])} 张")

        turn = a.wait_for("bid_turn")
        check("从 0 号位开始叫地主", turn["seat"] == 0, str(turn["seat"]))

        a.send({"t": "bid", "grab": True})
        play = a.wait_for("play_start")
        check("抢地主成功", play["landlord"] == 0, str(play["landlord"]))
        check("地主 20 张手牌", play["landlord_hand_size"] == 20, str(play["landlord_hand_size"]))
        check("底牌 3 张", len(play["bottom"]) == 3, str(len(play["bottom"])))

        hand = a.wait_for("hand")
        cards = hand["cards"]
        check("地主拿到 20 张", len(cards) == 20, str(len(cards)))

        # 地主出一张最小的单牌
        smallest = min(cards, key=dz.card_value)
        a.send({"t": "play", "cards": [smallest]})
        played = a.wait_for("played")
        check("出牌成功", played["seat"] == 0 and played["combo"]["type"] == "single")

        # 下家过牌
        b.send({"t": "pass"})
        b.wait_for("passed")
        c.send({"t": "pass"})
        c.wait_for("passed")
        free = a.wait_for("free")
        check("两家都过后回到出牌者", free["seat"] == 0, str(free["seat"]))

        # 首出必须出牌，过牌应被拒绝
        a.send({"t": "pass"})
        err = a.wait_for("error")
        check("首出不能过牌", "必须出牌" in err["msg"], err["msg"])

        # 出不存在的牌
        a.send({"t": "play", "cards": [0, 1, 2, 3]})
        err = a.wait_for("error")
        check("瞎出牌会被拒绝", "没有" in err["msg"] or "不合法" in err["msg"], err["msg"])

        a.close()
        b.close()
        c.close()
    finally:
        proc.terminate()


if __name__ == "__main__":
    logic_tests()
    print()
    flow_tests()
    print()
    print("全部通过" if ok else "有失败项")
    sys.exit(0 if ok else 1)
