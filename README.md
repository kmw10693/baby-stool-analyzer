# baby-stool-analyzer

시각장애인 및 저시력 부모를 위한 영유아 대변 상태 분석 앱입니다.

기저귀를 촬영하면 대변의 색, 묽기, 양, 혈액 및 점액으로 보이는 부분을 분석하고 음성으로 설명합니다. 카메라의 기울기, 흔들림, 밝기를 음성으로 안내하여 화면을 보지 않고도 촬영할 수 있도록 구현했습니다.

- 교과목: 2026-2 졸업프로젝트2
- 팀원: 202112322 김민우, 202212376 차수현

## 실행 화면

<p>
  <img src="docs/screenshots/1-consent.png" width="150" alt="동의 화면">
  <img src="docs/screenshots/2-home.png" width="150" alt="홈 화면">
  <img src="docs/screenshots/3-capture.png" width="150" alt="촬영 화면">
  <img src="docs/screenshots/4-result.png" width="150" alt="결과 화면">
  <img src="docs/screenshots/5-settings.png" width="150" alt="설정 화면">
</p>

Android 에뮬레이터에서 Mock 엔진으로 실행한 화면입니다. 촬영 화면은 가상 카메라를 사용했습니다.

## 주요 기능

- 대변 분석: 색상 11개 범주, 묽기 8개 범주, 양 및 특이 소견 분류
- 위험 신호 안내: 회백색 변, 혈변, 검은 타르변 등에 대한 규칙 10종 적용 및 4단계 심각도 분류 (`info`, `monitor`, `call_doctor`, `urgent`)
- 촬영 보조: 기울기, 흔들림, 밝기 음성 안내, 자동 플래시 및 자동 촬영
- 촬영 방식: 화면 전체 두 번 탭, Android 볼륨키, 자동 촬영 지원
- 결과 안내: 한국어 음성 요약 및 심각도별 진동, 스크린리더 사용 시 중복 발화 방지
- 재촬영 안내: 어두움, 흔들림, 거리, 과노출, 색 왜곡, 가림 등 사진 품질에 따른 안내
- 접근성: `Semantics` 레이블, 고대비 테마, 큰 터치 영역, 기본 글자 크기 유지

## 시스템 구조

```mermaid
flowchart LR
    A["Flutter 앱"] -->|HTTPS| B["이미지 전처리"]
    subgraph Backend["Backend · Node.js / Fastify"]
        B --> C["비전 엔진"]
        C --> D["안전 규칙"]
        D --> E["한국어 요약"]
        C <-->|테스트| M["Mock 엔진"]
    end
    C <-->|API| F["Claude Vision API"]
    E -->|JSON| A
```

서버는 이미지를 전처리한 뒤 비전 모델을 호출하고, 구조화된 분석 결과를 Zod로 검증합니다. 위험 신호의 심각도와 안내 문구는 모델 응답을 바탕으로 별도의 규칙 코드에서 결정합니다. 생후 일수에 따른 태변 예외와 사진 품질에 따른 재촬영 여부도 이 과정에서 처리합니다.

`AnalysisEngine` 인터페이스를 통해 Claude 엔진과 Mock 엔진을 교체할 수 있습니다.

### 기술 스택

| 구분 | 기술 |
|---|---|
| 모바일 | Flutter, Dart |
| 백엔드 | Node.js 20, TypeScript, Fastify |
| 이미지 처리 | Sharp |
| 이미지 분석 | Claude Vision API |
| 스키마 검증 | Zod |
| 테스트 | Vitest, Flutter Test |

### 디렉터리 구조

```text
backend/
├── src/
│   ├── engine/     # Claude, Mock 엔진 및 프롬프트
│   ├── safety/     # 안전 규칙 및 결과 요약
│   └── image/      # 이미지 전처리
└── scripts/        # 분석 검증 및 성능 측정
app/
└── lib/
    ├── capture/    # 촬영 보조
    ├── core/       # 음성, 진동, 볼륨키 처리
    └── screens/    # 앱 화면
docs/               # 설계 문서 및 스크린샷
```

## 실행 방법

### 백엔드

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

