import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'core/haptics.dart';
import 'core/navigation.dart';
import 'core/settings.dart';
import 'core/speech.dart';
import 'data/api_client.dart';
import 'screens/consent_screen.dart';
import 'screens/home_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  final settings = await Settings.load();
  final speech = await SpeechService.create();
  await speech.setRate(settings.speechRate);
  final haptics = await Haptics.create();
  haptics.enabled = settings.hapticsEnabled;

  runApp(BabyStoolApp(
    settings: settings,
    speech: speech,
    haptics: haptics,
    api: ApiClient(settings),
  ));
}

class BabyStoolApp extends StatelessWidget {
  const BabyStoolApp({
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
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: rootNavigatorKey,
      // Korean-only app: built-in widgets (date picker, back button labels,
      // OK/Cancel) must speak Korean too, whatever the phone's language.
      locale: const Locale('ko', 'KR'),
      supportedLocales: const [Locale('ko', 'KR')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      title: '아기 변 상태 확인',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF00497A),
          // High contrast throughout: many users have low vision rather than
          // no vision, and read the screen as well as hearing it.
          contrastLevel: 1.0,
        ),
      ),
      builder: (context, child) {
        // Never shrink text below the user's chosen size; allow it to grow.
        final mq = MediaQuery.of(context);
        // Tracked app-wide (not only on the home screen) so every screen
        // knows whether TalkBack/VoiceOver is speaking.
        speech.screenReaderActive = mq.accessibleNavigation;
        return MediaQuery(
          data: mq.copyWith(
            textScaler: mq.textScaler.clamp(minScaleFactor: 1.0),
          ),
          child: child ?? const SizedBox.shrink(),
        );
      },
      home: settings.privacyConsent
          ? _home()
          : ConsentScreen(
              settings: settings,
              speech: speech,
              haptics: haptics,
              onAccepted: () => rootNavigatorKey.currentState?.pushReplacement(
                MaterialPageRoute<void>(builder: (_) => _home()),
              ),
            ),
    );
  }

  Widget _home() => HomeScreen(
        settings: settings,
        speech: speech,
        haptics: haptics,
        api: api,
      );
}
