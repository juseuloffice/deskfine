# 자리 맞추기 쇼츠 1편: 빈 책상이 정답대로 채워지는 15초 세로 영상(1080x1920, 30fps, 소리 없음)
# 사용법: python3 tools/shorts/make_shorts.py 2026-12-17 pm 결과.mp4  (Pillow, ffmpeg 필요. 글자는 넣지 않아요)
import json, re, subprocess, sys, os, math
from PIL import Image, ImageDraw, ImageFilter
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..') + '/'
date, key, out = (sys.argv[1:4] + [None] * 3)[:3]
date = date or '2026-12-18'; key = key or 'pm'; out = out or 'desk_shorts.mp4'
P = json.load(open(R + f'desk/puzzles/{date}.json', encoding='utf-8'))
st = next(s for s in P['stages'] if s['key'] == key)
items = {it['id']: it for it in json.load(open(R + 'desk/items.json', encoding='utf-8'))['items']}
W, H, FPS = 1080, 1920, 30
S = 128                      # 칸 크기
BW, BH = st['w'] * S, st['h'] * S
BX, BY = (W - BW) // 2 - 6, 470   # 책상 왼쪽 위
INK, YEL, PINK, SKY = (29, 29, 31), (236, 207, 86), (240, 117, 168), (99, 195, 225)
TMP = '/tmp/desk_shorts'; os.makedirs(TMP, exist_ok=True)

def art(id_, rot):
    it = items[id_]
    rows = 1 + max(c[0] for c in it['cells']); cols = 1 + max(c[1] for c in it['cells'])
    png = f'{TMP}/{id_}.png'
    if not os.path.exists(png):
        src = open(R + f'desk/img/{id_}.svg', encoding='utf-8').read()
        src = re.sub(r'width="\d+" height="\d+"', f'width="{cols*S}" height="{rows*S}"', src, count=1)
        open(f'{TMP}/{id_}.svg', 'w', encoding='utf-8').write(src)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f'{TMP}/{id_}.svg', png], check=True)
    im = Image.open(png).convert('RGBA')
    return im.rotate(-90 * rot, expand=True) if rot else im

def rounded(d, box, r, **kw): d.rounded_rectangle(box, radius=r, **kw)

def board_base():
    im = Image.new('RGBA', (W, H), YEL)
    d = ImageDraw.Draw(im)
    # 바탕 점무늬(팝아트)
    for y in range(0, H, 48):
        for x in range((y // 48) % 2 * 24, W, 48):
            d.ellipse((x - 4, y - 4, x + 4, y + 4), fill=(226, 192, 66))
    rounded(d, (BX + 16, BY + 16, BX + BW + 16 + 16, BY + BH + 16 + 16), 26, fill=INK)          # 그림자
    rounded(d, (BX - 8, BY - 8, BX + BW + 8, BY + BH + 8), 26, fill=(251, 240, 196), outline=INK, width=9)
    for r in range(st['h']):
        for c in range(st['w']):
            d.rectangle((BX + c * S, BY + r * S, BX + (c + 1) * S, BY + (r + 1) * S), outline=(230, 213, 143), width=2)
    for r, c in st['blocked']:
        x, y = BX + c * S, BY + r * S
        rounded(d, (x + 4, y + 4, x + S - 4, y + S - 4), 14, fill=(200, 155, 99), outline=INK, width=7)
        d.rectangle((x + int(S * .44), y + 10, x + int(S * .56), y + S - 10), fill=(233, 197, 143))
    logo = Image.open(R + 'logo.png').convert('RGBA'); logo = logo.resize((480, int(480 * logo.height / logo.width)))
    im.alpha_composite(logo, ((W - logo.width) // 2, BY + BH + 90))
    return im

def shadow_of(a):
    sh = Image.new('RGBA', a.size, (0, 0, 0, 0))
    sh.putalpha(a.getchannel('A').point(lambda v: 70 if v > 10 else 0))
    return sh.filter(ImageFilter.GaussianBlur(6))

base = board_base()
sol = st['solution']
arts = [art(p['id'], p['rot']) for p in sol]
shadows = [shadow_of(a) for a in arts]
N = len(sol)
T_EMPTY, T_END = 30, 330            # 1초 빈 책상, 11초까지 채우기
per = (T_END - T_EMPTY) / N
FLASH, TOTAL = 360, 15 * FPS

def ease_out_back(t):
    c1 = 1.70158; c3 = c1 + 1
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2

ff = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                       '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
for f in range(TOTAL):
    im = base.copy()
    for i, p in enumerate(sol):
        t0 = T_EMPTY + i * per
        if f < t0: break
        t = min(1, (f - t0) / 9)          # 0.3초 동안 위에서 떨어져 자리에 쏙
        x, y = BX + p['c'] * S, BY + p['r'] * S
        dy = int((1 - ease_out_back(t)) * -160)
        im.alpha_composite(shadows[i], (x + 10, y + 12))
        im.alpha_composite(arts[i], (x, y + dy))
    if FLASH - 30 <= f < FLASH + 20:      # 다 채운 순간 테두리 분홍으로 반짝
        k = f - (FLASH - 30)
        if (k // 5) % 2 == 0:
            d = ImageDraw.Draw(im)
            rounded(d, (BX - 8, BY - 8, BX + BW + 8, BY + BH + 8), 26, outline=PINK, width=14)
    if f >= FLASH - 30:                   # 반짝이 별
        d = ImageDraw.Draw(im); k = f - (FLASH - 30)
        for j, (sx, sy) in enumerate([(BX - 30, BY - 40), (BX + BW + 20, BY + 60), (BX + BW - 40, BY + BH + 40), (BX + 30, BY + BH + 20)]):
            s = 18 + 10 * math.sin((k + j * 7) / 4)
            pts = [(sx + s * math.cos(a * math.pi / 4) * (1 if a % 2 == 0 else .38), sy + s * math.sin(a * math.pi / 4) * (1 if a % 2 == 0 else .38)) for a in range(8)]
            d.polygon(pts, fill=(255, 255, 255), outline=INK)
    shake = int(6 * math.sin(f * 2.2)) if FLASH - 30 <= f < FLASH - 18 else 0
    frame = im.convert('RGB')
    if shake: frame = frame.transform(frame.size, Image.AFFINE, (1, 0, shake, 0, 1, 0), fillcolor=YEL)
    ff.stdin.write(frame.tobytes())
ff.stdin.close(); ff.wait()
# 썸네일용 마지막 장면과 첫 장면
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', '13', '-i', out, '-frames:v', '1', out[:-4] + '_end.png'])
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', '0.5', '-i', out, '-frames:v', '1', out[:-4] + '_start.png'])
print('ok', out, N, 'pieces')
