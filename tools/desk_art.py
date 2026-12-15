#!/usr/bin/env python3
"""자리 맞추기 물건 그림 만들기.

물건마다 단순한 도형 목록을 적어 두고, 이 목록으로 desk/img/<id>.svg 를 만든다.
한 칸은 100 x 100. 그림은 그 물건이 차지하는 칸 안에만 그린다.
그림자는 넣지 않는다. 게임 화면에서 CSS drop-shadow 로 붙이면 돌려도 방향이 같다.

    python3 tools/desk_art.py            # SVG 10개 다시 만들기
    python3 tools/desk_art.py --preview  # 확인용 PNG도 만들기 (Pillow 필요, 저장소에는 안 올림)
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INK = "#1d1d1f"
Y, PK, SKY, MINT, OR, NAVY = "#eccf56", "#f075a8", "#63c3e1", "#72ddcd", "#ec9357", "#1c4054"
W = "#ffffff"
SW = 6  # 기본 선 두께


def R(x, y, w, h, r, fill, sw=SW):
    return ("rect", dict(x=x, y=y, w=w, h=h, r=r, fill=fill, sw=sw))

def C(cx, cy, r, fill, sw=SW):
    return ("ellipse", dict(cx=cx, cy=cy, rx=r, ry=r, fill=fill, sw=sw))

def E(cx, cy, rx, ry, fill, sw=SW):
    return ("ellipse", dict(cx=cx, cy=cy, rx=rx, ry=ry, fill=fill, sw=sw))

def P(pts, fill, sw=SW):
    return ("poly", dict(pts=pts, fill=fill, sw=sw))

def L(pts, sw=SW, color=INK):
    return ("line", dict(pts=pts, sw=sw, color=color))


ART = {
    # 1칸
    "mug": [
        L([(36, 22), (40, 14), (36, 6)], 4), L([(52, 22), (56, 14), (52, 6)], 4),
        C(72, 56, 14, "none"),
        R(20, 26, 50, 60, 9, OR),
        E(45, 30, 20, 4, "#6b3b22", 4),
        C(45, 58, 8, PK, 4),
    ],
    "timer": [
        R(42, 10, 16, 10, 3, INK, 4),
        R(16, 18, 68, 68, 16, SKY),
        C(50, 52, 23, W, 5),
        L([(50, 52), (50, 37)], 5), L([(50, 52), (61, 58)], 5),
        C(50, 52, 3, INK, 0),
    ],
    "ball": [
        E(50, 54, 36, 32, PK),
        C(38, 50, 4, INK, 0), C(62, 50, 4, INK, 0),
        L([(41, 66), (59, 66)], 5),
        E(31, 61, 5, 3, "#f7a8c8", 0), E(69, 61, 5, 3, "#f7a8c8", 0),
    ],
    # 가로 2칸
    "calendar": [
        P([(30, 88), (170, 88), (184, 94), (16, 94)], INK, 4),
        R(14, 16, 172, 74, 8, W),
        R(14, 16, 172, 22, 8, MINT),
        C(50, 16, 5, W, 4), C(100, 16, 5, W, 4), C(150, 16, 5, W, 4),
    ] + [R(30 + i * 22, 48 + j * 16, 14, 9, 2, "#d9f4ef", 0) for j in range(2) for i in range(7)] + [
        C(129, 68, 11, "none", 4),
    ],
    # 가로 3칸
    "palmrest": [
        R(10, 30, 280, 46, 23, "#c3a6e0"),
        R(32, 40, 236, 10, 5, "#e3d6f2", 0),
        C(270, 64, 4, INK, 0), C(256, 64, 4, INK, 0),
    ],
    # 가로 4칸
    "keyboard": [
        R(10, 20, 380, 64, 12, INK),
    ] + [R(26 + i * 30, 32, 22, 16, 4, PK if i == 0 else W, 0) for i in range(12)] + [
        R(26 + i * 30, 56, 22, 16, 4, W, 0) for i in range(3)] + [
        R(116, 56, 172, 16, 4, W, 0)] + [
        R(296 + i * 30, 56, 22, 16, 4, Y if i == 2 else W, 0) for i in range(3)
    ],
    # 2 x 2
    "postit": [
        P([(40, 18), (176, 30), (166, 178), (28, 166)], PK),
        P([(24, 28), (170, 28), (170, 150), (146, 174), (24, 174)], Y),
        P([(146, 174), (146, 150), (170, 150)], "#d4b63f", 5),
        L([(44, 62), (148, 62)], 5), L([(44, 90), (136, 90)], 5), L([(44, 118), (110, 118)], 5),
        P([(118, 112), (124, 124), (138, 126), (128, 134), (130, 148), (118, 140), (106, 148), (108, 134), (98, 126), (112, 124)], PK, 3),
    ],
    # ㄱ자: 위 두 칸 + 오른쪽 아래 한 칸
    "plant": [
        L([(150, 134), (148, 70)], 6), L([(148, 112), (86, 64)], 6),
        P([(148, 76), (122, 46), (130, 14), (162, 32), (172, 62)], "#3bb273"),
        P([(90, 66), (52, 82), (16, 70), (30, 40), (70, 34)], "#3bb273"),
        P([(170, 98), (184, 70), (190, 104), (176, 124)], "#3bb273", 5),
        L([(146, 44), (150, 64)], 4), L([(36, 60), (74, 62)], 4),
        P([(112, 128), (188, 128), (178, 190), (122, 190)], OR),
        R(106, 120, 88, 16, 4, OR),
    ],
    # ㄴ자: 왼쪽 세로 세 칸 + 맨 아래 오른쪽 한 칸
    "binder": [
        R(14, 12, 72, 278, 10, NAVY),
        R(26, 50, 48, 70, 5, W, 4),
        L([(34, 70), (66, 70)], 4), L([(34, 86), (58, 86)], 4),
        C(50, 234, 12, W, 5),
        R(112, 232, 76, 54, 4, W),
        R(106, 220, 76, 54, 4, W),
        L([(118, 236), (168, 236)], 4), L([(118, 250), (160, 250)], 4),
        R(160, 210, 14, 34, 7, "none", 4),
    ],
    # 2줄 x 3칸
    "laptop": [
        L([(70, 156), (54, 190)], 8), L([(230, 156), (246, 190)], 8),
        L([(40, 190), (260, 190)], 8),
        R(44, 12, 212, 124, 12, "#a0a4b8"),
        R(60, 26, 180, 96, 6, SKY, 5),
        L([(76, 104), (110, 76), (138, 92), (178, 50), (218, 62)], 6, W),
        C(222, 44, 9, Y, 4),
        R(18, 134, 264, 24, 10, "#a0a4b8"),
        R(124, 140, 52, 8, 4, INK, 0),
    ],
}


def svg_of(item):
    rows = 1 + max(r for r, c in item["cells"])
    cols = 1 + max(c for r, c in item["cells"])
    w, h = cols * 100, rows * 100
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">',
           f'<title>{item["name"]}</title>',
           f'<g stroke="{INK}" stroke-linejoin="round" stroke-linecap="round">']
    for kind, a in ART[item["id"]]:
        sw = a.get("sw", SW)
        st = f' stroke-width="{sw}"' if sw else ' stroke="none"'
        if kind == "rect":
            out.append(f'<rect x="{a["x"]}" y="{a["y"]}" width="{a["w"]}" height="{a["h"]}" rx="{a["r"]}" fill="{a["fill"]}"{st}/>')
        elif kind == "ellipse":
            out.append(f'<ellipse cx="{a["cx"]}" cy="{a["cy"]}" rx="{a["rx"]}" ry="{a["ry"]}" fill="{a["fill"]}"{st}/>')
        elif kind == "poly":
            pts = " ".join(f"{x},{y}" for x, y in a["pts"])
            out.append(f'<polygon points="{pts}" fill="{a["fill"]}"{st}/>')
        elif kind == "line":
            pts = " ".join(f"{x},{y}" for x, y in a["pts"])
            col = "" if a["color"] == INK else f' stroke="{a["color"]}"'
            out.append(f'<polyline points="{pts}" fill="none" stroke-width="{sw}"{col}/>')
    out.append("</g></svg>")
    return "\n".join(out) + "\n"


def outside(item):
    """도형의 꼭짓점(선 두께 포함)이 물건이 없는 칸이나 바깥으로 나가면 알려 준다."""
    occ = {(r, c) for r, c in item["cells"]}
    bad = []
    for kind, a in ART[item["id"]]:
        m = a.get("sw", SW) / 2
        if kind == "rect":
            pts = [(a["x"], a["y"]), (a["x"] + a["w"], a["y"]), (a["x"], a["y"] + a["h"]), (a["x"] + a["w"], a["y"] + a["h"])]
        elif kind == "ellipse":
            pts = [(a["cx"] + dx * a["rx"], a["cy"] + dy * a["ry"]) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
        else:
            pts = a["pts"]
        for x, y in pts:
            for dx in (-m, m):
                for dy in (-m, m):
                    px, py = x + dx, y + dy
                    if px < 0 or py < 0 or (int(py // 100), int(px // 100)) not in occ:
                        bad.append((kind, round(px), round(py)))
    return bad


def preview(items, path):
    from PIL import Image, ImageDraw
    S = 2  # 2배로 그리기
    pad, gap = 30, 30
    tiles = []
    for it in items:
        rows = 1 + max(r for r, c in it["cells"]); cols = 1 + max(c for r, c in it["cells"])
        tiles.append((it, cols * 100, rows * 100))
    width = pad * 2 + sum(t[1] for t in tiles[:5]) + gap * 4
    width = max(width, pad * 2 + sum(t[1] for t in tiles[5:]) + gap * 4)
    height = pad * 2 + max(t[2] for t in tiles[:5]) + gap + max(t[2] for t in tiles[5:])
    img = Image.new("RGB", (width * S, height * S), "#fffaf0")
    d = ImageDraw.Draw(img)

    def hexc(c):
        return None if c == "none" else c

    x, y, rowh = pad, pad, 0
    for i, (it, w, h) in enumerate(tiles):
        if i == 5:
            x, y = pad, y + rowh + gap
        rowh = max(rowh, h) if i != 5 else h
        occupied = {(r, c) for r, c in it["cells"]}
        for r in range(h // 100):
            for c in range(w // 100):
                box = [(x + c * 100) * S, (y + r * 100) * S, (x + c * 100 + 100) * S, (y + r * 100 + 100) * S]
                d.rectangle(box, fill="#f3e2a0" if (r, c) in occupied else "#fffaf0", outline="#d8c77a", width=2)
        for kind, a in ART[it["id"]]:
            sw = a.get("sw", SW) * S
            if kind == "rect":
                box = [(x + a["x"]) * S, (y + a["y"]) * S, (x + a["x"] + a["w"]) * S, (y + a["y"] + a["h"]) * S]
                d.rounded_rectangle(box, radius=a["r"] * S, fill=hexc(a["fill"]), outline=INK if sw else None, width=int(sw))
            elif kind == "ellipse":
                box = [(x + a["cx"] - a["rx"]) * S, (y + a["cy"] - a["ry"]) * S, (x + a["cx"] + a["rx"]) * S, (y + a["cy"] + a["ry"]) * S]
                d.ellipse(box, fill=hexc(a["fill"]), outline=INK if sw else None, width=int(sw))
            elif kind == "poly":
                pts = [((x + px) * S, (y + py) * S) for px, py in a["pts"]]
                d.polygon(pts, fill=hexc(a["fill"]), outline=INK if sw else None, width=int(sw))
            elif kind == "line":
                pts = [((x + px) * S, (y + py) * S) for px, py in a["pts"]]
                d.line(pts, fill=a["color"], width=int(sw), joint="curve")
        x += w + gap
    img.save(path)


def main():
    items = json.load(open(os.path.join(ROOT, "desk", "items.json"), encoding="utf-8"))["items"]
    missing = [it["id"] for it in items if it["id"] not in ART]
    if missing:
        sys.exit("그림이 없는 물건: " + ", ".join(missing))
    for it in items:
        bad = outside(it)
        if bad:
            sys.exit(f"{it['id']} 그림이 칸 밖으로 나감: {bad[:3]}")
    outdir = os.path.join(ROOT, "desk", "img")
    os.makedirs(outdir, exist_ok=True)
    for it in items:
        with open(os.path.join(outdir, it["id"] + ".svg"), "w", encoding="utf-8") as f:
            f.write(svg_of(it))
    print(f"SVG {len(items)}개 -> desk/img/")
    if "--preview" in sys.argv:
        out = sys.argv[sys.argv.index("--preview") + 1] if len(sys.argv) > sys.argv.index("--preview") + 1 else "desk_preview.png"
        preview(items, out)
        print("미리보기 ->", out)


if __name__ == "__main__":
    main()
