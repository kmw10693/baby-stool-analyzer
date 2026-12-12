import 'dart:async';
import 'dart:io';

import 'package:flutter_tts/flutter_tts.dart';

/// How urgently a line needs to be heard. A higher priority interrupts a
/// lower one; same-or-lower priority waits its turn.
enum SpeechPriority {
  /// Continuous framing guidance. Cheap to drop — the next reading replaces it.
  guidance,

  /// Normal screen content and confirmations.
  normal,

  /// Results and errors. Always interrupts guidance chatter.
  important,
}

/// Single owner of the text-to-speech engine.
///
/// The app speaks for itself rather than relying on the platform screen
/// reader: a parent changing a nappy has both hands busy and cannot swipe
/// through VoiceOver's focus order. Screens still carry `Semantics`, so
/// VoiceOver works too; [SpeechService] is suppressed where the two would
/// talk over each other.
class SpeechService {
  SpeechService._(this._tts);

  final FlutterTts _tts;

  SpeechPriority? _speaking;
  Completer<void>? _done;

  /// Set by the widget tree from `MediaQuery.accessibleNavigation`.
  /// When a screen reader is driving, [SpeechPriority.normal] chrome is left
  /// to it; guidance and important lines are still spoken by the app.
  bool screenReaderActive = false;

  static Future<SpeechService> create() async {
    final tts = FlutterTts();
    await tts.setLanguage('ko-KR');
    await tts.setVolume(1);
    await tts.setPitch(1);
    // Let a long result finish rather than being cut off by the next screen.
    await tts.awaitSpeakCompletion(true);
    return SpeechService._(tts);
  }

  /// True while an utterance is playing.
  bool get isSpeaking => _speaking != null;

  /// [multiple] of normal speed (1.0 = normal). The engines disagree on
  /// scale: Android's normal is 1.0 and it accepts faster values; iOS's
  /// normal is 0.5 on a 0-1 scale, so about 2x is its ceiling.
  Future<void> setRate(double multiple) {
    final engineRate = Platform.isIOS
        ? (multiple * 0.5).clamp(0.05, 1.0)
        : multiple.clamp(0.1, 4.0);
    return _tts.setSpeechRate(engineRate.toDouble());
  }

  /// Speak [text]. Returns once the utterance finishes (or is superseded).
  Future<void> speak(
    String text, {
    SpeechPriority priority = SpeechPriority.normal,
  }) async {
    final line = text.trim();
    if (line.isEmpty) return;

    // Only routine chrome is left to the screen reader. Framing guidance is
    // live sensor feedback the screen reader has no way to produce, so a
    // TalkBack/VoiceOver user needs it just as much.
    if (screenReaderActive && priority == SpeechPriority.normal) return;

    final current = _speaking;
    if (current != null) {
      if (priority.index < current.index) return; // don't demote what's playing
      await stop();
    }

    _speaking = priority;
    final done = Completer<void>();
    _done = done;
    try {
      await _tts.speak(line);
    } finally {
      if (identical(_done, done)) {
        _speaking = null;
        _done = null;
      }
      if (!done.isCompleted) done.complete();
    }
  }

  /// Speak several lines back to back, stopping early if something interrupts.
  Future<void> speakAll(
    Iterable<String> lines, {
    SpeechPriority priority = SpeechPriority.normal,
  }) async {
    for (final line in lines) {
      if (line.trim().isEmpty) continue;
      await speak(line, priority: priority);
      if (_speaking == null && priority != SpeechPriority.important) return;
    }
  }

  Future<void> stop() async {
    _speaking = null;
    final done = _done;
    _done = null;
    await _tts.stop();
    if (done != null && !done.isCompleted) done.complete();
  }

  Future<void> dispose() => _tts.stop();
}
