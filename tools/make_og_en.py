"""영문 페이지 공유(OG) 이미지 만들기.

한국어 OG 이미지(og-escape.png, og-games.png, og-cover.png)에서 로고와 오른쪽 그림은 그대로 두고,
왼쪽 글자 영역을 같은 점무늬 배경으로 덮은 뒤 영어 문구를 다시 씁니다.
결과: og-escape-en.png, og-games-en.png, og-cover-en.png (1200x630)

실행: python3 tools/make_og_en.py  (저장소 루트에서)
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT_DIR = Path("/usr/share/fonts/opentype/inter")

INK = (29, 29, 31)
PINK = (240, 117, 168)
WHITE = (255, 255, 255)


def font(weight, size):
    return ImageFont.truetype(str(FONT_DIR / f"Inter-{weight}.otf"), size)


def fill_dots(im, box, tile_box):
    """box 영역을 점무늬 타일로 덮어요. tile_box는 원본에서 점 하나가 가운데 오는 깨끗한 칸."""
    tile = im.crop(tile_box)
    tw, th = tile.size
    x0, y0, x1, y1 = box
    sx = tile_box[0] - tw * ((tile_box[0] - x0) // tw + 1)
    sy = tile_box[1] - th * ((tile_box[1] - y0) // th + 1)
    layer = Image.new("RGB", (x1 - x0, y1 - y0))
    for y in range(sy, y1, th):
        for x in range(sx, x1, tw):
            layer.paste(tile, (x - x0, y - y0))
    im.paste(layer, (x0, y0))


def boxed(draw, xy, text, fnt, fill, text_fill, pad=(22, 12), border=5, shadow=9):
    """그림자 있는 상자 + 글자. 상자 오른쪽 끝 x를 돌려줘요."""
    x, y = xy
    l, t, r, b = draw.textbbox((0, 0), text, font=fnt)
    w, h = r - l, b - t
    bx1, by1 = x + w + pad[0] * 2, y + h + pad[1] * 2
    draw.rectangle([x + shadow, y + shadow, bx1 + shadow, by1 + shadow], fill=INK)
    draw.rectangle([x, y, bx1, by1], fill=INK)
    draw.rectangle([x + border, y + border, bx1 - border, by1 - border], fill=fill)
    draw.text((x + pad[0] - l, y + pad[1] - t), text, font=fnt, fill=text_fill)
    return bx1


def left_text(im, headline, pink, sub, chips, top):
    d = ImageDraw.Draw(im)
    x = 70
    d.text((x, top), headline, font=font("SemiBold", 58), fill=INK)
    boxed(d, (x - 6, top + 86), pink, font("Bold", 70), PINK, WHITE, pad=(26, 14), border=6, shadow=11)
    d.text((x, top + 236), sub, font=font("Medium", 25), fill=INK)
    cx = x - 2
    for c in chips:
        cx = boxed(d, (cx, top + 294), c, font("Medium", 23), WHITE, INK, pad=(16, 10), border=3, shadow=6) + 22
    d.text((x, top + 372), "www.deskfine.com", font=font("Medium", 28), fill=INK)


def make_escape():
    im = Image.open(ROOT / "og-escape.png").convert("RGB")
    fill_dots(im, (12, 145, 714, 616), (422, 142, 450, 170))
    left_text(im, "Sneak out before", "the boss sees", "Pack up and slip out of the office at 6 PM sharp",
              ["Timing game", "Twists after 2 wins", "3 min a round"], top=196)
    im.save(ROOT / "og-escape-en.png", optimize=True)


def make_games():
    im = Image.open(ROOT / "og-games.png").convert("RGB")
    fill_dots(im, (12, 145, 714, 616), (422, 142, 450, 170))
    left_text(im, "A 3-minute break", "Mini games", "Sneak Out, Office Match, Desk Puzzle and more",
              ["Mini games", "No install", "Free"], top=196)
    d = ImageDraw.Draw(im)
    f = font("Medium", 29)
    for (y0, y1), label in zip([(187, 253), (279, 345), (371, 437)], ["Sneak Out", "Office Match", "Desk Puzzle"]):
        d.rectangle([862, y0 + 4, 1072, y1 - 4], fill=WHITE)
        l, t, r, b = d.textbbox((0, 0), label, font=f)
        d.text((870 - l, (y0 + y1) // 2 - (b - t) // 2 - t), label, font=f, fill=INK)
    im.save(ROOT / "og-games-en.png", optimize=True)


def make_cover():
    im = Image.open(ROOT / "og-cover.png").convert("RGB")
    fill_dots(im, (20, 172, 714, 608), (423, 153, 441, 171))
    d = ImageDraw.Draw(im)
    x, top = 80, 228
    d.text((x, top), "Not your average", font=font("SemiBold", 60), fill=INK)
    boxed(d, (x - 6, top + 88), "office playground", font("Bold", 62), PINK, WHITE, pad=(24, 14), border=6, shadow=11)
    cx = x
    for c in ["Desk Shop", "Office Survival", "Stories"]:
        cx = boxed(d, (cx, top + 262), c, font("Medium", 24), WHITE, INK, pad=(16, 10), border=3, shadow=6) + 22
    d.text((x, top + 342), "www.deskfine.com", font=font("Medium", 28), fill=INK)
    im.save(ROOT / "og-cover-en.png", optimize=True)


if __name__ == "__main__":
    make_escape()
    make_games()
    make_cover()
    print("og-escape-en.png, og-games-en.png, og-cover-en.png")
