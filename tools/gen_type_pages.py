#!/usr/bin/env python3
"""직장인 생존기 유형별 결과 페이지(type/*.html)와 공유 이미지(type/og/*.png)를 만든다.

유형 이름과 설명은 game.html 의 TYPES / SPECIAL 에서 읽는다.
game.html 의 유형 문구를 고치면 이 스크립트를 다시 돌리면 된다.

    python3 tools/gen_type_pages.py

이미지 글꼴은 Noto Sans CJK KR(Bold)을 쓴다. (apt: fonts-noto-cjk)
각 유형 페이지에 더 긴 글을 넣고 싶으면 type/extra.json 에
{"SMRG": ["문단1", "문단2"], ...} 형태로 넣으면 '이런 사람이에요' 칸에 들어간다.
"""
import html
import json
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://www.deskfine.com"
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
FONT_R = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
KR = 1  # ttc index of Noto Sans CJK KR

AX = [("S", "체력 챙김", "A", "성과 우선"), ("M", "실속파", "B", "베푸는 편"),
      ("R", "승부사", "C", "안정파"), ("G", "이득형", "D", "헌신형")]
AX_LINE = {
    "S": "몸이 먼저예요. 무리한 야근보다 내일 컨디션을 고르는 편이에요.",
    "A": "결과가 먼저예요. 힘들어도 성과가 나는 쪽을 고르는 편이에요.",
    "M": "실속을 챙겨요. 내 몫과 통장을 꼼꼼히 지키는 편이에요.",
    "B": "베푸는 쪽이에요. 동료 일을 내 일처럼 챙기는 편이에요.",
    "R": "판을 크게 벌려요. 결과가 확 달라지는 선택을 겁내지 않아요.",
    "C": "흔들리지 않는 쪽을 골라요. 큰 변화보다 꾸준함이 편해요.",
    "G": "결국 남는 게 있어야 해요. 손해 보는 선택은 잘 안 해요.",
    "D": "팀이 잘되면 내 몫이 조금 줄어도 괜찮은 편이에요.",
}
AX_PAIR = {
    "S": "몸을 먼저 챙기는지, 성과를 먼저 챙기는지",
    "M": "내 몫을 지키는지, 동료를 먼저 챙기는지",
    "R": "크게 걸어 보는지, 안정적으로 가는지",
    "G": "결국 남기는지, 손해를 감수하는지",
}
HOW = {
    "TANK": "게임을 체력 85 이상으로 마치면 나오는 보너스 유형이에요.",
    "STAR": "게임을 평판 85 이상으로 마치면 나오는 보너스 유형이에요.",
    "RICH": "게임을 통장 85 이상으로 마치면 나오는 보너스 유형이에요.",
    "BURN": "체력이 바닥나서 게임이 끝나면 나오는 특이 유형이에요.",
    "FIRE": "평판이 바닥나서 게임이 끝나면 나오는 특이 유형이에요.",
    "BKRT": "통장이 바닥나서 게임이 끝나면 나오는 특이 유형이에요.",
    "PERF": "승진 엔딩에 세 지표를 모두 50 이상으로 지키면 나오는 특이 유형이에요.",
    "SAFE": "여덟 번 넘게 손해 없는 선택만 하면 나오는 특이 유형이에요.",
    "ONLY": "여덟 번 넘게 같은 번호만 고르면 나오는 특이 유형이에요.",
}
BG = ["#f075a8", "#63c3e1", "#72ddcd", "#ec9357", "#eccf56"]


def load_types():
    src = open(os.path.join(ROOT, "game.html"), encoding="utf-8").read()

    def block(name):
        m = re.search(r"const %s=\{(.*?)\n\};" % name, src, re.S)
        if not m:
            sys.exit("game.html 에서 %s 를 못 찾았어요" % name)
        return re.findall(r'^([A-Z]{4}):\["([^"]+)","([^"]+)"\]', m.group(1), re.M)

    types = [(c, n, d, "base" if c not in ("TANK", "STAR", "RICH") else "bonus") for c, n, d in block("TYPES")]
    types += [(c, n, d, "special") for c, n, d in block("SPECIAL")]
    return types


def esc(s):
    return html.escape(s, quote=True)


