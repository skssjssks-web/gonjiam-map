#!/usr/bin/env python3
"""cplogis.co.kr/bus (통근버스 탑승지 안내) 읽어 gi/bus/*.json 만들기.
사용: bus_parse.py <첫 화면 html> <출력 폴더>
- 첫 화면에서 근무조(shift)·출근일(base_date) 목록을 읽고, 조합마다 다시 받아 읽음.
- 이름·전화 같은 개인정보는 페이지에 없음(탑승지·시간·위치만).
- 내용이 바뀔 때만 파일이 바뀌도록 '받은 시각'은 넣지 않음(바뀐 시각 = 내용 지문 바뀔 때).
"""
import sys, re, json, html, os, hashlib, urllib.request, urllib.parse, time
from datetime import datetime, timezone, timedelta

URL = "https://cplogis.co.kr/bus"
KST = timezone(timedelta(hours=9))
UA = "Mozilla/5.0 (Linux; Android 14) GiBus"

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ko"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")

def txt(s):
    s = re.sub(r"<svg.*?</svg>", "", s, flags=re.S)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()

def one(pat, s, d=""):
    m = re.search(pat, s, re.S)
    return m.group(1) if m else d

def parse(page):
    out = {}
    out["shifts"] = [{"v": v, "n": txt(n)} for v, n in re.findall(r'<option value="([^"]*)"[^>]*>(.*?)</option>', one(r'<select name="shift".*?>(.*?)</select>', page))]
    out["shift_sel"] = one(r'<option value="([^"]*)" selected', page)
    seg = one(r'<span class="cpbus-seg">(.*?)</span>\s*</span>', page)
    out["dates"] = [{"d": d, "n": txt(n), "on": "is-on" in c} for d, c, n in re.findall(r'name="base_date" value="([^"]+)" class="([^"]*)"[^>]*>(.*?)</button>', seg)]
    out["base_date"] = one(r'<input type="hidden" name="base_date" value="([^"]+)"', page)
    out["head"] = txt(one(r'<div class="cpbus-sect">\s*<h2>.*?</h2>\s*<span>(.*?)</span>', page))
    out["start"] = txt(one(r'<span class="cpbus-fixed">(.*?)</span>', page))
    if not out["start"]:  # 확정 전(예정) 날은 모양이 다름 → 작업시작 줄 글에서 시각만
        row = one(r'<span class="cpbus-clabel">작업시작</span>(.*?)</div>', page)
        row = re.sub(r'<span class="cpbus-state">.*?</span>\s*</span>', '', row, flags=re.S)
        # 「탑승 시간 … 작업시작 HH:MM 기준」 머리글이 실제 고른 값 → 먼저 씀(작업시작 줄엔 선택지 여러 개가 섞임)
        out["start"] = one(r'작업시작\s*(\d{1,2}:\d{2})', out.get("head", "") or "") or one(r'(\d{1,2}:\d{2})', txt(row))
    out["start_state"] = txt(one(r'<span class="cpbus-state">(.*?)</span>', page))
    # 공지
    nots = []
    for blk in re.findall(r'<li>\s*<button type="button" class="cpbus-nrow(.*?)</button>\s*</li>', one(r'<ul class="cpbus-nlist">(.*?)</ul>', page), re.S):
        ph = one(r'data-photos="([^"]*)"', blk)
        try: ph = json.loads(html.unescape(ph)) if ph else []
        except Exception: ph = []
        nots.append({"t": txt(one(r'class="cpbus-ntitle">(.*?)</span>', blk)), "d": txt(one(r'class="cpbus-ndate">(.*?)</span>', blk)), "img": ph})
    out["notice"] = nots
    # 좌표·길찾기
    mk = {}
    try:
        md = json.loads(one(r'CPBusMapData\s*=\s*(\{.*?\});\s*\n', page, "{}"))
        for m in md.get("markers", []):
            mk[str(m.get("id"))] = m
    except Exception:
        pass
    stops = []
    ul = one(r'<ul class="cpbus-stops">(.*)</ul>\s*</div>\s*</div>', page)
    parts = re.split(r'<li class="cpbus-stop[^"]*" id="cpbus-stop-(\d+)"[^>]*>', ul)
    for i in range(1, len(parts), 2):
        rid, b = parts[i], parts[i + 1]
        st = {"id": rid, "name": txt(one(r'<b class="cpbus-name">(.*?)</b>', b))}
        st["via"] = 'class="cpbus-tag"' in b
        st["live"] = txt(one(r'<span class="cpbus-livetag">(.*?)</span>', b))
        st["loc"] = txt(one(r'<span class="cpbus-loc">.*?<span>(.*?)</span>', b))
        times = []
        for bk, t in re.findall(r'<span class="cpbus-t" data-bk="([^"]*)"[^>]*>(.*?)</span></span>', b, re.S):
            times.append({"bk": bk, "car": txt(one(r"<i>(.*?)</i>", t)), "t": txt(one(r"<b>(.*?)</b>", t)), "em": txt(one(r"<em>(.*?)</em>", t)), "st": txt(one(r'cpbus-tstate">(.*?)</span>', t))})
        st["times"] = times
        vias = []
        for v in re.findall(r'<div class="cpbus-via"[^>]*>(.*?)</ol>', b, re.S):
            path = [{"t": txt(one(r'cpbus-tl-time">(.*?)</span>', li)), "n": txt(re.sub(r"<small>.*?</small>", "", one(r'cpbus-tl-name">(.*?)</span>\s*$', li + "\n") or one(r'cpbus-tl-name">(.*)', li))), "here": "is-here" in cls}
                    for cls, li in re.findall(r'<li class="([^"]*)"[^>]*>(.*?)</li>', v, re.S)]
            vias.append({"car": txt(re.sub(r"<small>.*", "", one(r'cpbus-via-h">(.*?)</div>', v))), "msg": txt(one(r"<small>(.*?)</small>", one(r'cpbus-via-h">(.*?)</div>', v))), "path": path})
        st["path"] = vias
        m = mk.get(rid, {})
        st["link"] = html.unescape(one(r'<a class="cpbus-act[^"]*" href="([^"]+)"', b)) or m.get("link", "")
        if m: st["lat"], st["lng"] = m.get("lat"), m.get("lng")
        stops.append(st)
    out["stops"] = stops
    return out

