import 'dart:async';
import 'dart:math' as math;

import 'package:sensors_plus/sensors_plus.dart';

/// What the parent should do right now to get a usable photo.
enum FramingState {
  /// Phone is level enough and steady enough.
  ready,

  /// Phone is tipped away from level; the camera is not looking straight down.
  tilted,

  /// The phone is moving too much for a sharp frame.
  shaking,
}

class FramingReading {
  const FramingReading({
    required this.state,
    required this.tiltDegrees,
    required this.motion,
  });

  final FramingState state;

  /// Angle between the camera axis and straight down, in degrees.
  final double tiltDegrees;

  /// Recent movement magnitude in m/s^2, gravity removed.
  final double motion;

  /// A short line to speak. Empty when nothing needs saying.
  String get spokenKo => switch (state) {
        FramingState.ready => '좋습니다. 그대로 촬영하세요.',
        FramingState.shaking => '조금만 멈춰 주세요.',
        FramingState.tilted => tiltDegrees > 45
            ? '휴대폰을 기저귀 위에서 바닥과 나란히 들어 주세요.'
            : '조금만 더 수평으로 맞춰 주세요.',
      };
}

/// Turns accelerometer data into spoken framing guidance.
///
/// The parent cannot see the viewfinder, so the only framing feedback
/// available is how the phone is being held: whether the camera is pointing
/// straight down at the nappy, and whether it is steady enough for a sharp
/// frame. Readings are smoothed and rate-limited so the guidance does not
/// chatter on every sensor tick.
class FramingGuide {
  FramingGuide({
    this.levelToleranceDegrees = 20,
    this.motionThreshold = 1.4,
    this.minHoldSteady = const Duration(milliseconds: 600),
  });

  /// How far from straight down still counts as level.
  final double levelToleranceDegrees;

  /// Movement above this (m/s^2, gravity removed) counts as shaking.
  final double motionThreshold;

  /// How long a state must persist before it is reported, to stop the
  /// guidance flipping back and forth on the boundary.
  final Duration minHoldSteady;

  StreamSubscription<AccelerometerEvent>? _accel;
  StreamSubscription<UserAccelerometerEvent>? _user;
  final _out = StreamController<FramingReading>.broadcast();

  double _tilt = 0;
  double _motion = 0;
  FramingState _reported = FramingState.tilted;
  FramingState _candidate = FramingState.tilted;
  DateTime _candidateSince = DateTime.now();

  bool _hasData = false;

  Stream<FramingReading> get readings => _out.stream;
  FramingState get state => _reported;

  /// The state as last reported, for re-speaking it on demand. Null until the
  /// sensor has produced data, so nothing is said from a made-up reading.
  FramingReading? get current => _hasData
      ? FramingReading(state: _reported, tiltDegrees: _tilt, motion: _motion)
      : null;

  void start() {
    _accel ??= accelerometerEventStream().listen((e) {
      // Angle between the device's z axis (the camera axis) and gravity.
      final g = math.sqrt(e.x * e.x + e.y * e.y + e.z * e.z);
      if (g < 1e-3) return;
      final cos = (e.z.abs() / g).clamp(-1.0, 1.0);
      final degrees = math.acos(cos) * 180 / math.pi;
      // Low-pass filter: sensor noise alone should not move the guidance.
      _tilt = _tilt == 0 ? degrees : _tilt * 0.8 + degrees * 0.2;
      _hasData = true;
      _evaluate();
    });

    _user ??= userAccelerometerEventStream().listen((e) {
      final m = math.sqrt(e.x * e.x + e.y * e.y + e.z * e.z);
      _motion = _motion * 0.7 + m * 0.3;
      _evaluate();
    });
  }

  void _evaluate() {
    final next = switch (true) {
      _ when _motion > motionThreshold => FramingState.shaking,
      _ when _tilt > levelToleranceDegrees => FramingState.tilted,
      _ => FramingState.ready,
    };

    final now = DateTime.now();
    if (next != _candidate) {
      _candidate = next;
      _candidateSince = now;
      return;
    }
    if (next == _reported) return;
    if (now.difference(_candidateSince) < minHoldSteady) return;

    _reported = next;
    _out.add(FramingReading(state: next, tiltDegrees: _tilt, motion: _motion));
  }

  Future<void> dispose() async {
    await _accel?.cancel();
    await _user?.cancel();
    _accel = null;
    _user = null;
    await _out.close();
  }
}