def link_types(text, types, skip=None):
    """본문에 나오는 유형 이름(코드 + 이름)을 해당 유형 페이지로 연결한다."""
    out = esc(text)
    for code, name, desc, kind in sorted(types, key=lambda t: -len(t[1])):
        if code == skip:
            continue
        needle = esc(code + " " + name)
        if needle in out:
            out = out.replace(needle, '<a href="%s.html">%s</a>' % (code, needle))
    return out


def font(size, bold=True):
    return ImageFont.truetype(FONT if bold else FONT_R, size, index=KR)


def fit(d, text, size, maxw, bold=True):
    while size > 20:
        f = font(size, bold)
        if d.textlength(text, font=f) <= maxw:
            return f
        size -= 2
    return font(size, bold)


def wrap(d, text, f, maxw):
    lines, line = [], ""
    for w in text.split(" "):
        t = (line + " " + w) if line else w
        if d.textlength(t, font=f) > maxw and line:
            lines.append(line)
            line = w
        else:
            line = t
    if line:
        lines.append(line)
    return lines


def og_image(code, name, desc, color, path):
    W, H = 1200, 630
    im = Image.new("RGB", (W, H), color)
    d = ImageDraw.Draw(im)
    # 점무늬
    for y in range(0, H, 22):
        for x in range(0, W, 22):
            d.ellipse((x, y, x + 3, y + 3), fill=_dot(color))
    ink = "#1d1d1f"
    # 카드
    d.rounded_rectangle((70, 60, W - 60, H - 50), 28, fill=ink)
    d.rounded_rectangle((60, 50, W - 70, H - 60), 28, fill="#ffffff", outline=ink, width=6)
    f_small = font(34)
    d.text((110, 92), "나의 직장인 성향은", font=f_small, fill="#555555")
    # 코드 배지
    f_code = font(30)
    tw = d.textlength(code, font=f_code)
    bx = W - 110 - tw - 36
    d.rounded_rectangle((bx, 88, bx + tw + 36, 140), 26, fill=color, outline=ink, width=4)
    d.text((bx + 18, 94), code, font=f_code, fill=ink)
    f_name = fit(d, name, 104, W - 220)
    d.text((106, 160), name, font=f_name, fill=ink)
    f_desc = font(34, bold=False)
    y = 320
    for ln in wrap(d, desc, f_desc, W - 220)[:3]:
        d.text((110, y), ln, font=f_desc, fill="#333333")
        y += 52
    f_foot = font(30)
    d.text((110, H - 128), "deskfine.com · 직장인 생존기", font=f_foot, fill=ink)
    f_q = font(30)
    q = "너는 어떤 직장인이야?"
    d.text((W - 110 - d.textlength(q, font=f_q), H - 128), q, font=f_q, fill="#c9416f")
    im.save(path, "PNG", optimize=True)


def _dot(hexc):
    r, g, b = int(hexc[1:3], 16), int(hexc[3:5], 16), int(hexc[5:7], 16)
    return (max(r - 22, 0), max(g - 22, 0), max(b - 22, 0))


