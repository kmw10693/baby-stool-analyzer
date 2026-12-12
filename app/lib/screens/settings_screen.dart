import 'dart:async';

import 'package:flutter/material.dart';

import '../core/haptics.dart';
import '../core/settings.dart';
import '../core/speech.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({
    super.key,
    required this.settings,
    required this.speech,
    required this.haptics,
  });

  final Settings settings;
  final SpeechService speech;
  final Haptics haptics;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  late final TextEditingController _url =
      TextEditingController(text: widget.settings.baseUrl);

  @override
  void dispose() {
    _url.dispose();
    super.dispose();
  }

  /// Important lines are spoken even with a screen reader on: a saved value
  /// the parent cannot see must be read back so a slip is caught.
  Future<void> _confirm(String line) =>
      widget.speech.speak(line, priority: SpeechPriority.important);

  Future<void> _pickBirthDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      // Typing digits is far easier without sight than paging a calendar
      // month by month. Empty when unset, so "OK" cannot silently save today.
      initialEntryMode: DatePickerEntryMode.input,
      initialDate: widget.settings.birthDate,
      firstDate: now.subtract(const Duration(days: 2000)),
      lastDate: now,
      helpText: '아기 생년월일',
      fieldLabelText: '생년월일 (예: 2026. 10. 20.)',
      errorFormatText: '날짜 형식이 맞지 않습니다',
      errorInvalidText: '선택할 수 없는 날짜입니다',
    );
    if (picked == null) return;
    await widget.settings.setBirthDate(picked);
    if (!mounted) return;
    setState(() {});
    await _confirm(
      '생년월일을 ${formatDateKo(picked)}로 저장했습니다. 오늘 기준 생후 '
      '${widget.settings.babyAgeDays}일입니다. 맞지 않으면 다시 선택해 주세요.',
    );
  }

  Future<void> _clearBirthDate() async {
    await widget.haptics.tap();
    await widget.settings.setBirthDate(null);
    if (!mounted) return;
    setState(() {});
    await _confirm('생년월일을 지웠습니다.');
  }

  /// Unsaved address edits are kept rather than silently thrown away.
  Future<void> _saveUrlIfChanged({bool announce = true}) async {
    final s = widget.settings;
    if (_url.text.trim() == s.baseUrl) return;
    await s.setBaseUrl(_url.text);
    if (announce) await _confirm('서버 주소를 저장했습니다.');
  }

  String _rateLabel(double x) =>
      x == 1.0 ? '보통 속도' : '보통의 ${x.toStringAsFixed(1)}배';

  @override
  Widget build(BuildContext context) {
    final s = widget.settings;
    final birth = s.birthDate;
    final ageDays = s.babyAgeDays;
    final insecure = Uri.tryParse(_url.text.trim())?.scheme == 'http';

    return PopScope(
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) unawaited(_saveUrlIfChanged());
      },
      child: Scaffold(
        appBar: AppBar(title: const Text('설정')),
        body: SafeArea(
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              const Text(
                '아기 정보는 분석의 정확도를 높이는 데 쓰입니다. '
                '생후 며칠인지 알면, 신생아의 검은 태변을 위험한 흑색변과 구분할 수 있습니다.',
                style: TextStyle(fontSize: 17, height: 1.5),
              ),
              const SizedBox(height: 24),
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('아기 생년월일', style: TextStyle(fontSize: 20)),
                subtitle: Text(
                  birth == null
                      ? '설정되지 않음 — 분석이 더 보수적으로 판단합니다'
                      // The date itself, not only the age, so a mistyped
                      // date can be noticed.
                      : '${formatDateKo(birth)} · 생후 $ageDays일',
                  style: const TextStyle(fontSize: 17),
                ),
                trailing: const Icon(Icons.edit_calendar, size: 28),
                onTap: _pickBirthDate,
              ),
              if (birth != null)
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: _clearBirthDate,
                    icon: const Icon(Icons.delete_outline),
                    label: const Text('생년월일 지우기', style: TextStyle(fontSize: 18)),
                  ),
                ),
              const Divider(height: 32),
              const Text('수유 방법', style: TextStyle(fontSize: 20)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: [
                  for (final f in Feeding.values)
                    ChoiceChip(
                      // No check mark: it widened the selected chip and
                      // reflowed the row, moving the other choices.
                      showCheckmark: false,
                      label: SizedBox(
                        width: 112,
                        child: Text(f.labelKo,
                            textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: 18)),
                      ),
                      selected: s.feeding == f,
                      onSelected: (sel) async {
                        await widget.haptics.tap();
                        await s.setFeeding(sel ? f : null);
                        if (!mounted) return;
                        setState(() {});
                        await _confirm(
                            sel ? '${f.labelKo}로 설정했습니다.' : '수유 방법 설정을 해제했습니다.');
                      },
                    ),
                ],
              ),
              const Divider(height: 32),
              const Text('말하기 속도', style: TextStyle(fontSize: 20)),
              Semantics(
                label: '말하기 속도',
                value: _rateLabel(s.speechRate),
                child: Slider(
                  value: s.speechRate,
                  min: Settings.minSpeechRate,
                  max: Settings.maxSpeechRate,
                  divisions: 20,
                  label: _rateLabel(s.speechRate),
                  semanticFormatterCallback: _rateLabel,
                  onChanged: (v) async {
                    final rounded = (v * 10).round() / 10;
                    await s.setSpeechRate(rounded);
                    await widget.speech.setRate(rounded);
                    if (mounted) setState(() {});
                  },
                  onChangeEnd: (v) => _confirm(
                      '${_rateLabel(s.speechRate)}로 읽어 드립니다.'),
                ),
              ),
              Text(_rateLabel(s.speechRate),
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 17)),
              const Divider(height: 32),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('진동 피드백', style: TextStyle(fontSize: 20)),
                subtitle: Text(
                  widget.haptics.supportsPatterns
                      ? '결과의 심각도를 진동 리듬으로 알려 드립니다'
                      : '이 기기에서는 진동 세기 조절이 제한되어, 짧은 진동을 여러 번 울립니다',
                  style: const TextStyle(fontSize: 16),
                ),
                value: s.hapticsEnabled,
                onChanged: (v) async {
                  await s.setHapticsEnabled(v);
                  widget.haptics.enabled = v;
                  if (!mounted) return;
                  setState(() {});
                  if (v) await widget.haptics.tap();
                  await _confirm(v ? '진동을 켰습니다.' : '진동을 껐습니다.');
                },
              ),
              const Divider(height: 32),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('자동 촬영', style: TextStyle(fontSize: 20)),
                subtitle: const Text(
                  '휴대폰이 수평으로 멈춰 있고 충분히 밝으면, 잠시 뒤 알아서 촬영합니다',
                  style: TextStyle(fontSize: 16),
                ),
                value: s.autoCapture,
                onChanged: (v) async {
                  await s.setAutoCapture(v);
                  if (!mounted) return;
                  setState(() {});
                  await widget.haptics.tap();
                  await _confirm(v
                      ? '자동 촬영을 켰습니다. 자세가 맞으면 촬영합니다라고 말한 뒤 찍습니다.'
                      : '자동 촬영을 껐습니다.');
                },
              ),
              const Divider(height: 32),
              // Not something a parent should need: tucked away so it is not
              // stumbled into while swiping through the settings.
              ExpansionTile(
                tilePadding: EdgeInsets.zero,
                title: const Text('개발자 설정', style: TextStyle(fontSize: 20)),
                children: [
                  TextField(
                    controller: _url,
                    keyboardType: TextInputType.url,
                    autocorrect: false,
                    style: const TextStyle(fontSize: 18),
                    decoration: const InputDecoration(
                      border: OutlineInputBorder(),
                      labelText: '서버 주소',
                      hintText: 'https://example.com',
                    ),
                    onChanged: (_) => setState(() {}),
                    onSubmitted: (_) => _saveUrlIfChanged(),
                  ),
                  if (insecure)
                    const Padding(
                      padding: EdgeInsets.only(top: 8),
                      child: Text(
                        '암호화되지 않은 http 주소입니다. 사진이 그대로 전송되므로 개발용으로만 쓰세요.',
                        style: TextStyle(fontSize: 16, color: Color(0xFF8C2F00)),
                      ),
                    ),
                  const SizedBox(height: 12),
                  SizedBox(
                    height: 60,
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () async {
                        await widget.haptics.tap();
                        await widget.settings.setBaseUrl(_url.text);
                        await _confirm('서버 주소를 저장했습니다.');
                      },
                      child: const Text('주소 저장', style: TextStyle(fontSize: 20)),
                    ),
                  ),
                  const SizedBox(height: 12),
                ],
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }
}
