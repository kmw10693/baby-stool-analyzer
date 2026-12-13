# 분석 모델 정의 (소아과 자문 검토용)

사진 분석 결과에 사용하는 분류 기준과 위험 신호 처리 규칙을 정리한 문서입니다. 의료진 자문을 통해 검토할 예정인 초안입니다.

아래 수치와 규칙은 자문 전의 설계 기준이며, 임상 검증 결과가 아닙니다.

관련 코드: `backend/src/domain/types.ts`, `backend/src/safety/rules.ts`.

## 1. 비전 모델의 역할

비전 모델은 사진에서 확인할 수 있는 내용을 정해진 형식으로 반환합니다.

- 질병 진단, 병명 언급, 행동 권고는 모델 출력에서 제외합니다.
- 정상 또는 건강 여부를 단정하거나 불필요하게 경고하지 않습니다.
- 분류가 어려운 경우 `unknown`을 반환하고 판단하기 어려운 이유를 기록합니다.
- 조명, 초점, 색 편차, 가림 정도를 고려해 `imageQuality`와 `modelConfidence`를 설정합니다.

위험 신호 안내는 모델의 자유 서술이 아닌 서버의 규칙 코드에서 생성합니다.

## 2. 분류 항목

### 색 (`color`) (단일 선택)

| 값 | 의미 | 비고 |
|---|---|---|
| `yellow` | 노란색/겨자색 | 모유 수유아에서 흔함 |
| `green` | 녹색 | 흔함, 대개 양성 소견 |
| `brown` | 갈색 | |
| `orange` | 주황색 | |
| `tan` | 옅은 갈색 | |
| `black` | 검은색 | 태변 / 철분 / 특정 음식 / 흑색변 감별 필요 |
| `bright_red` | 선명한 붉은색 | 혈액 가능 |
| `dark_red` | 짙은 붉은색 | 혈액 가능 |
| `white_or_pale` | 흰색/회백색/점토색 | 위험 — 담즙 배출 문제(담도폐쇄증 등) 선별 대상 |
| `gray` | 회색 | 위험 — 위와 동일 취급 |
| `unknown` | 판단 불가 | |

`black`, `bright_red`, `dark_red`, `white_or_pale`, `gray`는 다른 유사 색상으로 임의 분류하지 않도록 프롬프트에 명시합니다.

### 묽기 (`consistency`) (단일 선택)

| 값 | 의미 |
|---|---|
| `watery` | 물 같은 변 |
| `mushy` | 죽처럼 무른 변 |
| `seedy` | 알갱이가 섞인 무른 변 |
| `pasty` | 된 반죽 같은 변 |
| `formed_soft` | 무르지만 형태가 있는 변 |
| `formed_hard` | 단단하고 형태가 있는 변 |
| `pebbles` | 딱딱한 콩알 형태의 변 |
| `unknown` | 판단 불가 |

### 특이 소견 (`findings`) (복수 선택, 해당 사항이 없으면 `["none"]`)

| 값 | 정의 |
|---|---|
| `visible_red_blood` | 붉은 줄무늬·점·방울, 붉은 젤리 같은 것이 섞임 |
| `black_tarry_appearance` | 검고 끈적한 타르 같은 양상 (단순 짙은 갈색·식이성 착색은 제외) |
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

심각도는 `info`, `monitor`, `call_doctor`, `urgent` 순으로 높아집니다. 여러 규칙에 해당하면 가장 높은 심각도를 적용합니다.

| 심각도 | 의미 | 사용자 안내 예시 |
|---|---|---|
| `info` | 특이 소견 없음 | 객관적 묘사 + "특별한 위험 신호는 보이지 않습니다" |
| `monitor` | 지켜볼 점 | "다음 배변을 더 확인하세요, 지속·악화 시 문의" |
| `call_doctor` | 소아과 상담 권장 | "오늘 중 소아과에 전화하세요" |
| `urgent` | 즉시 진료 | "지금 바로 연락, 늘어짐/구토 동반 시 응급실·119" |

### 재촬영 조건

다음 조건 중 하나라도 만족하면 `needsRetake`를 `true`로 설정합니다.

- `stoolPresent = false`
- `imageQuality = poor`
- `modelConfidence < 0.45`
- `color = unknown`이고 `consistency = unknown`인 경우

재촬영 여부와 심각도는 별도로 관리합니다. 재촬영이 필요하더라도 위험 신호 규칙을 평가하고 결과를 함께 전달합니다.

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
| `green_stool` | `color=green` | `info` | 흔하고 대개 양성 소견. 안내만 |

### 의료진 검토 항목

- `red_blood`의 `urgent` 분류 조건 확대 여부
- 태변 분류 기준(현재 생후 3일)과 지연 태변 배출 안내 문구
- 이유식 시작 후 `formed_hard`에 대한 `monitor` 적용 여부
- 월령 및 수유 형태(모유, 분유, 이유식)에 따른 분류 기준 반영 여부
- 보호자가 입력한 증상(발열, 늘어짐, 구토, 소변량)의 규칙 반영 여부
- `foam`, `undigested_food` 에 대한 안내 문구 추가 여부

## 5. 면책 문구 (매 응답 포함)

> 이 서비스는 사진에 보이는 상태를 설명해 드릴 뿐, 의학적 진단이나 진료를
> 대신하지 않습니다. 아기의 상태가 걱정되면 언제든 소아과 전문의와 상담하세요.

음성 요약 마지막 문장: "이 안내는 진단이 아닙니다."