HEAD = """<!DOCTYPE html><html lang="ko"><head>
<meta name="google-adsense-account" content="ca-pub-3280019622538809"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3280019622538809" crossorigin="anonymous"></script>
<title>{title}</title><link rel="icon" href="../favicon.png?v=20261208"><link rel="stylesheet" href="../site.css">
<link rel="canonical" href="{url}">
<meta name="description" content="{desc}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="deskfine">
<meta property="og:title" content="{ogt}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{img}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{ogt}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{img}">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-6Q23JJHGC8"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}gtag('js',new Date());gtag('config','G-6Q23JJHGC8');</script>
<script type="application/ld+json">{ld}</script>
<style>
.tp{{background:#fff;border:3px solid var(--line);border-radius:22px;box-shadow:8px 8px 0 var(--line);padding:30px;margin-bottom:28px}}
.tp .who{{font-weight:800;color:var(--sub);margin:0}}
.tp h1{{font-size:40px;margin:4px 0 8px;letter-spacing:-1px;line-height:1.25}}
.tp .code{{display:inline-block;font-weight:900;border:3px solid var(--line);border-radius:99px;padding:0 14px;background:{color};margin-bottom:10px}}
.tp .ds{{font-size:18px;margin:6px 0 18px}}
.tp img.og{{width:100%;max-width:600px;height:auto;border:3px solid var(--line);border-radius:14px;display:block;margin:18px 0}}
.axl{{list-style:none;padding:0;margin:0 0 18px;display:grid;gap:8px}}
.axl li{{border:2px solid var(--line);border-radius:12px;padding:8px 12px;background:var(--bg)}}
.axl b{{display:inline-block;min-width:110px}}
.tcta{{display:flex;gap:12px;flex-wrap:wrap;margin-top:8px}}
.tlist{{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px;margin-bottom:28px}}
.tlist a{{display:block;text-decoration:none;color:var(--ink);background:#fff;border:3px solid var(--line);border-radius:14px;padding:10px 14px;box-shadow:4px 4px 0 var(--line)}}
.tlist a small{{display:block;color:var(--sub);font-weight:800}}
.tlist a.on{{background:var(--y)}}
.tlist a p{{margin:4px 0 0;font-size:13px;color:var(--sub)}}
.tp p a{{font-weight:800;text-decoration:underline;text-underline-offset:3px}}
@media(max-width:640px){{.tp{{padding:20px}}.tp h1{{font-size:30px}}}}
</style>
</head><body><div class="wrap">
<header class="top"><a class="logo" href="../index.html"><img src="../logo.png" alt="deskfine" height="44"></a><nav class="menu"><a href="../index.html">홈</a><a href="../game.html" class=on>직장인 생존기</a><a href="../games.html">미니게임</a><a href="../shop.html">데스크 상점</a><a href="../stories.html">살아가는 이야기</a></nav></header>
"""

FOOT = """<footer><span>© deskfine</span><span class="fl"><a href="../privacy.html">개인정보 처리방침</a><a href="mailto:deskfinehelp@gmail.com">제휴·문의 deskfinehelp@gmail.com</a></span></footer>
</div>
<script>
(function(){
var b=document.getElementById("tshare");if(!b)return;
b.onclick=async function(){
  var url=location.origin+location.pathname,old=b.textContent,t=b.getAttribute("data-text");
  try{if(navigator.share){await navigator.share({title:document.title,text:t,url:url});if(window.gtag)gtag("event","share",{method:"web_share",content_type:"type_page",item_id:b.getAttribute("data-code")});return}}catch(e){if(e&&e.name==="AbortError")return}
  try{await navigator.clipboard.writeText(t+"\\n"+url);b.textContent="링크를 복사했어요";if(window.gtag)gtag("event","share",{method:"clipboard",content_type:"type_page",item_id:b.getAttribute("data-code")})}catch(e){b.textContent=url}
  setTimeout(function(){b.textContent=old},2500);
};
})();
</script></body></html>
"""


def type_list(types, current=None):
    out = ['<div class="tlist">']
    for code, name, desc, kind in types:
        on = ' class="on"' if code == current else ""
        label = {"base": code, "bonus": "보너스 · " + code, "special": "특이 · " + code}[kind]
        out.append('<a%s href="%s.html"><small>%s</small><b>%s</b><p>%s</p></a>' % (on, code, esc(label), esc(name), esc(desc)))
    out.append("</div>")
    return "\n".join(out)


