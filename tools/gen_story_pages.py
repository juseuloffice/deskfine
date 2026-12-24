#!/usr/bin/env python3
"""stories.json 의 글마다 정적 페이지(stories/<슬러그>.html)를 만든다.

이야기 목록(stories.html)은 자바스크립트로 stories.json 을 그려 왔기 때문에
검색 로봇이 글 본문을 읽기 어려웠다. 글마다 고유 주소를 가진 정적 페이지를 만들어
검색 유입과 공유 미리보기를 받을 수 있게 한다.

    python3 tools/gen_story_pages.py

- 슬러그는 stories.json 의 "slug" 를 쓴다. 없으면 title 로 만든다.
- 페이지 설명(desc)과 본문 뒤 한 줄(tip)은 아래 DESC / TIP 에서 읽는다.
  새 글을 넣을 때 여기에 한 줄씩 추가하면 된다.
- 사이트맵(sitemap.xml)의 stories/<슬러그>.html 항목도 함께 맞춘다.
- 글에 "picks": [{"name": 상품명, "line": 한 줄, "check": 고르는 기준}] 이 있으면
  본문 뒤에 "이 글에 나온 물건" 상자를 붙인다. 상품명이 links.json 에 있으면 그 제휴 링크(네이버
  쇼핑 커넥트)로, 없으면 상점(../shop.html)으로 연결하고, 제휴 링크 안내를 제목 아래와 상자 안에 둔다.
  picks 가 있는 글은 TIP 한 줄이 없어도 된다.
"""
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://www.deskfine.com"
TODAY = "2026-12-17"

# 슬러그별 페이지 설명 (검색 결과에 보이는 한두 줄)
DESC = {
    "year-end-desk-reset":
        "서랍 첫 칸을 쏟는 데서 시작하는 연말 책상 정리. 안 쓴 물건은 상자에 모으고, 키보드 틈을 비우고, 새 달력엔 아는 날짜부터 적는다.",
    "winter-office-dry-eyes":
        "히터 바람이 얼굴로 오면 눈도 입술도 금방 마른다. 의자를 옮기고, 텀블러를 두고, 점심시간엔 눈을 데운다. 겨울 사무실 건조함 챙기는 순서.",
    "meeting-sleepy-defense":
        "회의는 길고 조명은 밝고 커피는 이미 식었다. 졸음이 오는 건 의지 문제가 아니라 환경 문제라서, 자리에서 바꿀 수 있는 것부터.",
    "cold-feet-office-order":
        "손은 장갑으로 버틸 수 있지만 발은 다르다. 사무실에서 발이 시릴 때, 히터를 켜기 전에 확인할 세 가지 순서.",
    "solo-lunch-without-awkward":
        "같이 먹을 사람이 없어서가 아니라 오늘은 혼자 먹고 싶어서. 혼밥이 어색해지는 지점은 대개 식당 문 앞에서부터.",
    "annual-leave-without-guilt":
        "연차 사유는 짧게, 날짜는 구체적으로. 눈치가 커지는 이유는 사유가 아니라 갑작스러움입니다. 연차를 덜 눈치 보고 쓰는 순서.",
    "skip-company-dinner-naturally":
        "회식에서 빠지는 말은 두 문장을 넘기지 않는 게 좋아요. 1차만 참석하기부터 미리 말하는 타이밍까지, 자연스럽게 빠지는 법.",
    "warm-winter-office-desk":
        "히터 주변 30센티미터 비우기부터 무릎담요·머그워머 놓을 자리까지. 겨울 사무실 책상을 따뜻하고 안전하게 정리하는 순서.",
    "winter-desk-by-temperature":
        "히터 아래는 여름, 창가 자리는 한겨울. 온열매트부터 발토시까지, 손끝이 굳지 않는 12월 사무실 책상 세팅법.",
    "monitor-brightness-eye-distance":
        "모니터 밝기, 간접조명, 팔 하나 거리. 하루 여덟 시간 화면을 보면서 눈이 덜 아팠으면 해서 바꾼 세 가지.",
    "three-pm-desert-hour":
        "점심은 소화되고 퇴근은 멀고, 눈꺼풀만 무거운 오후 세 시. 억지로 설득하지 말고 20분을 기다리는 법.",
    "monday-first-15-minutes":
        "금요일에 덮어 둔 서류부터 굳은 커피 자국까지. 월요일 아침 15분, 책상부터 치운다.",
    "cables-subtract-not-tie":
        "충전기 둘, 이어폰, 모니터, 정체불명의 선 하나. 케이블 정리의 핵심은 묶는 게 아니라 줄이는 것.",
    "three-minutes-before-leaving":
        "모니터를 끄고, 창을 열고, 내일 할 일을 세 줄. 퇴근 전 3분이 다음 날 아침을 바꾼다.",
    "monday-852-am":
        "지하철에서 내려 회사까지 400미터. 오늘 하루 중 가장 조용한 시간, 이어폰 속 노래 한 곡 이야기.",
    "lunch-menu-politics":
        "'아무거나 좋아요'는 사실 가장 어려운 주문이다. 오늘도 세 명이 동시에 괜찮다고 했고, 결국 어제 그 집.",
    "payday-feeling":
        "통장에 숫자가 찍히는 순간은 기쁜데, 일주일 뒤 반으로 줄어 있는 건 왜 놀랍지 않을까.",
    "after-the-meeting":
        "한 시간 회의가 끝나고 노트에 남은 건 '다음 주까지' 하나. 누가, 무엇을, 은 끝내 나오지 않았다.",
    "desk-five-minutes-before-leaving":
        "식은 커피, 접힌 포스트잇, 내일의 나에게 남긴 메모. 내일의 나한테 메모 한 장 남기고 일어난다.",
    "friday-4pm":
        "시계가 4시를 넘기면 업무 시간이 다르게 흐른다. 주말까지 두 시간, 그 사실이 모두를 너그럽게 만든다.",
}

