#!/usr/bin/env bash
# Gi 사진 판독 받아 풀기 (지니 쪽) — 12-08 강화판. 프로젝트 폴더(/mnt/project-files) 없이도 저장소만 있으면 됨.
# 사용: GI_IN_KEY=<cfg gi_in_key> bash tools/gi_in_fetch.sh 2,3,4
#   열쇠 = Supabase(dzizyirxriqkqtxqmjcj) execute_sql: select v from rv_private.cfg where k='gi_in_key'
#   (열쇠는 메모·파일·커밋에 적지 말 것, 환경변수로만)
# 결과: /tmp/gi-in/<id>.jpg (원본)  +  /tmp/gi-in/z/<id>-NN.png (읽기용 확대 띠: 위→아래 겹치게, 2배 확대·선명)
#   → 판독 1회차 = 원본, 2회차 = 확대 띠. 둘이 다른 줄만 3회차.
set -euo pipefail
IDS="$1"; [ -n "${GI_IN_KEY:-}" ] || { echo "GI_IN_KEY 없음"; exit 1; }
echo "$IDS" | grep -Eq '^[0-9]{1,12}(,[0-9]{1,12}){0,19}$' || { echo "ids 모양"; exit 1; }
R=skssjssks-web/gonjiam-map
OUT=/tmp/gi-in; W=$OUT/git; rm -rf "$W" "$OUT/z"; mkdir -p "$OUT/z"
python3 -c 'import cryptography, PIL' 2>/dev/null || pip install -q cryptography pillow >/dev/null 2>&1 || true
for try in 1 2; do
  gh api -X POST repos/$R/actions/workflows/gi-inbox.yml/dispatches -f ref=main -f "inputs[ids]=$IDS" >/dev/null
  echo "일꾼 시작($try) · 기다리는 중"
  for i in $(seq 1 36); do sleep 5
    if git clone -q --depth 1 -b gi-inbox https://github.com/$R "$W" 2>/dev/null; then
      if git -C "$W" log -1 --format=%s | grep -q " $IDS\$"; then break 2; fi; rm -rf "$W"; fi
  done
done
[ -d "$W" ] || { echo "🔴 6분 안에 사진이 안 왔음(gh api repos/$R/actions/runs 로 일꾼 확인)"; exit 1; }
cat "$W/list.txt"
python3 -I - "$W" "$OUT" <<'PY'
import os,sys,base64,glob
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
src,out=sys.argv[1],sys.argv[2]
k=AESGCM(base64.b64decode(os.environ['GI_IN_KEY']))
try:
    from PIL import Image, ImageFilter, ImageOps
except Exception:
    Image=None
for f in sorted(glob.glob(src+'/*.b64')):
    b=base64.b64decode(open(f).read())
    try: data=k.decrypt(b[:12],b[12:],None)
    except Exception as e: print('🔴 못 풂',f,e); continue
    i=os.path.basename(f)[:-4]; p=f'{out}/{i}.jpg'; open(p,'wb').write(data)
    if not Image: print(p,len(data),'바이트 (확대 띠 없음: PIL 없음)'); continue
    im=Image.open(p).convert('RGB'); w,h=im.size
    # 읽기용 띠: 2배 확대 뒤 높이 1400px 씩, 200px 겹침 (Read 가 줄이지 않는 크기)
    s=2 if w<=1100 else 1
    big=im.resize((w*s,h*s),Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2,percent=120,threshold=2))
    big=ImageOps.autocontrast(big,cutoff=1)
    W2,H2=big.size; step=1200; n=0; y=0
    while True:
        y2=min(H2,y+1400); big.crop((0,y,W2,y2)).save(f'{out}/z/{i}-{n:02d}.png'); n+=1
        if y2>=H2: break
        y+=step
    print(p,len(data),'바이트',f'{w}x{h}','확대 띠',n,'장')
PY