서버는 `http://localhost:8080`에서 실행됩니다. `.env`에 `ANTHROPIC_API_KEY`를 설정하면 Claude 엔진을 사용하며, API 키가 없으면 Mock 엔진으로 실행됩니다.

### 모바일 앱

```bash
cd app
flutter pub get
flutter run -d <device-id>
```

앱의 설정 → 개발자 설정에서 서버 주소를 변경할 수 있습니다.

| 실행 환경 | 서버 주소 |
|---|---|
| Android 에뮬레이터 | `http://10.0.2.2:8080` |
| 실기기 | `http://<PC의 LAN IP>:8080` |

플랫폼별 권한 설정은 [app/README.md](app/README.md)를 참고하세요.

## API

| Method | Path | 설명 |
|---|---|---|
| GET | `/healthz` | 서버 상태 및 활성 엔진 조회 |
| POST | `/v1/analyze` | 기저귀 사진 분석 및 결과 반환 |

### 분석 요청 예시

```json
{
  "image": "data:image/jpeg;base64,...",
  "context": {
    "babyAgeDays": 60,
    "feeding": "breast_milk",
    "locale": "ko"
  }
}
```

### 응답 예시 (일부 필드 생략)

```json
{
  "severity": "call_doctor",
  "needsRetake": false,
  "assessment": {
    "color": "white_or_pale",
    "consistency": "pasty",
    "findings": ["none"]
  },
  "triggeredRules": [
    {
      "id": "pale_stool",
      "severity": "call_doctor",
      "message": "회백색·흰색 변은 ..."
    }
  ],
  "spokenSummary": "소아과 연락을 권합니다. 오늘 중으로 소아과에 전화해 지금 상태를 설명하세요. 흰색 또는 회백색 변입니다. ... 이 안내는 진단이 아닙니다.",
  "nextSteps": ["..."],
  "disclaimer": "..."
}
```

오류 응답: `400` 요청 형식 오류, `413` 용량 초과(6MB), `429` 요청 횟수 초과(분당 30회), `502` 분석 실패.

분류 항목과 안전 규칙은 [docs/analysis-model.md](docs/analysis-model.md)에 정리했습니다.

## 테스트 및 성능

저장소 루트에서 각 명령을 실행합니다.

```bash
(cd backend && npm test && npm run typecheck)
(cd app && flutter test)
(cd backend && npx tsx scripts/bench.ts)
```

측정 환경: Apple M1, Node.js 24 

| 항목 | 결과 |
|---|---|
| 백엔드 / 모바일 테스트 | 60개 / 19개 |
| 안전 규칙 검사 | 모델 출력 조합 253,440건 검증 |
| 위험 신호 경고 | 위험 신호 조합 199,680건 모두 `call_doctor` 이상 |
| 정상/괜찮음 오판정 문구 | 0건 |
| 저품질 사진 조건에서 경고 유지 | 133,760건 중 100% |
| 이미지 전처리 (12MP) | p50 응답시간 52ms, p95 응답시간 70ms |
| 서버 응답 (동시 요청 1건, Mock 엔진) | p95 응답시간 41.5ms |
| 서버 처리량 (단일 프로세스) | 약 60 req/s, 오류 0건 |

안전 규칙 검사는 구조화된 모델 출력 조합을 대상으로 진행했습니다.

## 개인정보 및 이용 시 유의사항

- 앱과 분석 서버에 기저귀 사진과 보호자 메모를 저장하지 않습니다.
- 요청 및 응답 본문을 로그에 기록하지 않으며, 인증 헤더는 마스킹합니다.
- Claude 엔진 사용 시 이미지가 Anthropic API로 전송됩니다. 첫 실행 시 사진 전송에 대한 동의를 받습니다.
- 분석 결과는 의료 진단을 대신하지 않습니다.

## 향후 개선 사항

- 의료진이 라벨링한 데이터셋을 활용한 분류 정확도 및 위험 신호 재현율 검증
- 시각장애인 부모 대상 사용성 평가 및 소아청소년과 전문의 자문
- 이미지 색상 보정 및 온디바이스 모델 검토
- 운영 배포 전 외부 API의 데이터 처리 조건 검토
