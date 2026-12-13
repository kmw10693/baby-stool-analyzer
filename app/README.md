# Flutter App

시각장애인 부모를 위한 영유아 대변 상태 분석 서비스의 모바일 앱입니다. 기저귀 사진을 촬영해 서버로 전송하고, 분석 결과를 음성과 진동으로 전달합니다.

## 주요 기능

- 가속도계 기반 기울기 및 흔들림 감지, 음성 촬영 안내
- `flutter_tts`를 이용한 분석 결과 음성 출력
- 위험 신호의 심각도에 따른 진동 패턴 제공
- `Semantics`를 이용한 스크린리더 지원 및 중복 음성 출력 방지
- 고대비 테마 및 글자 크기 설정 지원
- 아기 정보, 음성 속도, 서버 주소 등 기기 내 설정 저장

분석 결과는 백엔드에서 받은 안내 문구를 수정하지 않고 출력합니다.

## 디렉터리 구조

```text
lib/
├── main.dart                  # 앱 진입점 및 테마 설정
├── models/
│   └── analysis.dart          # 분석 결과 모델
├── core/
│   ├── speech.dart            # TTS 및 발화 우선순위 관리
│   ├── haptics.dart           # 플랫폼별 진동 처리
│   └── settings.dart          # 사용자 설정 관리
├── data/
│   └── api_client.dart        # 분석 API 호출 및 오류 처리
├── capture/
│   └── framing_guide.dart     # 기울기 및 흔들림 감지
└── screens/                   # 동의, 홈, 촬영, 결과, 설정 화면
```

## 개발 환경

- Flutter SDK
- Android SDK (Android 개발 시)
- Xcode (iOS 개발 시, macOS)

개발 환경을 구성한 후 아래 명령어로 설치 상태를 확인합니다.

```bash
flutter doctor
```

`ios/`, `android/` 디렉터리는 생성되어 있으므로 별도로 생성할 필요는 없습니다.

## 실행 방법

저장소 루트에서 백엔드를 실행합니다.

```bash
cd backend
npm run dev
```

다른 터미널에서 저장소 루트로 이동한 후 앱을 실행합니다.

```bash
cd app
flutter pub get
flutter devices
flutter run -d <device-id>
```

### 서버 주소

| 실행 환경 | 서버 주소 |
|---|---|
| Android 에뮬레이터 | `http://10.0.2.2:8080` |
| iOS 시뮬레이터 | `http://localhost:8080` |
| Android / iOS 실기기 | `http://<PC의 LAN IP>:8080` |

앱의 설정 화면에서 서버 주소를 변경할 수 있으며, 입력한 주소는 `shared_preferences`에 저장됩니다. 실기기에서 로컬 서버에 연결할 경우 PC와 같은 네트워크에 연결해야 합니다.

macOS에서 로컬 IP 주소를 확인하려면 다음 명령어를 사용합니다.

```bash
ipconfig getifaddr en0
```

## 플랫폼 설정

### iOS

`ios/Runner/Info.plist`에서 카메라 사용 권한을 설정합니다.

```xml
<key>NSCameraUsageDescription</key>
<string>기저귀 사진을 찍어 변의 상태를 설명해 드리기 위해 카메라를 사용합니다.</string>
```

로컬 HTTP 서버에 연결하는 개발 환경에서는 필요한 경우 ATS 예외를 설정합니다.

```xml
<key>NSAppTransportSecurity</key>
<dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
</dict>
```

### Android

`android/app/src/main/AndroidManifest.xml`에서 다음 권한을 확인합니다.

```xml
<uses-permission android:name="android.permission.CAMERA"/>
<uses-permission android:name="android.permission.INTERNET"/>
<uses-permission android:name="android.permission.VIBRATE"/>
```

개발 중 HTTP 서버에 연결해야 하는 경우 `<application>`에 `android:usesCleartextTraffic="true"` 설정을 적용할 수 있습니다.

HTTP 예외 설정은 개발 환경에서만 사용하며, 운영 환경에서는 HTTPS로 통신합니다.

## 테스트

```bash
cd app
flutter test
```

2026년 12월 13일 기준 테스트 결과입니다.

| 항목 | 결과 |
|---|---|
| Android 디버그 빌드 | Pixel 4a 에뮬레이터 (API 33)에서 실행 확인 |
| 주요 기능 | 동의, 촬영, 분석 결과 확인 |
| Flutter 테스트 | 19개 통과 |
| 실기기 테스트 | 미진행 |
| 위젯 테스트 | 미작성 |

## 알려진 제약 및 개선 사항

- Android는 심각도별 진동 패턴을 사용하며, iOS는 시스템 햅틱 피드백을 일정 간격으로 반복하는 방식으로 구현했습니다.
- 실제 촬영 환경에서 기울기 허용 범위(20도)와 흔들림 임계값(1.4)을 검증하고 조정해야 합니다.
- 실기기에서 카메라, 센서, 진동 및 TTS 발화 우선순위 동작을 추가로 검증해야 합니다.
