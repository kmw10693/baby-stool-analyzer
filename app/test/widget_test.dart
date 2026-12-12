import 'package:baby_stool_analyzer/core/settings.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('feeding round-trips through the backend wire value', () async {
    final s = await Settings.load();
    expect(s.feeding, isNull);
    await s.setFeeding(Feeding.breastMilk);
    expect(s.feeding, Feeding.breastMilk);
    expect(s.feeding!.wire, 'breast_milk');
  });

  test('baby age is derived from the stored birth date', () async {
    final s = await Settings.load();
    expect(s.babyAgeDays, isNull, reason: 'absent birth date must stay absent');
    await s.setBirthDate(DateTime.now().subtract(const Duration(days: 2, hours: 1)));
    expect(s.babyAgeDays, 2);
  });

  test('speech rate is a multiple of normal; legacy engine value migrates', () async {
    SharedPreferences.setMockInitialValues({'speechRate': 0.5});
    final legacy = await Settings.load();
    expect(legacy.speechRate, 1.0); // old 0.5 meant "normal"

    SharedPreferences.setMockInitialValues({});
    final fresh = await Settings.load();
    expect(fresh.speechRate, 1.0);
    await fresh.setSpeechRate(9);
    expect(fresh.speechRate, Settings.maxSpeechRate);
  });

  test('auto capture and consent default to off', () async {
    SharedPreferences.setMockInitialValues({});
    final s = await Settings.load();
    expect(s.autoCapture, isFalse);
    expect(s.privacyConsent, isFalse);
  });

  test('dates are read out in Korean long form', () {
    expect(formatDateKo(DateTime(2026, 10, 20)), '2026년 10월 20일');
  });
}