# 본문 뒤에 붙는 한 줄. (앞 문장, 링크 글자, 링크 주소, 뒤 문장)
TIP = {
    "meeting-sleepy-defense":
        ("회의가 끝나고 머리를 식히고 싶다면 ",
         "미니게임", "../games.html", "에서 삼 분만 놀고 돌아오세요."),
    "cold-feet-office-order":
        ("무릎담요나 발토시처럼 발을 데워 주는 물건은 ",
         "데스크 상점", "../shop.html", "에서 모아 두었어요."),
    "solo-lunch-without-awkward":
        ("점심시간에 시간이 조금 남는다면 ",
         "자리 맞추기", "../desk/", "에서 점심 책상 한 판을 해 보세요."),
    "annual-leave-without-guilt":
        ("연차 낸 날 회사 생각이 따라오면 ",
         "직장인 생존기", "../game.html", "가 한 판 있어요."),
    "skip-company-dinner-naturally":
        ("회식 대신 집으로 가는 길이 조금 심심하다면 ",
         "미니게임", "../games.html", " 한 판으로 하루를 마무리할 수 있어요."),
    "warm-winter-office-desk":
        ("무릎담요나 머그워머 같은 겨울 소품은 ",
         "데스크 상점", "../shop.html", "에서 모아 두었어요."),
    "winter-desk-by-temperature":
        ("손이 시린 쪽에 둘 담요나 머그워머 같은 겨울 소품은 ",
         "데스크 상점", "../shop.html", "에 모여 있어요."),
    "monitor-brightness-eye-distance":
        ("화면 뒤에 둘 작은 조명이나 눈이 편한 소품도 ",
         "데스크 상점", "../shop.html", "에 있어요."),
    "three-pm-desert-hour":
        ("세 시에 손을 잠깐 움직이면 ",
         "미니게임", "../games.html", " 한 판에 3분이 금방 가요."),
    "monday-first-15-minutes":
        ("정리한 책상 기분을 이어 가기 좋은 ",
         "직장인 생존기", "../game.html", "도 한 판 있어요."),
    "cables-subtract-not-tie":
        ("정리하고 남은 선을 담을 정리용품은 ",
         "데스크 상점", "../shop.html", "에 있어요."),
    "three-minutes-before-leaving":
        ("퇴근 전 3분이 남는다면 오늘 하루를 ",
         "직장인 생존기", "../game.html", "로 한 번 되짚어 볼 수 있어요."),
    "monday-852-am":
        ("출근길에 오늘의 사건이 궁금할 때는 ",
         "직장인 생존기", "../game.html", "가 한 판 있어요."),
    "lunch-menu-politics":
        ("점심 메뉴를 정하다 지쳤다면 오후엔 ",
         "미니게임", "../games.html", "으로 3분쯤 쉬어 갈 수 있어요."),
    "payday-feeling":
        ("월급날의 작은 사치로 책상 위에 둘 것을 찾는다면 ",
         "데스크 상점", "../shop.html", "에 모여 있어요."),
    "after-the-meeting":
        ("회의가 남긴 '다음 주까지'를 잠깐 잊고 싶다면 ",
         "직장인 생존기", "../game.html", "가 한 판 있어요."),
    "desk-five-minutes-before-leaving":
        ("내일의 나에게 남길 메모를 다 썼다면 ",
         "미니게임", "../games.html", "으로 오늘을 마무리할 수 있어요."),
    "friday-4pm":
        ("금요일 오후 4시, 남은 두 시간은 ",
         "미니게임", "../games.html", " 한 판으로 넘길 수 있어요."),
}

