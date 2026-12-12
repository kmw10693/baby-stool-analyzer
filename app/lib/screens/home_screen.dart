import 'dart:async';

import 'package:flutter/material.dart';

import '../core/haptics.dart';
import '../core/settings.dart';
import '../core/speech.dart';
import '../data/api_client.dart';
import 'capture_screen.dart';
import 'settings_screen.dart';

/// Landing screen. The top two thirds are one large "start" target so the
/// common action can be hit without hunting for a control.
class HomeScreen extends StatefulWidget {
  const HomeScreen({
    super.key,
    required this.settings,
    required this.speech,
    required this.haptics,
    required this.api,
  });

  final Settings settings;
  final SpeechService speech;
  final Haptics haptics;
  final ApiClient api;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  bool _greeted = false;

  static const _hint = '화면 위쪽을 두 번 누르면 촬영을 시작합니다.';

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_greeted) {
      _greeted = true;
      // Normal priority: with a screen reader on, it announces the screen
      // itself and this stays quiet.
      unawaited(widget.speech.speak('기저귀 사진을 찍으면 변의 상태를 설명해 드립니다. $_hint'));
    }
  }

  /// Coming back from another screen used to be silent; say where we are.
  void _announceReturn() {
    if (!mounted) return;
    unawaited(widget.speech.speak('처음 화면입니다. $_hint'));
  }

  Future<void> _startCapture() async {
    await widget.haptics.tap();
    await widget.speech.stop();
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => CaptureScreen(
          settings: widget.settings,
          speech: widget.speech,
          haptics: widget.haptics,
          api: widget.api,
        ),
      ),
    );
    _announceReturn();
  }

  Future<void> _openSettings() async {
    await widget.haptics.tap();
    await widget.speech.stop();
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => SettingsScreen(
          settings: widget.settings,
          speech: widget.speech,
          haptics: widget.haptics,
        ),
      ),
    );
    if (mounted) setState(() {});
    _announceReturn();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final ageDays = widget.settings.babyAgeDays;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              flex: 3,
              child: Semantics(
                button: true,
                label: '촬영 시작',
                hint: '기저귀 사진을 찍어 변의 상태를 확인합니다',
                // Screen readers trigger this on their own double-tap.
                onTap: _startCapture,
                child: GestureDetector(
                  // A double tap, as spoken: picking the phone up must not
                  // open the camera.
                  onDoubleTap: _startCapture,
                  behavior: HitTestBehavior.opaque,
                  child: Container(
                    width: double.infinity,
                    margin: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: theme.colorScheme.primary,
                      borderRadius: BorderRadius.circular(24),
                    ),
                    child: const ExcludeSemantics(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.camera_alt, size: 88, color: Colors.white),
                          SizedBox(height: 20),
                          Text(
                            '촬영 시작',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 36,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Expanded(
              flex: 1,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Semantics(
                      button: true,
                      label: '설정',
                      hint: ageDays == null
                          ? '아기 생년월일이 설정되지 않았습니다'
                          : '생후 $ageDays일로 설정되어 있습니다',
                      onTap: _openSettings,
                      // One focus stop: the inner button's own node made
                      // TalkBack stop here twice.
                      excludeSemantics: true,
                      child: SizedBox(
                        height: 72,
                        child: FilledButton.tonalIcon(
                          onPressed: _openSettings,
                          icon: const Icon(Icons.settings, size: 28),
                          label: const Text('설정', style: TextStyle(fontSize: 22)),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      ageDays == null
                          ? '아기 생년월일을 설정하면 더 정확해집니다'
                          : '생후 $ageDays일',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 16,
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
