# Gi 기기 안 사진 판독 (12-08)
- 사진을 서버·지니로 보내지 않고 폰/PC 안에서 글자를 읽는다. 돈 안 듦.
- det.onnx / rec.onnx / dict.txt = PaddleOCR PP-OCRv5 (mobile det + korean rec), Apache-2.0. ort*.js/.wasm = onnxruntime-web 1.31.1 (MIT).
- giocr.js = 읽기(세 번) + 중계 인수인계 표 풀기, worker.js = 화면 안 멈추게 따로 돌리는 일꾼.
- 화면 쪽 코드는 gi/index.html 의 ginOcr·goc*.
