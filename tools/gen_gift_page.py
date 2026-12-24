#!/usr/bin/env python3
"""연말 동료 선물 묶음 페이지(gift.html)를 만든다.

    python3 tools/gen_gift_page.py

- 상품은 상점(shop.html)에 이미 있는 것만 쓰고, 링크는 links.json 에서 읽는다.
  links.json 에 없는 상품은 상점(shop.html)으로 연결한다(‘상점에서 보기 →’).
- 가격은 네이버쇼핑에서 바뀌므로 적지 않는다. 금액대 제목을 붙이려면 네이버쇼핑 가격을 확인한 뒤에 한다.
- 사이트맵(sitemap.xml)에 gift.html 항목이 없으면 넣는다.
"""
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://www.deskfine.com"
TODAY = "2026-12-22"

# (묶음 제목, 한 줄, [(상품명, 이모지, 한 줄, 고를 때)])
GROUPS = [
    ("추위 많이 타는 동료", "창가 자리, 히터 바람이 안 닿는 자리에 앉은 사람.", [
        ("무릎 담요", "🛏️", "춥다는 사무실, 무릎만 챙겨요.", "의자에 걸어 둘 수 있게 너무 크지 않은 것"),
        ("충전식 손난로", "🔥", "출근길부터 퇴근까지 손을 데워요.", "USB 충전인지, 겉면이 뜨거워지지 않는지"),
    ]),
    ("모니터를 오래 보는 동료", "오후만 되면 목을 돌리고 손목을 터는 사람.", [
        ("어깨 찜질팩", "♨️", "모니터 보느라 굳은 목과 어깨를 데워요.", "무선인지, 온도 단계와 자동 꺼짐이 있는지"),
        ("키보드 팜레스트", "☁️", "타자 칠 때 손목 각도를 받쳐 줘요.", "상대 키보드 길이에 맞는지"),
    ]),
    ("새해 계획 세우는 동료", "연말에 다이어리부터 사는 사람.", [
        ("메모 패드", "📝", "2027년 첫 할 일 목록을 한 장에 적어요.", "책상에 펼쳐 둘 크기인지, 한 장씩 뜯기 쉬운지"),
        ("무소음 타이머", "⏱️", "25분 집중하고 5분 쉬는 걸 알려 줘요.", "알림이 소리 대신 빛이나 진동인지"),
    ]),
    ("마니또·웃음 담당 동료", "부담 없는 가격대가 정해진 연말 선물 교환용.", [
        ("무소음 스트레스볼", "🥎", "회의 중에도 소리 없이 쥐었다 펴요.", "손에 냄새가 남지 않는 재질인지"),
        ("미니 농구대", "🏀", "구겨진 이면지가 공이 돼요.", "모니터나 파티션에 걸리는 방식인지"),
        ("토스트 무드등", "🍞", "야근하는 책상에 노란 불 하나.", "충전식인지, 밝기 조절이 되는지"),
    ]),
]

# 상품명 -> assets/products/{slug}.webp 파일 이름
SLUG = {
    "무릎 담요": "knee-blanket",
    "충전식 손난로": "hand-warmer",
    "어깨 찜질팩": "shoulder-pack",
    "키보드 팜레스트": "wrist-rest",
    "메모 패드": "memo-pad",
    "무소음 타이머": "silent-timer",
    "무소음 스트레스볼": "stress-ball",
    "미니 농구대": "mini-hoop",
    "토스트 무드등": "toast-lamp",
}

HEAD = """<!DOCTYPE html><html lang="ko"><head>
<meta name="google-adsense-account" content="ca-pub-3280019622538809"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>연말 동료 선물 고르기 · deskfine</title><link rel="icon" href="favicon.png?v=20261208"><link rel="stylesheet" href="site.css">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3280019622538809" crossorigin="anonymous"></script>
<link rel="canonical" href="{url}">
<meta name="description" content="{desc}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="deskfine">
<meta property="og:title" content="연말 동료 선물 고르기 · deskfine">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{site}/og-cover.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="연말 동료 선물 고르기 · deskfine">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{site}/og-cover.png">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-6Q23JJHGC8"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}gtag('js',new Date());gtag('config','G-6Q23JJHGC8');</script>
<style>
.gq{{margin:28px 0 10px}}.gq h2{{margin:0 0 4px;font-size:22px;font-weight:900}}.gq p{{margin:0;color:var(--sub);font-weight:700;font-size:14px}}
.grid.g2{{grid-template-columns:repeat(2,minmax(0,1fr))}}
.grid.g3{{grid-template-columns:repeat(3,minmax(0,1fr))}}
.item .ck{{display:block;font-size:12px;color:#4a4a52;font-weight:700;margin:-2px 0 8px}}
.item a.buy{{margin-left:0}}
.tipbox{{margin:30px 0 0;padding:14px 16px;background:#F1FFFB;border:2.5px solid var(--line);border-radius:12px;font-size:14.5px;font-weight:700;line-height:1.7}}
@media(max-width:640px){{.grid.g2,.grid.g3{{grid-template-columns:1fr}}}}
</style>
</head><body><div class="wrap">
<header class="top"><a class="logo" href="index.html"><img src="logo.png" alt="deskfine" height="44"></a><nav class="menu"><a href="index.html">홈</a><a href="game.html">직장인 생존기</a><a href="games.html">미니게임</a><a href="shop.html" class=on>데스크 상점</a><a href="stories.html">살아가는 이야기</a></nav></header>
"""


