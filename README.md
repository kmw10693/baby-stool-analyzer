# baby-stool-analyzer

시각장애인·저시력 부모님을 위한 **아기 대변 상태 설명 서비스**.

눈이 보이는 부모가 기저귀를 보고 자연스럽게 얻는 정보(색, 묽기, 피·점액 여부)를
시각장애인 부모님도 **음성과 진동으로** 동일하게 얻도록 돕습니다.

## 핵심 원칙 — "진단"이 아니라 "묘사 + 경고"

- **주 기능:** 사진에 보이는 것을 객관적으로 설명 ("겨자색, 씨앗 같은 알갱이가 섞인 무른 변입니다")
- **보조 기능:** 의학적으로 확립된 위험 신호만 규칙 기반으로 경고
  (회백색/흰색 변, 붉은 피, 검은 타르변)
- "정상 / 건강 / 괜찮음" 이라는 **판단은 하지 않습니다.**
  오탐 시 안전 문제 + 의료기기 규제 리스크를 피하기 위함입니다.

## 저장소 구성

```
backend/   분석 엔진 + API 프록시 (이 저장소에서 먼저 구현하는 부분)
docs/      분석 모델 정의 · API 규격 (소아과 자문 검토용)
app/       Flutter 모바일 앱 (다음 단계)
```

## backend

Node 20+ / TypeScript / Fastify. 비전 분석은 Anthropic Claude 비전 모델을 사용하며,
API 키 없이도 `ENGINE=mock` 으로 전체 흐름을 돌려볼 수 있습니다.

### 실행

```bash
cd backend
npm install
cp .env.example .env      # 필요 시 값 수정 (키 없이도 mock 으로 동작)
npm run dev               # http://localhost:8080
```

### 테스트 / 타입체크

```bash
npm test
npm run typecheck
```

### 엔드포인트

| 메서드 | 경로 | 설명 |
|---|---|---|
| `GET` | `/healthz` | 상태 및 활성 엔진 |
| `POST` | `/v1/analyze` | 이미지 분석 → 구조화 결과 + 한국어 음성 요약 |

`POST /v1/analyze` 요청:

```json
{
  "image": "data:image/jpeg;base64,...",
  "context": {
    "babyAgeDays": 12,
    "feeding": "breast_milk",
    "locale": "ko",
    "note": "3일째 이런 색이에요"
  }
}
```

응답(요약):

```json
{
  "schemaVersion": "1.0",
  "severity": "call_doctor",
  "needsRetake": false,
  "assessment": { "color": "white_or_pale", "consistency": "pasty", "...": "..." },
  "triggeredRules": [{ "id": "pale_stool", "severity": "call_doctor", "message": "회백색·흰색 변은 ..." }],
  "spokenSummary": "흰색 또는 회백색 변입니다. ... 소아과에 연락하시는 것이 좋겠습니다. ... 이 안내는 진단이 아닙니다.",
  "detailedSummary": "…",
  "nextSteps": ["오늘 중으로 소아과에 전화해 …", "…"],
  "disclaimer": "이 서비스는 …"
}
```

### 파이프라인

```
이미지 업로드
  → 전처리 (EXIF 제거·회전 보정, 축소, sRGB, 선택적 화이트밸런스)   src/image/
  → 비전 엔진: 구조화된 "객관적 묘사"만 반환 (조언·진단 없음)        src/engine/
  → 안전 규칙: 위험 신호 판정, 심각도 산출                          src/safety/rules.ts
  → 한국어 요약: 음성용 / 상세용 텍스트 + 다음 단계 생성            src/safety/summary.ts
```

비전 모델은 **묘사만** 하고, 모든 의학적 안내는 결정적(rule-based) 계층에서 만듭니다.
이렇게 나누면 환각으로 인한 잘못된 의학적 주장을 줄이고, 규칙을 소아과 전문의가 직접 검토할 수 있습니다.
→ 분석 어휘와 규칙표: [`docs/analysis-model.md`](docs/analysis-model.md)

## 프라이버시

- 기저귀 사진과 보호자 메모는 **저장하지 않습니다.** 처리 후 폐기.
- 요청/응답 본문은 로그에 남기지 않으며, 자격증명 헤더는 마스킹합니다.
- `ENGINE=claude` 일 때 이미지는 Anthropic API로 전송됩니다. 프로덕션 배포 전
  데이터 처리 계약(DPA)·고지, 또는 온디바이스/자체 호스팅 모델로의 이전을 검토하세요.

## 상태

- [x] 분석 엔진 + API 프록시 (mock / Claude 전환, 안전 규칙, 한국어 요약, 테스트)
- [ ] Anthropic 키 연결 후 실제 이미지셋으로 정확도·위험신호 민감도 측정
- [ ] Flutter 앱: 접근성 촬영 플로우(음성 가이드), TTS·햅틱 결과, 로컬 히스토리
- [ ] 소아과 자문 검토 → 규칙·문구 확정