def main():
    types = load_types()
    extra_path = os.path.join(ROOT, "type", "extra.json")
    extra = json.load(open(extra_path, encoding="utf-8")) if os.path.exists(extra_path) else {}
    os.makedirs(os.path.join(ROOT, "type", "og"), exist_ok=True)
    for i, (code, name, desc, kind) in enumerate(types):
        color = BG[i % len(BG)]
        og_image(code, name, desc, color, os.path.join(ROOT, "type", "og", code + ".png"))
        url = "%s/type/%s.html" % (SITE, code)
        img = "%s/type/og/%s.png" % (SITE, code)
        title = "%s(%s) · 직장인 성향 테스트 유형 | deskfine" % (name, code)
        ogt = "나의 직장인 성향은 '%s' · 직장인 생존기" % name
        meta = "직장인 생존기 결과 '%s' 유형. %s 12번의 회사 사건으로 나의 직장인 성향을 알아보세요." % (name, desc)
        ld = json.dumps({"@context": "https://schema.org", "@type": "WebPage", "name": ogt, "url": url,
                         "description": meta, "image": img, "inLanguage": "ko",
                         "isPartOf": {"@type": "WebSite", "name": "deskfine", "url": SITE + "/"}}, ensure_ascii=False)
        body = [HEAD.format(title=esc(title), url=url, desc=esc(meta), ogt=esc(ogt), img=img, ld=ld, color=color)]
        body.append('<div class="tp"><p class="who">나의 직장인 성향은</p><h1>%s</h1><span class="code">%s</span><p class="ds">%s</p>' % (esc(name), code, esc(desc)))
        if kind == "base":
            body.append('<ul class="axl">')
            for (a, al, b, bl), ch in zip(AX, code):
                lbl = al if ch == a else bl
                body.append("<li><b>%s %s</b>%s</li>" % (ch, esc(lbl), esc(AX_LINE[ch])))
            body.append("</ul>")
        else:
            body.append('<p>%s</p>' % esc(HOW.get(code, "")))
        for para in extra.get(code, []):
            body.append("<p>%s</p>" % link_types(para, types, code))
        body.append('<img class="og" src="og/%s.png" alt="%s 유형 결과 카드" width="1200" height="630" loading="lazy">' % (code, esc(name)))
        share_text = "나는 '%s' 유형이래요. 너는 어떤 직장인이야?" % name
        body.append('<div class="tcta"><a class="btn" href="../game.html">나도 테스트하기</a>'
                    '<button class="btn alt" id="tshare" data-code="%s" data-text="%s">친구한테 보내기</button>'
                    '<a class="btn alt" href="index.html">유형 전체 보기</a></div>' % (code, esc(share_text)))
        body.append('<p class="note" style="margin-top:14px">선택 경향으로 보는 재미용 유형이에요. 매일 사건 카드가 바뀌어서 다시 하면 다른 유형이 나올 수 있어요.</p></div>')
        body.append('<div class="sec"><h2>다른 유형도 보기</h2><a href="../games.html">미니게임 →</a></div>')
        body.append(type_list(types, code))
        body.append(FOOT)
        open(os.path.join(ROOT, "type", code + ".html"), "w", encoding="utf-8").write("\n".join(body))

    # 유형 모음 페이지
    url = SITE + "/type/"
    img = SITE + "/og-cover.png"
    title = "직장인 성향 테스트 유형 %d가지 총정리 · 직장인 생존기 | deskfine" % len(types)
    meta = "야무진 승부사부터 텅장 장인까지. 직장인 생존기에서 나오는 직장인 성향 %d가지를 한 번에 볼 수 있어요. 12번의 회사 사건으로 내 유형도 알아보세요." % len(types)
    ld = json.dumps({"@context": "https://schema.org", "@type": "CollectionPage", "name": title, "url": url,
                     "description": meta, "inLanguage": "ko"}, ensure_ascii=False)
    body = [HEAD.format(title=esc(title), url=url, desc=esc(meta), ogt=esc("직장인 성향 %d가지 · 직장인 생존기" % len(types)), img=img, ld=ld, color=BG[4])]
    body.append('<div class="tp"><p class="who">직장인 생존기 결과 모음</p><h1>직장인 성향 %d가지</h1>'
                '<p class="ds">체력, 평판, 통장 중 무엇을 지키며 버티는지에 따라 유형이 갈려요. 기본 유형 16가지는 네 가지 기준을 섞어서 나와요.</p><ul class="axl">' % len(types))
    for a, al, b, bl in AX:
        body.append("<li><b>%s %s / %s %s</b>%s</li>" % (a, esc(al), b, esc(bl), esc(AX_PAIR[a])))
    body.append('</ul><p>여기에 보너스 유형 3가지와, 특이한 끝을 맞으면 나오는 특이 유형 6가지가 더 있어요.</p>'
                '<div class="tcta"><a class="btn" href="../game.html">내 유형 알아보기</a></div></div>')
    body.append('<div class="sec"><h2>전체 유형</h2></div>')
    body.append(type_list(types))
    body.append(FOOT)
    open(os.path.join(ROOT, "type", "index.html"), "w", encoding="utf-8").write("\n".join(body))
    print("유형 페이지 %d개 + 모음 페이지 생성" % len(types))


if __name__ == "__main__":
    main()