DAY = {"MON": "월요일", "TUE": "화요일", "WED": "수요일", "THU": "목요일", "FRI": "금요일"}

HEAD = """<!DOCTYPE html><html lang="ko"><head>
<meta name="google-adsense-account" content="ca-pub-3280019622538809"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3280019622538809" crossorigin="anonymous"></script>
<title>{title}</title><link rel="icon" href="../favicon.png?v=20261208"><link rel="stylesheet" href="../site.css">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="ko" href="{url}">
<link rel="alternate" hreflang="x-default" href="{url}">
<meta name="description" content="{desc}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="deskfine">
<meta property="og:title" content="{ogt}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{img}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="deskfine — 평범함을 거부하는 MZ 오피스 놀이터">
<meta property="og:locale" content="ko_KR">
<meta property="article:published_time" content="{date}">
<meta property="article:section" content="{section}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{ogt}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{img}">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-6Q23JJHGC8"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}gtag('js',new Date());gtag('config','G-6Q23JJHGC8');</script>
<script type="application/ld+json">{ld}</script>
<style>
.pw{{max-width:780px;margin:0 auto}}
.crumb{{font-size:12.5px;font-weight:800;color:var(--sub);margin:0 2px 12px}}
.crumb a{{text-decoration:none;border-bottom:2px solid var(--line)}}
.post{{background:#fff;border:3px solid var(--line);border-radius:20px;box-shadow:8px 8px 0 var(--line);padding:30px 32px 26px;margin-bottom:26px}}
.post .pm{{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12.5px;font-weight:800;color:#54545c;margin-bottom:10px}}
.post .pm b{{border:2px solid var(--line);border-radius:99px;padding:1px 10px;background:{color};color:var(--ink);font-size:11.5px;letter-spacing:.3px}}
.post h1{{font-size:34px;line-height:1.28;letter-spacing:-1px;margin:0 0 16px;font-weight:900;word-break:keep-all}}
.post .bd p{{margin:0 0 16px;font-size:16.5px;line-height:1.85;word-break:keep-all}}
.post .bd p:last-child{{margin-bottom:0}}
.post .sig{{text-align:right;color:#5b5b64;font-weight:700;font-size:13px;margin:16px 0 0}}
.post .tip{{margin-top:22px;padding:14px 16px;background:#F1FFFB;border:2.5px solid var(--line);border-radius:12px;font-size:14.5px;font-weight:700;line-height:1.7;word-break:keep-all}}
.post .tip a{{font-weight:900;color:var(--navy)}}
.pnav{{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:26px}}
.pnav a{{flex:1 1 220px;text-decoration:none;background:#fff;border:3px solid var(--line);border-radius:14px;padding:10px 16px;box-shadow:4px 4px 0 var(--line);font-weight:900;font-size:14px;word-break:keep-all}}
.pnav a small{{display:block;color:var(--sub);font-weight:700;font-size:11.5px;margin-bottom:2px}}
.pnav a.next{{text-align:right}}
.post .aff{{margin:-6px 0 14px;font-size:12.5px;font-weight:800;color:#54545c}}
.picks{{margin-top:22px;padding:16px 18px 14px;background:#FFFBEA;border:2.5px solid var(--line);border-radius:14px}}
.picks h2{{font-size:16px;margin:0 0 10px;font-weight:900}}
.picks ul{{list-style:none;margin:0;padding:0}}
.picks li{{padding:10px 0;border-top:2px dashed #d9d3bf;font-size:14.5px;line-height:1.65;word-break:keep-all}}
.picks li:first-child{{border-top:0;padding-top:0}}
.picks li b{{font-weight:900}}
.picks li .ck{{display:block;font-size:13px;color:#4a4a52;font-weight:700}}
.picks li a{{display:inline-block;margin-top:4px;font-size:12px;font-weight:900;background:var(--pk);color:#fff;border:2px solid var(--line);border-radius:6px;padding:0 8px;text-decoration:none}}
.picks .disc{{margin:10px 0 0;font-size:12.5px}}
.ix{{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}}
.ix a{{display:block;text-decoration:none;color:var(--ink);border:3px solid var(--line);border-radius:16px;padding:14px 18px;box-shadow:5px 5px 0 var(--line);font-weight:900;word-break:keep-all}}
.ix a span{{display:block;font-size:12.5px;font-weight:700;color:#3b3b42;margin-top:4px}}
.ix a:nth-child(1){{background:#FFF7D6}}.ix a:nth-child(2){{background:#E6F8F0}}
.ix a:nth-child(3){{background:#E6F3FF}}.ix a:nth-child(4){{background:#FFEBF1}}
@media(max-width:640px){{.post{{padding:22px 18px 20px;box-shadow:5px 5px 0 var(--line)}}.post h1{{font-size:26px}}.post .bd p{{font-size:16px}}.ix{{grid-template-columns:1fr}}}}
</style>
</head><body><div class="wrap">
<header class="top"><a class="logo" href="../index.html"><img src="../logo.png" alt="deskfine" height="44"></a><nav class="menu"><a href="../index.html">홈</a><a href="../game.html">직장인 생존기</a><a href="../games.html">미니게임</a><a href="../shop.html">데스크 상점</a><a href="../stories.html" class=on>살아가는 이야기</a></nav><details class="lang"><summary aria-label="언어 선택: 한국어"><svg class="globe" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.8 2.9 4.2 6 4.2 9.5s-1.4 6.6-4.2 9.5c-2.8-2.9-4.2-6-4.2-9.5s1.4-6.6 4.2-9.5z"/></svg><span>KO</span><svg class="caret" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M2 4.2l4 4 4-4"/></svg></summary><div class="lang-menu"><a href="{slug}.html" hreflang="ko" lang="ko" aria-current="true">한국어</a><a href="../en/stories.html" hreflang="en" lang="en">English</a><a href="../ja/stories.html" hreflang="ja" lang="ja">日本語</a></div></details></header>
"""

