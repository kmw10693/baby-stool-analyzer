import 'dart:io' show Platform;

import 'package:flutter/services.dart';
import 'package:vibration/vibration.dart';

import '../models/analysis.dart';

/// Haptic feedback that degrades honestly across platforms.
///
/// Android exposes arbitrary vibration patterns, so a severity can be encoded
/// as a rhythm the parent learns. iOS does not: Core Haptics offers a fixed
/// set of feedback styles and ignores arbitrary `pattern`/`duration`
/// arguments, so the `vibration` package's pattern API collapses to a single
/// tap there. On iOS we therefore build a rhythm out of repeated system
/// impacts with real delays between them, which is the closest faithful
/// equivalent, and never pretend a pattern was played when it was not.
class Haptics {
  Haptics._(this._hasCustomPatterns);

  final bool _hasCustomPatterns;

  bool enabled = true;

  static Future<Haptics> create() async {
    // iOS reports a vibrator, but not one that honours custom patterns.
    final hasCustom = (await Vibration.hasVibrator()) && !Platform.isIOS;
    return Haptics._(hasCustom);
  }

  /// True when severity can be conveyed as a distinct rhythm rather than as
  /// repeated identical taps. Surfaced so the UI can explain the difference.
  bool get supportsPatterns => _hasCustomPatterns;

  /// A short confirmation that a control was activated.
  Future<void> tap() async {
    if (!enabled) return;
    await HapticFeedback.selectionClick();
  }

  /// The shutter actually fired.
  Future<void> captured() async {
    if (!enabled) return;
    await HapticFeedback.mediumImpact();
  }

  /// Framing is good enough to shoot — a light, distinct nudge.
  Future<void> framingGood() async {
    if (!enabled) return;
    await HapticFeedback.lightImpact();
  }

  /// Severity rhythms. One pulse for info up to four urgent pulses, so the
  /// parent can feel the verdict before the sentence finishes.
  Future<void> severity(Severity severity) async {
    if (!enabled) return;
    final pulses = severity.rank + 1;

    if (_hasCustomPatterns) {
      final gap = severity == Severity.urgent ? 120 : 220;
      final strong = severity.rank >= Severity.callDoctor.rank;
      await Vibration.vibrate(
        pattern: [
          for (var i = 0; i < pulses; i++) ...[gap, strong ? 320 : 160],
        ],
        intensities: [
          for (var i = 0; i < pulses; i++) ...[0, strong ? 255 : 128],
        ],
      );
      return;
    }

    for (var i = 0; i < pulses; i++) {
      if (severity.rank >= Severity.callDoctor.rank) {
        await HapticFeedback.heavyImpact();
      } else {
        await HapticFeedback.mediumImpact();
      }
      if (i < pulses - 1) {
        await Future<void>.delayed(
          Duration(milliseconds: severity == Severity.urgent ? 160 : 260),
        );
      }
    }
  }

  /// The photo could not be judged: three quick, light taps. Distinct from
  /// both the severity rhythms (one pulse would mean "fine") and the heavy
  /// double buzz of a network error, which calls for a different action.
  Future<void> inconclusive() async {
    if (!enabled) return;
    if (_hasCustomPatterns) {
      await Vibration.vibrate(
        pattern: [0, 50, 90, 50, 90, 50],
        intensities: [0, 90, 0, 90, 0, 90],
      );
      return;
    }
    for (var i = 0; i < 3; i++) {
      await HapticFeedback.lightImpact();
      if (i < 2) await Future<void>.delayed(const Duration(milliseconds: 110));
    }
  }

  /// Something went wrong — a double buzz distinct from any severity rhythm.
  Future<void> error() async {
    if (!enabled) return;
    await HapticFeedback.heavyImpact();
    await Future<void>.delayed(const Duration(milliseconds: 90));
    await HapticFeedback.heavyImpact();
  }
}
