import 'dart:convert';

import 'package:baby_stool_analyzer/models/analysis.dart';
import 'package:flutter_test/flutter_test.dart';

/// Pins the shape the app expects from `POST /v1/analyze`.
///
/// The payloads below are copied from real backend responses. If the backend
/// renames a field or an enum value, these tests fail here rather than the
/// app silently degrading to "no findings" in a parent's hands.
void main() {
  group('AnalysisResult.fromJson', () {
    test('parses a call_doctor result with a danger finding', () {
      final json = jsonDecode('''
      {
        "schemaVersion": "1.0",
        "assessment": {
          "stoolPresent": true,
          "imageQuality": "good",
          "imageQualityNotes": "",
          "color": "white_or_pale",
          "colorDescription": "회백색에 가까운 옅은 색입니다.",
          "consistency": "pasty",
          "consistencyDescription": "된 반죽 같은 질감입니다.",
          "findings": ["none"],
          "approxAmount": "moderate",
          "objectiveDescription": "기저귀 가운데에 옅은 색 변이 보입니다.",
          "modelConfidence": 0.65,
          "uncertaintyNotes": ""
        },
        "severity": "call_doctor",
        "needsRetake": false,
        "triggeredRules": [
          {
            "id": "pale_stool",
            "severity": "call_doctor",
            "message": "회백색·흰색 변은 담즙이 잘 나오지 않는다는 신호일 수 있습니다."
          }
        ],
        "spokenSummary": "흰색 또는 회백색 변입니다.",
        "detailedSummary": "판정: 소아과 연락 권장",
        "nextSteps": ["오늘 중으로 소아과에 전화해 지금 상태를 설명하세요."],
        "disclaimer": "이 서비스는 진단을 대신하지 않습니다.",
        "requestId": "req-1",
        "processingMs": 8886
      }
      ''') as Map<String, dynamic>;

      final r = AnalysisResult.fromJson(json);

      expect(r.severity, Severity.callDoctor);
      expect(r.severity.rank, greaterThan(Severity.monitor.rank));
      expect(r.needsRetake, isFalse);
      expect(r.assessment.color, 'white_or_pale');
      expect(r.triggeredRules.single.id, 'pale_stool');
      expect(r.spokenSummary, contains('회백색'));
      expect(r.nextSteps, hasLength(1));
      expect(r.processingMs, 8886);
    });

    test('parses an unreadable photo as needing a retake', () {
      final json = jsonDecode('''
      {
        "assessment": {
          "stoolPresent": false,
          "imageQuality": "poor",
          "color": "unknown",
          "consistency": "unknown",
          "findings": [],
          "approxAmount": "unknown",
          "modelConfidence": 0.1
        },
        "severity": "info",
        "needsRetake": true,
        "triggeredRules": [],
        "spokenSummary": "사진이 흐리거나 변이 잘 보이지 않습니다.",
        "detailedSummary": "판정: 판단 불가 — 이 사진으로는 확인할 수 없습니다",
        "nextSteps": ["더 밝은 곳에서 다시 촬영해 보세요."],
        "disclaimer": "이 서비스는 진단을 대신하지 않습니다."
      }
      ''') as Map<String, dynamic>;

      final r = AnalysisResult.fromJson(json);

      expect(r.needsRetake, isTrue);
      expect(r.assessment.modelConfidence, 0.1);
      // The backend must not have offered reassurance here, and the app must
      // not invent any: it speaks spokenSummary verbatim.
      expect(r.detailedSummary, contains('판단 불가'));
      expect(r.spokenSummary, isNot(contains('특별히 하실 일은 없습니다')));
      expect(r.nextSteps, hasLength(1));
    });

    test('survives missing optional fields without throwing', () {
      final r = AnalysisResult.fromJson(
        jsonDecode('{"severity":"urgent"}') as Map<String, dynamic>,
      );

      expect(r.severity, Severity.urgent);
      expect(r.assessment.stoolPresent, isFalse);
      expect(r.assessment.findings, isEmpty);
      expect(r.triggeredRules, isEmpty);
      expect(r.spokenSummary, isEmpty);
    });

    test('an unknown severity string degrades to info rather than crashing',
        () {
      final r = AnalysisResult.fromJson(
        jsonDecode('{"severity":"catastrophic"}') as Map<String, dynamic>,
      );
      expect(r.severity, Severity.info);
    });
  });

  group('Severity', () {
    test('ranks from least to most concerning, matching the backend order', () {
      expect(
        [
          Severity.info.rank,
          Severity.monitor.rank,
          Severity.callDoctor.rank,
          Severity.urgent.rank,
        ],
        [0, 1, 2, 3],
      );
    });

    test('every severity has a Korean label', () {
      for (final s in Severity.values) {
        expect(s.labelKo, isNotEmpty);
      }
    });
  });
  group('verdict headline', () {
    AnalysisResult result(String severity, {required bool needsRetake}) =>
        AnalysisResult.fromJson({
          'assessment': {'stoolPresent': false, 'imageQuality': 'poor'},
          'severity': severity,
          'needsRetake': needsRetake,
          'spokenSummary': '사진이 흐리거나 변이 잘 보이지 않습니다.',
        });

    test('unreadable photo never shows the reassuring label', () {
      final r = result('info', needsRetake: true);
      expect(r.inconclusive, isTrue);
      expect(r.verdictLabelKo, '판단 불가');
      expect(r.verdictLabelKo, isNot(Severity.info.labelKo));
    });

    test('readable normal photo keeps 특이 소견 없음', () {
      final r = result('info', needsRetake: false);
      expect(r.inconclusive, isFalse);
      expect(r.verdictLabelKo, '특이 소견 없음');
    });

    test('escalation on a poor photo keeps its severity label', () {
      for (final (wire, sev) in [
        ('monitor', Severity.monitor),
        ('call_doctor', Severity.callDoctor),
        ('urgent', Severity.urgent),
      ]) {
        final r = result(wire, needsRetake: true);
        expect(r.inconclusive, isFalse, reason: wire);
        expect(r.verdictLabelKo, sev.labelKo, reason: wire);
      }
    });
  });

  group('AnalysisException.retryable', () {
    test('network and server failures offer resending the same photo', () {
      for (final code in ['timeout', 'offline', 'network', 'http_429', 'http_500', 'http_503']) {
        expect(AnalysisException('x', code: code).retryable, isTrue, reason: code);
      }
    });

    test('a rejected photo or bad address does not', () {
      for (final code in ['http_400', 'http_413', 'http_415', 'bad_base_url', 'bad_response', null]) {
        expect(AnalysisException('x', code: code).retryable, isFalse, reason: '$code');
      }
    });
  });
}
