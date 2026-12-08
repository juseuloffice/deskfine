#!/usr/bin/env python3
"""favicon.png 생성 스크립트.

logo.svg 의 스탠드 조명 아이콘(그룹 `translate(14,10)`)을 같은 기하·같은 색으로
다시 그려 투명 배경의 정사각형 파비콘을 만든다. 글자 'd' 등 다른 요소는 들어가지 않는다.

  python3 tools/make_favicon.py            # favicon.png (64x64)
  python3 tools/make_favicon.py 180 512    # favicon-180.png, favicon-512.png 추가
"""
import math
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Circle, FancyBboxPatch, PathPatch
from matplotlib.path import Path
from matplotlib.transforms import Affine2D
from PIL import Image

INK = "#111111"
CYAN = "#63c3e1"
YELLOW = "#eccf56"
PINK = "#f075a8"

GROUP = (14.0, 10.0)                    # g transform="translate(14,10)"
BASE = (18.0, 128.0, 84.0, 16.0, 6.0)   # x, y, w, h, rx
BASE_SW = 7.0
SHADOW = (6.0, 6.0)                     # 검은 스티커 그림자 오프셋
SHADOW_BASE_SW = 8.0
ARM = [(60.0, 128.0), (38.0, 80.0), (84.0, 42.0)]
ARM_SW = 11.0
ARM_INNER_SW = 4.0
JOINT = (38.0, 80.0, 7.0)
JOINT_SW = 5.0
SHADE_XY = (84.0, 42.0)
SHADE_R = 30.0
SHADE_ROT = 38.0
SHADE_SW = 7.0
SHADOW_SHADE_SW = 8.0
BULB = (0.0, 14.0, 8.0)
BULB_SW = 5.0
PAD = 0.01                              # 아이콘 여백(정사각형 한 변 대비)


def shade_path(radius=SHADE_R, n=360):
    """M-30 4 A30 30 0 0 1 30 4 Z (반원, 지름 y=4) 를 다각형 Path 로."""
    verts = [(radius, 4.0)]
    for i in range(n + 1):
        t = math.pi + math.pi * i / n            # 위쪽 반원
        verts.append((radius * math.cos(t), 4.0 + radius * math.sin(t)))
    verts.append((-radius, 4.0))
    codes = [Path.MOVETO] + [Path.LINETO] * (len(verts) - 2) + [Path.CLOSEPOLY]
    return Path(verts, codes)


def draw_lamp(ax, pt, shift=(0.0, 0.0), shadow=False):
    """SVG 와 같은 순서로 램프를 그린다. shift 는 그림자 오프셋, pt 는 선폭 환산 배율."""
    gx, gy = GROUP[0] + shift[0], GROUP[1] + shift[1]
    ink = INK if shadow else None

    # 받침대
    x, y, w, h, rx = BASE
    ax.add_patch(FancyBboxPatch((gx + x, gy + y), w, h,
                                boxstyle=f"round,pad=0,rounding_size={rx}",
                                facecolor=ink or CYAN, edgecolor=INK,
                                linewidth=pt * (SHADOW_BASE_SW if shadow else BASE_SW)))

    # 팔
    pts = [(gx + px, gy + py) for px, py in ARM]
    xs, ys = zip(*pts)
    ax.plot(xs, ys, color=INK, linewidth=pt * ARM_SW, solid_capstyle="round",
            solid_joinstyle="round", zorder=3)
    if not shadow:
        ax.plot(xs, ys, color=YELLOW, linewidth=pt * ARM_INNER_SW, solid_capstyle="round",
                solid_joinstyle="round", zorder=4)

    # 관절
    if not shadow:
        cx, cy, r = JOINT
        ax.add_patch(Circle((gx + cx, gy + cy), r, facecolor=PINK, edgecolor=INK,
                            linewidth=pt * JOINT_SW, zorder=5))

    # 갓
    tr = (Affine2D().rotate_deg(SHADE_ROT)
          .translate(gx + SHADE_XY[0], gy + SHADE_XY[1]) + ax.transData)
    ax.add_patch(PathPatch(shade_path(), facecolor=ink or PINK, edgecolor=INK,
                           linewidth=pt * (SHADOW_SHADE_SW if shadow else SHADE_SW),
                           transform=tr, zorder=6))

    # 전구
    if not shadow:
        bx, by, br = BULB
        trb = (Affine2D().translate(bx, by).rotate_deg(SHADE_ROT)
               .translate(gx + SHADE_XY[0], gy + SHADE_XY[1]) + ax.transData)
        ax.add_patch(Circle((0, 0), br, facecolor=YELLOW, edgecolor=INK,
                            linewidth=pt * BULB_SW, transform=trb, zorder=7))


def render(size, pad=PAD, pu=10.0):
    """pu: 사용자 단위당 픽셀 수. 크게 그린 뒤 줄여서 최종 크기로 만든다."""
    span = 200.0
    px = int(round(span * pu))
    dpi = 100.0
    fig = plt.figure(figsize=(px / dpi, px / dpi), dpi=dpi, facecolor=(0, 0, 0, 0))
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, span)
    ax.set_ylim(span, 0)          # SVG 와 같이 y 아래 방향
    ax.set_aspect("equal")
    ax.axis("off")
    ax.patch.set_alpha(0.0)
    fig.patch.set_alpha(0.0)

    pt = pu * 72.0 / dpi          # 사용자 단위 → 포인트 환산
    draw_lamp(ax, pt, shadow=True)
    draw_lamp(ax, pt, shadow=False)

    fig.canvas.draw()
    img = Image.frombytes("RGBA", fig.canvas.get_width_height(),
                          fig.canvas.buffer_rgba())
    plt.close(fig)

    art = img.crop(img.getbbox())          # 투명 여백 제거
    w, h = art.size
    target = int(round(size * (1 - 2 * pad)))
    scale = target / max(w, h)
    art = art.resize((max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
                     Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(art, ((size - art.size[0]) // 2, (size - art.size[1]) // 2), art)
    return canvas


if __name__ == "__main__":
    render(64).save("favicon.png")
    print("favicon.png (64x64) saved")
    for s in [int(a) for a in sys.argv[1:]]:
        render(s).save(f"favicon-{s}.png")
        print(f"favicon-{s}.png saved")
