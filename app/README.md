# 앱 (Flutter)

시각장애인 부모를 위한 영유아 대변 상태 설명 앱의 모바일 클라이언트.

> **현재 상태 (2026-12-13):** `ios/`·`android/` 플랫폼 폴더가 생성되어 있고, Android
> 디버그 빌드가 에뮬레이터(Pixel 4a, API 33)에서 동의 → 촬영 → 결과까지 동작합니다.
> `flutter test` 19개 통과. 실기기 테스트는 아직입니다. 아래 1~2단계는 새 개발 환경을
> 꾸릴 때만 필요합니다.

## 설계 전제

**앱이 직접 음성을 냅니다.** 기저귀를 가는 동안 부모는 양손이 바쁘고, VoiceOver의
포커스 순서를 스와이프로 훑을 여유가 없습니다. 그래서 `flutter_tts`로 앱이 먼저
말합니다. 동시에 모든 위젯에 `Semantics`를 달아 VoiceOver로도 정상 탐색이 되고,
스크린리더가 켜져 있으면 중복 발화를 억제합니다(`SpeechService.screenReaderActive`).

**결과 문장은 백엔드가 쓴 그대로 읽습니다.** 앱은 요약을 다시 쓰거나 부드럽게
다듬지 않습니다. 그 문장의 수위는 백엔드 안전 규칙이 정한 것이고, 앱에서 친절하게
바꾸면 그 판단이 조용히 무력화됩니다.

```
lib/
  main.dart                   앱 진입점, 테마(고대비), 텍스트 배율 하한
  models/analysis.dart        백엔드 AnalyzeResult의 Dart 미러
  core/speech.dart            TTS 단일 소유자, 우선순위 기반 발화 큐
  core/haptics.dart           플랫폼별 진동 (iOS 제약 처리)
  core/settings.dart          생년월일·수유·속도·서버주소 (shared_preferences)
  data/api_client.dart        POST /v1/analyze, 모든 실패를 한국어 문장으로
  capture/framing_guide.dart  가속도계 → 기울기·흔들림 촬영 가이드
  screens/                    home / capture / result / settings
```

## 1. 툴체인 설치

```sh
brew install --cask flutter
xcode-select --install          # 이미 설치됨
```

Xcode는 App Store에서 설치합니다. **약 10GB가 필요하고 현재 여유 공간이
부족할 수 있으니 디스크를 먼저 확인하세요.**

```sh
df -h /
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept
flutter doctor
```

## 2. 플랫폼 폴더 생성

`ios/`와 `android/`가 없으므로 기존 `lib/`·`pubspec.yaml`을 보존한 채 생성합니다.

```sh
cd app
flutter create --platforms=ios,android --project-name baby_stool_analyzer .
flutter pub get
```

## 3. iOS 설정 (필수)

### 카메라 권한 문구

`ios/Runner/Info.plist`에 추가합니다. **없으면 카메라 접근 시 앱이 그냥 죽습니다.**

```xml
<key>NSCameraUsageDescription</key>
<string>기저귀 사진을 찍어 변의 상태를 설명해 드리기 위해 카메라를 사용합니다.</string>
```

### 평문 HTTP 허용 (개발 중에만)

iOS는 App Transport Security로 평문 HTTP를 기본 차단합니다. 로컬 백엔드를
`http://`로 붙이려면 예외가 필요합니다.

```xml
<key>NSAppTransportSecurity</key>
<dict>
  <key>NSAllowsLocalNetworking</key>
  <true/>
</dict>
```

> 운영 배포에서는 이 예외를 빼고 백엔드를 HTTPS로 올려야 합니다. 기저귀 사진은
> 민감한 개인정보이고, 평문 전송은 같은 네트워크의 누구에게나 노출됩니다.

### 서명

무료 Apple ID로도 본인 기기 설치는 되지만 **7일마다 만료**되어 재설치해야 합니다.
반복 시연이 필요하면 유료 개발자 계정($99/년)이 편합니다.

## 4. Android 설정

`android/app/src/main/AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.CAMERA"/>
<uses-permission android:name="android.permission.INTERNET"/>
<uses-permission android:name="android.permission.VIBRATE"/>
```

평문 HTTP로 개발하려면 `<application ... android:usesCleartextTraffic="true">`도
필요합니다(운영에서는 제거).

## 5. 서버 주소

**`localhost`는 실기기에서 동작하지 않습니다** — 폰 자신을 가리킵니다.

| 환경 | 주소 |
|---|---|
| Android 에뮬레이터 | `http://10.0.2.2:8080` (기본값) |
| iOS 시뮬레이터 | `http://localhost:8080` |
| **실기기(iPhone/Android)** | `http://<맥의 LAN IP>:8080` |

맥의 IP 확인:

```sh
ipconfig getifaddr en0
```

백엔드는 이미 `HOST=0.0.0.0`으로 바인딩하므로 LAN에서 접근 가능합니다. 앱의
**설정 → 서버 주소**에서 입력하면 `shared_preferences`에 저장됩니다.

## 6. 실행

```sh
cd backend && npm run dev     # 터미널 1
cd app && flutter devices     # 터미널 2 — 기기 확인
flutter run -d <device-id>
```

카메라가 필요하므로 **시뮬레이터가 아닌 실기기**에서 테스트해야 합니다.

## 알려진 제약

### iOS 진동

iOS는 안드로이드처럼 임의 길이·세기의 진동 패턴을 허용하지 않습니다. Core
Haptics가 정해둔 몇 가지 피드백 종류만 쓸 수 있어서, `vibration` 패키지의
`pattern`/`intensities` 인자는 iOS에서 무시되고 단일 탭으로 축약됩니다.

`core/haptics.dart`는 이를 숨기지 않고 분기합니다. 안드로이드에서는 심각도를
진동 리듬으로 인코딩하고, iOS에서는 시스템 임팩트를 실제 지연을 두고 반복해
가장 가까운 등가물을 만듭니다. `Haptics.supportsPatterns`가 이 차이를 노출하며,
설정 화면이 사용자에게 그대로 설명합니다.

### 아직 검증되지 않은 것

- **실기기 테스트 없음.** 에뮬레이터에서만 확인했습니다. 특히 `framing_guide.dart`의 기울기 임계값
  (`levelToleranceDegrees` 20도, `motionThreshold` 1.4)은 책상에서 정한 추정치라
  실제로 기저귀 위에서 폰을 들고 맞춰봐야 합니다
- **TTS 발화 겹침.** `SpeechService`의 우선순위 큐는 실기기에서 검증이 필요합니다
- 위젯 테스트 없음