def esc(s):
    return html.escape(s, quote=True)


def main():
    links = json.load(open(os.path.join(ROOT, "links.json"), encoding="utf-8"))
    url = SITE + "/gift.html"
    desc = "연말에 동료한테 건넬 책상 소품을 받는 사람에 맞춰 묶었어요. 추위 타는 동료, 모니터 오래 보는 동료, 새해 계획 세우는 동료, 마니또까지."
    out = [HEAD.format(url=url, desc=esc(desc), site=SITE)]
    out.append('<div class="hero sm pk"><h1>연말 동료 선물 고르기</h1>'
               '<p>상점에 있는 책상 소품을 받는 사람에 맞춰 묶었어요. 상품 링크는 네이버 쇼핑 커넥트 제휴 링크이고, 가격은 네이버쇼핑에서 확인할 수 있어요.</p></div>')
    for title, line, items in GROUPS:
        out.append('<div class="gq"><h2>%s</h2><p>%s</p></div>' % (esc(title), esc(line)))
        out.append('<div class="%s">' % ("grid g2" if len(items) == 2 else "grid g3"))
        for name, emo, one, check in items:
            u = links.get(name)
            if isinstance(u, str) and u.startswith("https://"):
                buy = '<a class="buy" href="%s" target="_blank" rel="noopener nofollow sponsored">네이버에서 보기 →</a>' % esc(u)
            else:
                buy = '<a class="buy" href="shop.html">상점에서 보기 →</a>'
            out.append('<div class="item"><div class="em has-img"><img src="assets/products/%s.webp" alt="%s" loading="lazy"></div><b>%s</b><p>%s</p>'
                       '<span class="ck">고를 때: %s</span>%s</div>'
                       % (SLUG[name], esc(name), esc(name), esc(one), esc(check), buy))
        out.append('</div>')
    out.append('<p class="tipbox">공공기관이나 선물 금액 규정이 있는 회사라면 규정부터 확인해요. '
               '책상이 좁은 동료한테는 담요나 찜질팩처럼 서랍에 들어가는 쪽이 받기 편해요. '
               '다른 물건도 보고 싶다면 <a href="shop.html">데스크 상점</a>에 16가지가 있어요.</p>')
    out.append('<p class="note" style="margin-top:14px">가격은 바뀔 수 있어서 적지 않았어요. 상품 링크는 네이버 쇼핑 커넥트 제휴 링크예요.</p>')
    out.append('<p class="disc">이 포스팅은 네이버 쇼핑 커넥트 활동의 일환으로 판매 발생 시 수수료를 제공받습니다.</p>')
    out.append('<footer><span>© deskfine</span><span class="fl"><a href="privacy.html">개인정보 처리방침</a><a href="mailto:deskfinehelp@gmail.com">제휴·문의 deskfinehelp@gmail.com</a></span><span>상품 링크는 네이버 쇼핑 커넥트 제휴 링크이며, 구매 시 수수료를 제공받습니다.</span></footer>')
    out.append('</div><script src="lang.js" defer></script></body></html>')
    open(os.path.join(ROOT, "gift.html"), "w", encoding="utf-8").write("\n".join(out) + "\n")

    sp = os.path.join(ROOT, "sitemap.xml")
    xml = open(sp, encoding="utf-8").read()
    if url not in xml:
        entry = ("  <url>\n    <loc>%s</loc>\n    <lastmod>%s</lastmod>\n    <changefreq>weekly</changefreq>\n"
                 "    <priority>0.7</priority>\n  </url>\n" % (url, TODAY))
        m = re.search(r'  <url>\n    <loc>%s/shop\.html</loc>.*?</url>\n' % re.escape(SITE), xml, re.S)
        xml = xml[:m.end()] + entry + xml[m.end():] if m else xml.replace("</urlset>", entry + "</urlset>")
        open(sp, "w", encoding="utf-8").write(xml)
    print("gift.html 생성")


if __name__ == "__main__":
    main()