FOOT = """<footer><span>© deskfine</span><span class="fl"><a href="../privacy.html">개인정보 처리방침</a><a href="mailto:deskfinehelp@gmail.com">제휴·문의 deskfinehelp@gmail.com</a></span><span>상품 소개에 제휴 링크가 포함되면 해당 상품에 안내 문구가 표시돼요.</span></footer>
</div><script src="../lang.js" defer></script></body></html>
"""

COLORS = ["#FFF7D6", "#E6F8F0", "#FFEBF1", "#E6F3FF", "#F3ECFF"]


def esc(s):
    return html.escape(s, quote=True)


def sentences(body):
    return [s for s in re.split(r"(?<=[.!?])\s+", body.strip()) if s]


def paragraphs(body, target=160):
    out, cur = [], ""
    for s in sentences(body):
        if cur and len(cur) + len(s) + 1 > target and len(cur) > 90:
            out.append(cur)
            cur = s
        else:
            cur = (cur + " " + s) if cur else s
    if cur:
        out.append(cur)
    if len(out) == 1 and len(out[0]) > 320:  # 너무 길면 반으로
        half = len(out[0]) // 2
        cut = out[0].rfind("다. ", 0, half + 80)
        if cut > 0:
            out = [out[0][:cut + 2].strip(), out[0][cut + 3:].strip()]
    return out


