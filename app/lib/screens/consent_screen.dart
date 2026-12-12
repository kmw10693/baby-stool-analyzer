import 'dart:async';

import 'package:flutter/material.dart';

import '../core/haptics.dart';
import '../core/settings.dart';
import '../core/speech.dart';

/// Spoken once, before the first photo: where the picture goes.
///
/// A nappy photo is sensitive, and a parent who cannot read a privacy page
/// should still hear plainly that it leaves the phone. Nothing is sent until
/// they accept.
class ConsentScreen extends StatefulWidget {
  const ConsentScreen({
    super.key,
    required this.settings,
    required this.speech,
    required this.haptics,
    required this.onAccepted,
  });

  final Settings settings;
  final SpeechService speech;
  final Haptics haptics;
  final VoidCallback onAccepted;

  static const notice =
      '시작하기 전에 알려 드립니다. 찍은 기저귀 사진은 분석 서버로 보내지고, '
      '서버는 변의 상태 설명을 받기 위해 외부 인공지능 서비스인 앤트로픽의 클로드에 사진을 전달합니다. '
      '이 앱은 사진과 결과를 휴대폰에 저장하지 않으며, 공유 버튼을 누를 때만 다른 앱으로 보냅니다. '
      '이 앱의 설명은 의학적 진단이 아닙니다. '
      '동의하시면 화면 아래의 동의하고 시작하기 버튼을 누르세요.';

  @override
  State<ConsentScreen> createState() => _ConsentScreenState();
}

class _ConsentScreenState extends State<ConsentScreen> {
  @override
  void initState() {
    super.initState();
    unawaited(widget.speech.speak(ConsentScreen.notice,
        priority: SpeechPriority.important));
  }

  Future<void> _accept() async {
    await widget.haptics.tap();
    await widget.speech.stop();
    await widget.settings.setPrivacyConsent(true);
    widget.onAccepted();
  }

  Future<void> _repeat() async {
    await widget.haptics.tap();
    await widget.speech.speak(ConsentScreen.notice,
        priority: SpeechPriority.important);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        title: const Text('사진 전송 안내'),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            const Text(
              '사진은 어디로 가나요?',
              style: TextStyle(fontSize: 26, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 16),
            for (final line in const [
              '찍은 기저귀 사진은 분석 서버로 보내집니다.',
              '서버는 변의 상태 설명을 받기 위해 외부 인공지능 서비스(Anthropic의 Claude)에 사진을 전달합니다.',
              '이 앱은 사진과 결과를 휴대폰에 저장하지 않습니다. 공유 버튼을 누를 때만 다른 앱으로 보냅니다.',
              '이 앱의 설명은 의학적 진단이 아닙니다.',
            ])
              Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: Text('• $line', style: const TextStyle(fontSize: 20, height: 1.5)),
              ),
            const SizedBox(height: 16),
            SizedBox(
              height: 80,
              child: FilledButton(
                onPressed: _accept,
                child: const Text('동의하고 시작하기', style: TextStyle(fontSize: 24)),
              ),
            ),
            const SizedBox(height: 12),
            SizedBox(
              height: 64,
              child: OutlinedButton(
                onPressed: _repeat,
                child: const Text('다시 듣기', style: TextStyle(fontSize: 22)),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
