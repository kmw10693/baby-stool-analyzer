# 분석 모델 정의 (소아과 자문 검토용)

이 문서는 서비스가 사용하는 **분류 어휘**와 **위험 신호 규칙**을 정리합니다.
소아청소년과 / 소아소화기 전문의의 검토와 수정을 전제로 합니다.
코드상 정의: `backend/src/domain/types.ts`, `backend/src/safety/rules.ts`.

## 1. 비전 모델의 역할

비전 모델은 **사진에 보이는 것만 객관적으로 기록**합니다.

- 진단하지 않음, 병명 언급하지 않음, 조언·다음 단계 없음
- "정상 / 건강 / 괜찮음" 같은 안심시키는 표현 금지, 과도한 경고 금지
- 확신이 없으면 `unknown` 을 선택하고 이유를 남김 (추측보다 정직한 unknown)
- 사진 품질(조명·초점·색치우침·가림)이 나쁘면 `imageQuality` 와 `modelConfidence` 를 낮춤

모든 의학적 안내는 아래 **결정적 규칙 계층**에서 생성됩니다.

## 2. 분류 어휘

### 색 (`color`) — 하나만 선택

| 값 | 의미 | 비고 |
|---|---|---|
| `yellow` | 노란색/겨자색 | 모유 수유아에서 흔함 |
| `green` | 녹색 | 흔함, 대개 양성 |
| `brown` | 갈색 | |
| `orange` | 주황색 | |
| `tan` | 옅은 갈색 | |
| `black` | 검은색 | 태변 / 철분 / 특정 음식 / **흑색변** 감별 필요 |
| `bright_red` | 선명한 붉은색 | 혈액 가능 |
| `dark_red` | 짙은 붉은색 | 혈액 가능 |
| `white_or_pale` | 흰색/회백색/점토색 | **위험** — 담즙 배출 문제(담도폐쇄증 등) 선별 대상 |
| `gray` | 회색 | **위험** — 위와 동일 취급 |
| `unknown` | 판단 불가 | |

> `black`, `bright_red`, `dark_red`, `white_or_pale`, `gray` 는 인접 색으로
> 반올림하지 않도록 모델에 강하게 지시함.

### 묽기 (`consistency`) — 하나만 선택

`watery`(물 같은), `mushy`(죽 같은), `seedy`(알갱이 섞인 무른),
`pasty`(된 반죽), `formed_soft`(무르지만 형태 있음), `formed_hard`(단단함),
`pebbles`(딱딱한 콩알), `unknown`

### 특이 소견 (`findings`) — 복수 선택, 없으면 `["none"]`

| 값 | 정의 |
|---|---|
| `visible_red_blood` | 붉은 줄무늬·점·방울, 붉은 젤리 같은 것이 섞임 |
| `black_tarry_appearance` | 검고 **끈적한 타르 같은** 양상 (단순 짙은 갈색·식이성 착색은 제외) |
| `mucus` | 점액(콧물 같은 끈적임) |
| `undigested_food` | 소화되지 않은 음식물 |
| `foam` | 거품 |
| `none` | 없음 |

### 기타 필드

- `approxAmount`: `trace` / `small` / `moderate` / `large` / `unknown`
- `stoolPresent`: 사진에 변이 실제로 보이는지
- `imageQuality`: `good` / `fair` / `poor` + `imageQualityNotes`
- `modelConfidence`: 0.0–1.0
- `objectiveDescription`, `colorDescription`, `consistencyDescription`, `uncertaintyNotes`: 한국어 자유 서술

## 3. 심각도

낮음 → 높음 순: `info` < `monitor` < `call_doctor` < `urgent`
최종 심각도 = 발동된 규칙 중 가장 높은 값.

| 심각도 | 의미 | 사용자 안내 톤 |
|---|---|---|
| `info` | 특이 소견 없음 | 객관적 묘사 + "특별한 위험 신호는 보이지 않습니다" |
| `monitor` | 지켜볼 점 | "다음 배변을 더 확인하세요, 지속·악화 시 문의" |
| `call_doctor` | 소아과 상담 권장 | "오늘 중 소아과에 전화하세요" |
| `urgent` | 즉시 진료 | "지금 바로 연락, 늘어짐/구토 동반 시 응급실·119" |

별도 플래그 **`needsRetake`** — 심각도와 독립.
`stoolPresent=false` 또는 `imageQuality=poor` 또는 `modelConfidence < 0.45`
또는 (`color=unknown` 그리고 `consistency=unknown`) 일 때 참.
참이면 재촬영을 먼저 안내하되, **위험 신호 규칙은 그대로 평가**하여 함께 전달.

## 4. 규칙표

| ID | 조건 | 심각도 | 근거 / 메모 |
|---|---|---|---|
| `image_unclear` | `needsRetake` 참 | `info` | 재촬영 안내. 심각도는 올리지 않음 |
| `pale_stool` | `color` ∈ {`white_or_pale`, `gray`} | `call_doctor` | 회백색 변 = 담즙 배출 장애(담도폐쇄증 등) 선별 신호. 생후 초기 발견이 특히 중요하나 연령 무관하게 진료 권장 |
| `red_blood` | `visible_red_blood` 또는 `color` ∈ {`bright_red`, `dark_red`} | `call_doctor` (양이 `large` 면 `urgent`) | 혈변. 항문열상 등 양성 원인도 있으나 보수적으로 진료 권장 |
| `black_tarry` | `black_tarry_appearance` 소견 | `call_doctor` (양이 `moderate`/`large` 면 `urgent`) | 흑색변 = 상부 위장관 출혈 가능 |
| `black_meconium_context` | `color=black`, 타르 소견 없음, `babyAgeDays ≤ 3` | `info` | 태변 가능. "계속 검거나 끈적하면 문의" 안내 |
| `black_stool` | `color=black`, 타르 소견 없음, 연령 > 3일 또는 미상 | `monitor` | 철분·음식 착색 가능하나 원인 불명·반복 시 문의 |
| `watery_stool` | `consistency=watery` | `monitor` | 단일 사진으로 지속기간·탈수 판단 불가. 반복/지속/탈수 징후 시 연락 안내 |
| `mucus` | `mucus` 소견 | `monitor` | 소량은 흔함. 반복·혈액 동반 시 진료 |
| `hard_stool` | `consistency=pebbles` | `monitor` | 반복 시 변비 상담 |
| `green_stool` | `color=green` | `info` | 흔하고 대개 양성. 안내만 |

### 검토가 필요한 열린 질문

- `red_blood` 를 `large` 가 아니어도 `urgent` 로 올릴지 (예: 다량의 선홍색 혈변)
- 신생아 태변 연령 경계(현재 3일) 및 "지연 태변 배출" 문구
- 이유식 시작 후 `formed_hard` 단독을 `monitor` 로 볼지
- 월령·수유형태(모유/분유/이유식)에 따른 색·묽기 정상 범위 반영 여부
- 보호자가 입력하는 증상(발열, 늘어짐, 구토, 소변량)을 규칙에 포함할지
- `foam`, `undigested_food` 에 대한 안내 문구 추가 여부

## 5. 면책 문구 (매 응답 포함)

> 이 서비스는 사진에 보이는 상태를 설명해 드릴 뿐, 의학적 진단이나 진료를
> 대신하지 않습니다. 아기의 상태가 걱정되면 언제든 소아과 전문의와 상담하세요.

음성 요약 말미(짧은 형태): "이 안내는 진단이 아닙니다."