def kst_now():
    return datetime.now(KST)

def cycle_key(now, start_hm):
    """읽기 주기 = 매일 start_hm(KST)부터 다음 날 start_hm 전까지. 그 시작 날짜가 열쇠."""
    h, m = map(int, start_hm.split(":"))
    st = now.replace(hour=h, minute=m, second=0, microsecond=0)
    if now < st:
        st -= timedelta(days=1)
    return st.strftime("%Y-%m-%d")

def main():
    # 사용: bus_parse.py --auto <출력 폴더> [--force]   (예전: bus_parse.py <html> <폴더>)
    args = sys.argv[1:]
    force = "--force" in args
    args = [a for a in args if a != "--force"]
    if args[0] == "--auto":
        odir, first = args[1], None
    else:
        first, odir = args[0], args[1]
    os.makedirs(odir, exist_ok=True)
    cfgp, stp, lp = (os.path.join(odir, n) for n in ("config.json", "state.json", "latest.json"))
    cfg = {"start": "06:00", "stop_on_new_date": True}
    try: cfg.update(json.load(open(cfgp, encoding="utf-8")))
    except Exception: pass
    state = {}
    try: state = json.load(open(stp, encoding="utf-8"))
    except Exception: pass
    old = {}
    try: old = json.load(open(lp, encoding="utf-8"))
    except Exception: pass
    now = kst_now(); ck = cycle_key(now, cfg["start"])
    # 그날(주기) 이미 새 날짜를 반영했으면 더 안 읽음
    if not force and state.get("cycle") == ck and state.get("done"):
        print("오늘 주기", ck, "이미 반영 끝 → 안 읽음"); return
    if state.get("cycle") != ck:
        state = {"cycle": ck, "done": False, "first_read": ""}
    if first:
        page0 = open(first, encoding="utf-8").read()
    else:
        try: page0 = get(URL)
        except Exception as e:
            print("🔴 받기 실패", e); return
    p0 = parse(page0)
    if not p0["stops"] and not p0["dates"]:
        print("🔴 탑승지·날짜를 하나도 못 읽음 — 페이지 모양이 바뀌었거나 막힘"); return
    boards = []
    shifts = p0["shifts"] or [{"v": p0["shift_sel"], "n": ""}]
    for sh in shifts:
        for dt in (p0["dates"] or [{"d": p0["base_date"], "n": ""}]):
            if sh["v"] == p0["shift_sel"] and dt["d"] == p0["base_date"]:
                p = p0
            else:
                q = urllib.parse.urlencode({"shift": sh["v"], "base_date": dt["d"]})
                try:
                    time.sleep(1); p = parse(get(URL + "?" + q))
                except Exception as e:
                    print("받기 실패", q, e); continue
            boards.append({"shift": sh["v"], "shift_n": sh["n"] or p.get("head", ""), "date": p["base_date"] or dt["d"], "date_n": dt["n"],
                           "start": p["start"], "start_state": p["start_state"], "head": p["head"], "stops": p["stops"]})
    stamp = now.strftime("%Y-%m-%d %H:%M")
    if not state.get("first_read"): state["first_read"] = stamp
    # 날짜 바뀜 = 지난번에 없던 출근일이 새로 생김(출근 시각은 같을 수 있어서 날짜로 봄)
    olddates = sorted({b.get("date") for b in old.get("boards", []) if b.get("date")})
    newdates = sorted({b["date"] for b in boards if b["date"]})
    added = [d for d in newdates if d not in olddates]
    body = {"src": URL, "notice": p0["notice"], "boards": boards}
    fp_src = json.dumps({"n": [(n["t"], n["d"]) for n in p0["notice"]], "b": boards}, ensure_ascii=False, sort_keys=True)
    fp = hashlib.sha1(fp_src.encode()).hexdigest()[:12]
    if added and olddates:
        state.update({"done": bool(cfg.get("stop_on_new_date", True)), "done_at": stamp, "new_dates": added})
        print("새 출근일", added, "→ 반영하고 이번 주기 그만 읽음")
    json.dump(state, open(stp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    if old.get("fp") == fp:
        print("바뀐 것 없음", fp); return
    body.update({"fp": fp, "changed": stamp, "prev_fp": old.get("fp", ""), "new_dates": added if olddates else []})
    json.dump(body, open(lp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for b in boards:
        if not b["date"]: continue
        hp = os.path.join(odir, "d", b["date"] + ".json")
        os.makedirs(os.path.dirname(hp), exist_ok=True)
        json.dump({"src": URL, "changed": stamp, "board": b}, open(hp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("갱신", fp, stamp, "보드", len(boards), "탑승지", [len(b["stops"]) for b in boards])

if __name__ == "__main__":
    main()
