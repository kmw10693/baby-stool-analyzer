import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Feeding values accepted by the backend (backend/src/domain/types.ts).
enum Feeding { breastMilk, formula, mixed, solids }

extension FeedingX on Feeding {
  String get wire => switch (this) {
        Feeding.breastMilk => 'breast_milk',
        Feeding.formula => 'formula',
        Feeding.mixed => 'mixed',
        Feeding.solids => 'solids',
      };

  String get labelKo => switch (this) {
        Feeding.breastMilk => '모유',
        Feeding.formula => '분유',
        Feeding.mixed => '혼합',
        Feeding.solids => '이유식 시작',
      };

  static Feeding? parse(String? wire) => switch (wire) {
        'breast_milk' => Feeding.breastMilk,
        'formula' => Feeding.formula,
        'mixed' => Feeding.mixed,
        'solids' => Feeding.solids,
        _ => null,
      };
}

/// Korean long date, e.g. "2026년 10월 20일", for speaking and display.
String formatDateKo(DateTime d) => '${d.year}년 ${d.month}월 ${d.day}일';

/// User settings, persisted locally. No photo and no result is ever stored —
/// only these preferences.
class Settings extends ChangeNotifier {
  Settings._(this._prefs);

  final SharedPreferences _prefs;

  static const _kBaseUrl = 'baseUrl';
  static const _kBirthMs = 'birthDateMs';
  static const _kFeeding = 'feeding';
  static const _kSpeechRate = 'speechRate';
  static const _kHaptics = 'haptics';
  static const _kSpeechRateX = 'speechRateX';
  static const _kAutoCapture = 'autoCapture';
  static const _kConsent = 'privacyConsentV1';

  /// Speech speed as a multiple of the engine's normal speed.
  static const minSpeechRate = 0.5;
  static const maxSpeechRate = 2.5;

  static const defaultBaseUrl = 'http://10.0.2.2:8080';

  static Future<Settings> load() async =>
      Settings._(await SharedPreferences.getInstance());

  String get baseUrl => _prefs.getString(_kBaseUrl) ?? defaultBaseUrl;
  Future<void> setBaseUrl(String value) async {
    await _prefs.setString(_kBaseUrl, value.trim());
    notifyListeners();
  }

  DateTime? get birthDate {
    final ms = _prefs.getInt(_kBirthMs);
    return ms == null ? null : DateTime.fromMillisecondsSinceEpoch(ms);
  }

  Future<void> setBirthDate(DateTime? value) async {
    if (value == null) {
      await _prefs.remove(_kBirthMs);
    } else {
      await _prefs.setInt(_kBirthMs, value.millisecondsSinceEpoch);
    }
    notifyListeners();
  }

  /// Age in days, derived at send time so it is never stale.
  ///
  /// The backend uses this to tell newborn meconium (black and tar-like, and
  /// normal in the first days) from melena, so an absent birth date makes the
  /// analysis more cautious rather than less.
  int? get babyAgeDays {
    final birth = birthDate;
    if (birth == null) return null;
    final days = DateTime.now().difference(birth).inDays;
    return days < 0 ? null : days;
  }

  Feeding? get feeding => FeedingX.parse(_prefs.getString(_kFeeding));
  Future<void> setFeeding(Feeding? value) async {
    if (value == null) {
      await _prefs.remove(_kFeeding);
    } else {
      await _prefs.setString(_kFeeding, value.wire);
    }
    notifyListeners();
  }

  /// Speech speed as a multiple of normal (1.0), the same meaning on every
  /// platform. SpeechService maps it to each engine's own scale.
  ///
  /// Older installs stored the raw iOS-style engine value under
  /// [_kSpeechRate], where 0.5 meant normal; that is read once as a multiple.
  double get speechRate {
    final x = _prefs.getDouble(_kSpeechRateX);
    if (x != null) return x.clamp(minSpeechRate, maxSpeechRate);
    final legacy = _prefs.getDouble(_kSpeechRate);
    if (legacy != null) return (legacy / 0.5).clamp(minSpeechRate, maxSpeechRate);
    return 1.0;
  }

  Future<void> setSpeechRate(double value) async {
    await _prefs.setDouble(
        _kSpeechRateX, value.clamp(minSpeechRate, maxSpeechRate));
    notifyListeners();
  }

  /// Shoot automatically once the phone has been level, steady and lit for a
  /// moment. Off by default: an unexpected shutter is worse than a missed one.
  bool get autoCapture => _prefs.getBool(_kAutoCapture) ?? false;
  Future<void> setAutoCapture(bool value) async {
    await _prefs.setBool(_kAutoCapture, value);
    notifyListeners();
  }

  /// The parent has heard and accepted where the photo goes.
  bool get privacyConsent => _prefs.getBool(_kConsent) ?? false;
  Future<void> setPrivacyConsent(bool value) async {
    await _prefs.setBool(_kConsent, value);
    notifyListeners();
  }

  bool get hapticsEnabled => _prefs.getBool(_kHaptics) ?? true;
  Future<void> setHapticsEnabled(bool value) async {
    await _prefs.setBool(_kHaptics, value);
    notifyListeners();
  }
}
