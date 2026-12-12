import 'package:baby_stool_analyzer/capture/light_meter.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final t0 = DateTime(2026, 1, 1);
  DateTime at(int ms) => t0.add(Duration(milliseconds: ms));

  test('goes dark only after the scene stays dark for the hold time', () {
    final m = LightMeter();
    expect(m.add(20, at(0)), isFalse);
    expect(m.add(20, at(500)), isFalse);
    expect(m.isDark, isFalse);
    expect(m.add(20, at(1300)), isTrue);
    expect(m.isDark, isTrue);
  });

  test('a single dark frame does not flip it', () {
    final m = LightMeter();
    m.add(150, at(0));
    m.add(10, at(400));
    m.add(150, at(800));
    m.add(150, at(2400));
    expect(m.isDark, isFalse);
  });

  test('hysteresis: needs to get clearly brighter to count as light again', () {
    final m = LightMeter();
    for (var ms = 0; ms <= 2000; ms += 400) {
      m.add(20, at(ms));
    }
    expect(m.isDark, isTrue);
    // Hovering just above the dark threshold is still dark.
    for (var ms = 2400; ms <= 6000; ms += 400) {
      m.add(52, at(ms));
    }
    expect(m.isDark, isTrue);
    for (var ms = 6400; ms <= 10000; ms += 400) {
      m.add(120, at(ms));
    }
    expect(m.isDark, isFalse);
  });
}
