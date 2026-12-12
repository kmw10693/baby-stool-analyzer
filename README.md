# baby-stool-analyzer

시각장애인·저시력 부모를 위한 **영유아 대변 상태 음성 설명 앱**

> 졸업프로젝트2 (2026-2) · 팀명: [팀명 입력]
> 팀원: 202112322 김민우 / [학번 이름] / [학번 이름]

기저귀 사진을 찍으면 변의 색, 묽기, 피·점액 섞임 여부를 **음성과 진동으로** 알려 줍니다.
눈이 보이는 부모가 기저귀를 갈며 자연스럽게 얻는 정보를 시각장애인 부모도 같은 시점에 얻게 하는 것이 목표입니다.

<p>
  <img src="docs/screenshots/1-consent.png" width="150" alt="동의 화면">
  <img src="docs/screenshots/2-home.png" width="150" alt="홈 화면">
  <img src="docs/screenshots/3-capture.png" width="150" alt="촬영 화면">
  <img src="docs/screenshots/4-result.png" width="150" alt="결과 화면">
  <img src="docs/screenshots/5-settings.png" width="150" alt="설정 화면">
</p>

<sub>왼쪽부터 동의, 홈, 촬영, 결과, 설정 화면. Android 에뮬레이터 + Mock 엔진으로 캡처 (촬영 화면 배경은 에뮬레이터의 가상 카메라).</sub>

## 핵심 원칙: 진단이 아니라 "묘사 + 경고"

- **AI는 보이는 것만 묘사합니다.** 색 11종, 묽기 8종, 특이 소견 같은 정해진 어휘로만 답하고, 확신이 없으면 `unknown`을 고릅니다.
- **병원에 가야 하는지는 규칙 코드가 정합니다.** 회백색 변, 혈변, 검은 타르변 같은 의학적으로 확립된 위험 신호만 결정적 규칙으로 판정합니다.
- **"정상입니다", "괜찮습니다" 같은 판정은 하지 않습니다.** 잘못된 안심이 위험 신호를 가리는 것을 막고, 의료기기 규제 리스크도 피하기 위해서입니다.

## 주요 기능

| 기능 | 설명 |
|---|---|
| 대변 상태 설명 | 사진 한 장으로 색·묽기·특이 소견·양을 한국어 문장으로 설명 |
| 위험 신호 경고 | 규칙 10종, 심각도 4단계 (`info` / `monitor` / `call_doctor` / `urgent`). 첫 문장에 판정과 할 일을 말함 |
| 화면 없이 촬영 | 가속도계로 기울기·흔들림, 미리보기 밝기로 어두움을 판단해 음성으로 안내. 어두우면 플래시 자동 점등, 조건이 맞으면 자동 촬영 |
| 어디서든 셔터 | 뷰파인더 전체 두 번 탭, Android 볼륨키, 자동 촬영 |
| 음성 + 진동 결과 | 심각도별 진동 횟수(1~4회)로 결과를 먼저 알리고 음성 요약을 읽음. 스크린리더가 켜져 있으면 중복 발화하지 않음 |
| 원인별 재촬영 안내 | 어두움, 흔들림, 너무 멂, 과노출, 색 치우침, 가림을 구분해 고칠 방법을 말함. 흐린 사진이라도 위험 신호는 함께 전달 |
| 태변 구분 | 생년월일로 생후 일수를 계산해 생후 3일 이내의 검은 변은 태변 가능성을 먼저 안내 |
| 접근성 | 모든 컨트롤에 `Semantics` 레이블, 고대비 테마, 큰 터치 영역, 시스템 글자 크기 축소 방지 |
| 개인정보 | 사진·요청 본문을 서버에 저장하거나 로그로 남기지 않음. 첫 실행 시 사진 전송 사실을 음성으로 고지하고 동의를 받음 |

## 구조

```
앱 (Flutter)  ──HTTPS──▶  백엔드 (Node 20 · Fastify)  ──▶  Claude 비전 API
                          1. 전처리   EXIF 제거·회전 보정·1024px 축소
                          2. 비전 엔진  정해진 어휘로 묘사만 반환 (tool 호출 + zod 재검증)
                          3. 안전 규칙  심각도 판정 (결정적 코드)
                          4. 한국어 요약  음성용·상세용 문장, 다음 행동
```

비전 엔진은 `AnalysisEngine` 인터페이스 뒤에 있어 Claude 엔진과 Mock 엔진을 환경변수로 바꿉니다. **API 키가 없어도 Mock 엔진으로 전체 흐름을 시연할 수 있습니다.**

