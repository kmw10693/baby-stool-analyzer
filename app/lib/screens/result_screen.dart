import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/haptics.dart';
import '../core/speech.dart';
import '../models/analysis.dart';

/// Speaks the analysis result and offers the longer version on demand.
///
/// The spoken text comes from the backend verbatim. The app deliberately does
/// not rewrite, shorten or soften it: the wording is where the safety rules
/// decided how worried the parent should be, and a friendlier paraphrase here
/// would quietly undo that.
class ResultScreen extends StatefulWidget {
  const ResultScreen({
    super.key,
    required this.result,
    required this.speech,
    required this.haptics,
    this.photo,
  });

  final AnalysisResult result;

  /// The analysed photo, kept only in memory so it can be shared when the
  /// result calls for a doctor. Never written to the gallery.
  final Uint8List? photo;
  final SpeechService speech;
  final Haptics haptics;

  @override
  State<ResultScreen> createState() => _ResultScreenState();
}

class _ResultScreenState extends State<ResultScreen> {
  bool _showDetail = false;

  final DateTime _receivedAt = DateTime.now();

  @override
  void initState() {
    super.initState();
    // After the first frame, so View.of(context) is available for announcing.
    WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(_announce()));
  }

  Future<void> _announce() async {
    // The rhythm lands before the sentence does, so the verdict is felt first.
    // An unreadable photo must not get the single "info" pulse, which the
    // parent learns as "fine": use its own pattern instead.
    if (widget.result.inconclusive) {
      await widget.haptics.inconclusive();
    } else {
      await widget.haptics.severity(widget.result.severity);
    }
    // The backend's summary already opens with the verdict and the action.
    await _say(widget.result.spokenSummary);
  }

  /// One voice at a time. With TalkBack/VoiceOver on, the result goes through
  /// the screen reader (the parent's own voice and speed); the app's TTS on
  /// top of it would talk over it. Otherwise the app speaks.
  Future<void> _say(String text) async {
    if (!mounted) return;
    if (widget.speech.screenReaderActive) {
      await widget.speech.stop();
      if (!mounted) return;
      await SemanticsService.sendAnnouncement(
        View.of(context),
        text,
        TextDirection.ltr,
        assertiveness: Assertiveness.assertive,
      );
      return;
    }
    await widget.speech.speak(text, priority: SpeechPriority.important);
  }

  Future<void> _speakDetail() async {
    setState(() => _showDetail = true);
    await widget.haptics.tap();
    await _say(widget.result.detailedSummary);
  }

  Future<void> _repeat() async {
    await widget.haptics.tap();
    await _say(widget.result.spokenSummary);
  }

  Future<void> _call119() async {
    await widget.haptics.tap();
    await widget.speech.stop();
    // Opens the dialer with 119 filled in; the call itself is one more tap,
    // so a stray touch cannot place an emergency call.
    final ok = await launchUrl(Uri(scheme: 'tel', path: '119'));
    if (!ok) await _say('전화 앱을 열 수 없습니다. 직접 119에 전화해 주세요.');
  }

  Future<void> _share() async {
    await widget.haptics.tap();
    await widget.speech.stop();
    final r = widget.result;
    final t = _receivedAt;
    String two(int v) => v.toString().padLeft(2, '0');
    final when =
        '${t.year}년 ${t.month}월 ${t.day}일 ${two(t.hour)}시 ${two(t.minute)}분';
    final text = '[아기 변 상태 기록] $when\n'
        '판정: ${r.verdictLabelKo}\n\n'
        '${r.detailedSummary}';
    final photo = widget.photo;
    await SharePlus.instance.share(ShareParams(
      text: text,
      subject: '아기 변 상태 기록 $when',
      files: photo == null
          ? null
          : [
              XFile.fromData(photo,
                  mimeType: 'image/jpeg',
                  name: 'stool_${t.year}${two(t.month)}${two(t.day)}_${two(t.hour)}${two(t.minute)}.jpg'),
            ],
    ));
  }

  Color _accent(ThemeData theme) => widget.result.inconclusive
      // Neutral slate: neither the reassuring green nor an alarm colour.
      ? const Color(0xFF37474F)
      : switch (widget.result.severity) {
        Severity.info => const Color(0xFF1B5E20),
        Severity.monitor => const Color(0xFF6D4C00),
        Severity.callDoctor => const Color(0xFF8C2F00),
          Severity.urgent => const Color(0xFF8E0000),
        };

  @override
  void dispose() {
    unawaited(widget.speech.stop());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final r = widget.result;
    final accent = _accent(theme);

    // With very large text the summary alone fills the screen and pushes
    // every button out of reach; then the card keeps only the verdict and
    // the summary moves below the buttons.
    final largeText = MediaQuery.textScalerOf(context).scale(10) > 15;
    final summaryStyle = const TextStyle(color: Colors.white, fontSize: 22, height: 1.5);

    return Scaffold(
      appBar: AppBar(
        // No back arrow: it would take TalkBack's first focus, ahead of the
        // result. "다시 촬영하기" and the system back gesture both leave.
        automaticallyImplyLeading: false,
        title: const Text('분석 결과'),
        backgroundColor: accent,
        foregroundColor: Colors.white,
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Semantics(
              // Not a live region: the result is announced once, explicitly,
              // in _say. A live region made TalkBack read it a second time on
              // top of the app's own speech.
              label: '분석 결과. ${r.verdictLabelKo}. ${r.spokenSummary}',
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: accent,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ExcludeSemantics(
                      child: Text(
                        r.verdictLabelKo,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 30,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    if (!largeText) ...[
                      const SizedBox(height: 12),
                      ExcludeSemantics(
                        child: Text(r.spokenSummary, style: summaryStyle),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 20),
            if (r.severity == Severity.urgent) ...[
              _BigButton(
                label: '119에 전화하기',
                icon: Icons.call,
                onPressed: _call119,
                emphasis: true,
              ),
              const SizedBox(height: 12),
            ],
            if (r.severity.rank >= Severity.callDoctor.rank) ...[
              _BigButton(
                label: widget.photo == null ? '결과 공유하기' : '사진과 결과 공유하기',
                icon: Icons.share,
                onPressed: _share,
                emphasis: r.severity != Severity.urgent,
              ),
              const SizedBox(height: 12),
            ],
            _BigButton(
              label: '다시 듣기',
              icon: Icons.replay,
              onPressed: _repeat,
            ),
            const SizedBox(height: 12),
            _BigButton(
              label: '자세히 듣기',
              icon: Icons.notes,
              onPressed: _speakDetail,
            ),
            const SizedBox(height: 12),
            _BigButton(
              label: '다시 촬영하기',
              icon: Icons.camera_alt,
              onPressed: () async {
                await widget.haptics.tap();
                await widget.speech.stop();
                if (context.mounted) Navigator.of(context).pop();
              },
            ),
            if (largeText) ...[
              const SizedBox(height: 28),
              Text('요약',
                  style: theme.textTheme.titleLarge
                      ?.copyWith(fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              // Already part of the card's label above, so not read twice.
              ExcludeSemantics(
                child: Text(r.spokenSummary,
                    style: const TextStyle(fontSize: 20, height: 1.5)),
              ),
            ],
            if (r.nextSteps.isNotEmpty) ...[
              const SizedBox(height: 28),
              Text('다음 단계',
                  style: theme.textTheme.titleLarge
                      ?.copyWith(fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              for (final step in r.nextSteps)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Text('• $step',
                      style: const TextStyle(fontSize: 19, height: 1.5)),
                ),
            ],
            if (_showDetail) ...[
              const SizedBox(height: 28),
              Text('자세한 설명',
                  style: theme.textTheme.titleLarge
                      ?.copyWith(fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              // One Text per line, so a screen reader can step through it
              // line by line instead of reading one long block.
              for (final line in r.detailedSummary.split('\n'))
                if (line.trim().isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Text(line,
                        style: const TextStyle(fontSize: 18, height: 1.6)),
                  ),
            ],
            const SizedBox(height: 28),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: theme.colorScheme.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(r.disclaimer,
                  style: const TextStyle(fontSize: 16, height: 1.5)),
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }
}

/// A control big enough to hit without looking.
class _BigButton extends StatelessWidget {
  const _BigButton({
    required this.label,
    required this.icon,
    required this.onPressed,
    this.emphasis = false,
  });

  final String label;
  final IconData icon;
  final VoidCallback onPressed;

  /// Solid, high-contrast style for the action the result asks for.
  final bool emphasis;

  @override
  Widget build(BuildContext context) {
    // The button's own semantics (label from its Text, tap action) are used
    // as-is. Wrapping it in another Semantics(button) made TalkBack stop on
    // every button twice.
    final text = Text(label, style: const TextStyle(fontSize: 22));
    final glyph = Icon(icon, size: 28);
    return SizedBox(
      height: 72,
      child: emphasis
          ? FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF8E0000),
                foregroundColor: Colors.white,
              ),
              onPressed: onPressed,
              icon: glyph,
              label: text,
            )
          : FilledButton.tonalIcon(onPressed: onPressed, icon: glyph, label: text),
    );
  }
}