def slugify(title):
    table = {
        "겨울 책상 세팅, 온도부터": "winter-desk-by-temperature",
        "모니터 밝기와 눈의 거리": "monitor-brightness-eye-distance",
        "오후 세 시의 사막 시간": "three-pm-desert-hour",
        "월요일 오전 15분의 힘": "monday-first-15-minutes",
        "케이블은 묶지 말고 줄인다": "cables-subtract-not-tie",
        "퇴근 전 3분, 책상 리셋": "three-minutes-before-leaving",
        "월요일 아침 8시 52분": "monday-852-am",
        "점심 메뉴 정하기의 정치학": "lunch-menu-politics",
        "월급날의 마음": "payday-feeling",
        "회의가 끝나고 남은 것": "after-the-meeting",
        "퇴근 5분 전의 책상": "desk-five-minutes-before-leaving",
        "금요일 오후 4시": "friday-4pm",
    }
    return table[title]


def main():
    path = os.path.join(ROOT, "stories.json")
    stories = json.load(open(path, encoding="utf-8"))
    links = json.load(open(os.path.join(ROOT, "links.json"), encoding="utf-8"))
    out_dir = os.path.join(ROOT, "stories")
    os.makedirs(out_dir, exist_ok=True)

    # 목록(stories.html)과 같은 순서: 날짜 내림차순, 같은 날짜는 원래 순서 유지
    order = sorted(range(len(stories)), key=lambda i: (-int(stories[i]["date"].replace("-", "")), i))

    made = []
    for i, idx in enumerate(order):
        s = stories[idx]
        slug = s.get("slug") or slugify(s["title"])
        url = "%s/stories/%s.html" % (SITE, slug)
        img = SITE + "/og-cover.png"
        modified = max(TODAY, s["date"])
        date = s["date"]
        date_ko = "%s.%s.%s" % (date[0:4], date[5:7], date[8:10])
        section = s.get("tag") or "직장인 일기"
        desc = DESC[slug]
        title = "%s · deskfine 이야기" % s["title"]
        ogt = "%s · 살아가는 이야기" % s["title"]
        ld = json.dumps({
            "@context": "https://schema.org",
            "@graph": [
                {
                    "@type": "Article",
                    "headline": s["title"],
                    "description": desc,
                    "datePublished": date,
                    "dateModified": modified,
                    "inLanguage": "ko",
                    "articleSection": section,
                    "author": {"@type": "Organization", "name": s.get("sig", "deskfine")},
                    "publisher": {"@type": "Organization", "name": "deskfine",
                                  "logo": {"@type": "ImageObject", "url": SITE + "/logo.png"}},
                    "image": img,
                    "mainEntityOfPage": {"@type": "WebPage", "@id": url},
                    "isPartOf": {"@type": "WebSite", "name": "deskfine", "url": SITE + "/"},
                },
                {
                    "@type": "BreadcrumbList",
                    "itemListElement": [
                        {"@type": "ListItem", "position": 1, "name": "홈", "item": SITE + "/"},
                        {"@type": "ListItem", "position": 2, "name": "살아가는 이야기", "item": SITE + "/stories.html"},
                        {"@type": "ListItem", "position": 3, "name": s["title"], "item": url},
                    ],
                },
            ],
        }, ensure_ascii=False)
        body = [HEAD.format(title=esc(title), url=url, desc=esc(desc), ogt=esc(ogt), img=img,
                            ld=ld, date=date, section=esc(section), color=COLORS[i % len(COLORS)], slug=slug)]
        body.append('<div class="pw">')
        body.append('<p class="crumb"><a href="../index.html">홈</a> › <a href="../stories.html">살아가는 이야기</a> › %s</p>' % esc(s["title"]))
        body.append('<article class="post">')
        meta = [date_ko]
        if s.get("day"):
            meta.append(DAY.get(s["day"], s["day"]))
        meta_html = " · ".join(meta)
        body.append('<div class="pm"><b>%s</b><span>%s</span></div>' % (esc(section), esc(meta_html)))
        body.append("<h1>%s</h1>" % esc(s["title"]))
        picks = s.get("picks") or []
        if picks:
            body.append('<p class="aff">이 글에는 네이버 쇼핑 커넥트 제휴 링크가 있어요.</p>')
        body.append('<div class="bd">')
        for p in paragraphs(s["body"]):
            body.append("<p>%s</p>" % esc(p))
        body.append("</div>")
        body.append('<p class="sig">- %s</p>' % esc(s.get("sig", "deskfine 직장인 일기")))
        if picks:
            body.append('<section class="picks"><h2>이 글에 나온 물건</h2><ul>')
            for pk in picks:
                u = links.get(pk["name"])
                if isinstance(u, str) and u.startswith("https://"):
                    buy = '<a href="%s" target="_blank" rel="noopener nofollow sponsored">네이버에서 보기 →</a>' % esc(u)
                else:
                    buy = '<a href="../shop.html">상점에서 보기 →</a>'
                body.append('<li><b>%s</b> %s<span class="ck">고르는 기준: %s</span>%s</li>'
                            % (esc(pk["name"]), esc(pk["line"]), esc(pk["check"]), buy))
            body.append('</ul><p class="disc">이 포스팅은 네이버 쇼핑 커넥트 활동의 일환으로 판매 발생 시 수수료를 제공받습니다.</p></section>')
        if slug in TIP:
            pre, label, href, post = TIP[slug]
            body.append('<p class="tip">%s<a href="%s">%s</a>%s</p>' % (pre, href, esc(label), post))
        body.append("</article>")
        # 이전 / 다음 글
        body.append('<nav class="pnav">')
        if i > 0:
            prev = stories[order[i - 1]]
            body.append('<a href="%s.html"><small>← 이전 글</small>%s</a>' % (prev["slug"], esc(prev["title"])))
        if i < len(order) - 1:
            nxt = stories[order[i + 1]]
            body.append('<a class="next" href="%s.html"><small>다음 글 →</small>%s</a>' % (nxt["slug"], esc(nxt["title"])))
        body.append("</nav>")
        body.append('<div class="sec"><h2>여기서 더 놀기</h2><a href="../stories.html">이야기 전체 보기 →</a></div>')
        body.append('<div class="ix">')
        body.append('<a href="../game.html">직장인 생존기<span>12번의 회사 사건으로 오늘의 나 알아보기</span></a>')
        body.append('<a href="../games.html">미니게임<span>쉬는 시간 3분이면 한 판</span></a>')
        body.append('<a href="../shop.html">데스크 상점<span>책상 위에 둘 소품 둘러보기</span></a>')
        body.append('<a href="../stories.html">살아가는 이야기<span>포스트잇처럼 짧은 글 더 보기</span></a>')
        body.append("</div></div>")
        body.append(FOOT)
        open(os.path.join(out_dir, slug + ".html"), "w", encoding="utf-8").write("\n".join(body))
        made.append((slug, s["title"], url, modified))

    # sitemap.xml: 기존 stories/<슬러그>.html 항목을 지우고 새로 넣는다
    sp = os.path.join(ROOT, "sitemap.xml")
    xml = open(sp, encoding="utf-8").read()
    xml = re.sub(r'\n  <url>\n    <loc>%s/stories/[^<]+</loc>.*?</url>' % re.escape(SITE), "", xml, flags=re.S)
    block = []
    for slug, title, url, modified in made:
        block.append("  <url>\n    <loc>%s</loc>\n    <lastmod>%s</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>" % (url, modified))
    xml = xml.replace("</urlset>", "\n".join(block) + "\n</urlset>")
    xml = re.sub(r'(<loc>%s/stories\.html</loc>\s*<lastmod>)[^<]+' % re.escape(SITE),
                 r'\g<1>' + max(m[3] for m in made), xml)
    open(sp, "w", encoding="utf-8").write(xml)
    print("이야기 정적 페이지 %d개 생성: %s" % (len(made), ", ".join(m[0] for m in made)))


if __name__ == "__main__":
    main()