```
backend/   분석 엔진 + API 서버 (TypeScript)
  src/engine/    Claude·Mock 엔진, 프롬프트
  src/safety/    rules.ts (안전 규칙), summary.ts (한국어 요약)
  src/image/     전처리
  scripts/       verify-engine.ts, run-batch.ts (실사진 평가), bench.ts (성능 측정)
app/       Flutter 모바일 앱
  lib/capture/   framing_guide.dart (기울기·흔들림), light_meter.dart (밝기)
  lib/core/      speech.dart (TTS), haptics.dart (진동), volume_shutter.dart
  lib/screens/   consent / home / capture / result / settings
docs/      제안서, 소아과 검토용 분석 모델 정의, 스크린샷
```

## 실행 방법

### 백엔드

```bash
cd backend
npm install
cp .env.example .env    # 키 없이도 mock 엔진으로 동작
npm run dev             # http://localhost:8080
```

실제 분석을 하려면 `.env`에 `ANTHROPIC_API_KEY`를 넣습니다. 키가 있으면 자동으로 Claude 엔진을 씁니다.

### 앱

```bash
cd app
flutter pub get
flutter run -d <device-id>
```

서버 주소는 앱의 **설정 → 개발자 설정**에서 바꿉니다. Android 에뮬레이터 기본값은 `http://10.0.2.2:8080`, 실기기는 `http://<PC의 LAN IP>:8080`입니다. 플랫폼별 권한 설정은 [`app/README.md`](app/README.md)에 있습니다.

## API

| 메서드 | 경로 | 설명 |
|---|---|---|
| `GET` | `/healthz` | 상태 및 활성 엔진 |
| `POST` | `/v1/analyze` | 이미지 분석 → 구조화 결과 + 한국어 음성 요약 |

요청:

```json
{
  "image": "data:image/jpeg;base64,...",
  "context": { "babyAgeDays": 60, "feeding": "breast_milk", "locale": "ko" }
}
```

응답 (요약):

```json
{
  "severity": "call_doctor",
  "needsRetake": false,
  "assessment": { "color": "white_or_pale", "consistency": "pasty", "findings": ["none"], "...": "..." },
  "triggeredRules": [{ "id": "pale_stool", "severity": "call_doctor", "message": "회백색·흰색 변은 ..." }],
  "spokenSummary": "소아과 연락을 권합니다. 오늘 중으로 소아과에 전화해 지금 상태를 설명하세요. 흰색 또는 회백색 변입니다. ... 이 안내는 진단이 아닙니다.",
  "nextSteps": ["..."],
  "disclaimer": "..."
}
```

오류는 400(형식), 413(용량 초과, 6MB), 429(분당 30회 초과), 502(분석 실패)이며 메시지는 앱이 그대로 읽을 수 있는 한국어 문장입니다.

분류 어휘와 규칙표 전체는 [`docs/analysis-model.md`](docs/analysis-model.md)에 정리했습니다.

## 테스트와 성능

```bash
cd backend && npm test && npm run typecheck   # 테스트 60개
cd app && flutter test                         # 테스트 19개
cd backend && npx tsx scripts/bench.ts         # 성능 측정
```

2026-12-13, Apple M1 / Node 24 기준 측정값:

| 항목 | 결과 |
|---|---|
| 안전 규칙 전수 검사 (모델 출력 조합 253,440건) | 위험 신호 199,680건 모두 `call_doctor` 이상, "정상·괜찮" 문구 0건 |
| 흐린 사진에서도 위험 신호 경고 유지 | 133,760건 중 100% |
| 이미지 전처리 (12MP 원본) | p50 52ms, p95 70ms |
| 서버 처리 (동시 1건, Mock 엔진) | p95 41.5ms |
| 서버 처리량 (단일 프로세스) | 약 60 req/s에서 포화, 오류 0 |

실제 기저귀 사진에 대한 모델 정확도는 라벨된 데이터셋을 확보하지 못해 아직 측정하지 못했습니다. 데이터가 생기면 `scripts/run-batch.ts`로 바로 평가할 수 있습니다.

## 프라이버시

- 기저귀 사진과 보호자 메모는 저장하지 않고 처리 후 폐기합니다.
- 요청/응답 본문은 로그에 남기지 않으며, 인증 헤더는 마스킹합니다.
- Claude 엔진을 쓰면 이미지가 Anthropic API로 전송됩니다. 운영 배포 전에는 데이터 처리 계약과 고지, 또는 온디바이스 모델 이전을 검토해야 합니다.

## 한계와 다음 단계

- [ ] 의료진 라벨이 붙은 사진으로 색·묽기 정확도와 위험 신호 재현율(목표 0.98) 측정
- [ ] 시각장애인 부모 대상 사용성 평가 (촬영 성공률, SUS)
- [ ] 소아청소년과 전문의 자문으로 규칙·문구 확정
- [ ] 기저귀 흰 부분을 기준색으로 쓰는 화이트밸런스
- [ ] 색·묽기 분류의 온디바이스 모델 이전
