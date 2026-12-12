/// Dart mirror of the backend's `AnalyzeResult` (see backend/src/pipeline.ts).
/// Field names and enum spellings must stay in sync with
/// backend/src/domain/types.ts.
library;

enum Severity { info, monitor, callDoctor, urgent }

extension SeverityX on Severity {
  static Severity parse(String? wire) => switch (wire) {
        'monitor' => Severity.monitor,
        'call_doctor' => Severity.callDoctor,
        'urgent' => Severity.urgent,
        _ => Severity.info,
      };

  /// Ordered least to most concerning, matching SEVERITIES on the backend.
  int get rank => switch (this) {
        Severity.info => 0,
        Severity.monitor => 1,
        Severity.callDoctor => 2,
        Severity.urgent => 3,
      };

  String get labelKo => switch (this) {
        Severity.info => '특이 소견 없음',
        Severity.monitor => '지켜볼 점 있음',
        Severity.callDoctor => '소아과 연락 권장',
        Severity.urgent => '즉시 진료 필요',
      };
}

class RuleHit {
  const RuleHit({required this.id, required this.severity, required this.message});

  final String id;
  final Severity severity;
  final String message;

  factory RuleHit.fromJson(Map<String, dynamic> json) => RuleHit(
        id: json['id'] as String? ?? '',
        severity: SeverityX.parse(json['severity'] as String?),
        message: json['message'] as String? ?? '',
      );
}

class Assessment {
  const Assessment({
    required this.stoolPresent,
    required this.imageQuality,
    required this.imageQualityNotes,
    required this.color,
    required this.colorDescription,
    required this.consistency,
    required this.consistencyDescription,
    required this.findings,
    required this.approxAmount,
    required this.objectiveDescription,
    required this.modelConfidence,
    required this.uncertaintyNotes,
  });

  final bool stoolPresent;
  final String imageQuality;
  final String imageQualityNotes;
  final String color;
  final String colorDescription;
  final String consistency;
  final String consistencyDescription;
  final List<String> findings;
  final String approxAmount;
  final String objectiveDescription;
  final double modelConfidence;
  final String uncertaintyNotes;

  factory Assessment.fromJson(Map<String, dynamic> json) => Assessment(
        stoolPresent: json['stoolPresent'] as bool? ?? false,
        imageQuality: json['imageQuality'] as String? ?? 'poor',
        imageQualityNotes: json['imageQualityNotes'] as String? ?? '',
        color: json['color'] as String? ?? 'unknown',
        colorDescription: json['colorDescription'] as String? ?? '',
        consistency: json['consistency'] as String? ?? 'unknown',
        consistencyDescription: json['consistencyDescription'] as String? ?? '',
        findings:
            (json['findings'] as List<dynamic>? ?? const []).map((e) => '$e').toList(),
        approxAmount: json['approxAmount'] as String? ?? 'unknown',
        objectiveDescription: json['objectiveDescription'] as String? ?? '',
        modelConfidence: (json['modelConfidence'] as num?)?.toDouble() ?? 0,
        uncertaintyNotes: json['uncertaintyNotes'] as String? ?? '',
      );
}

class AnalysisResult {
  const AnalysisResult({
    required this.assessment,
    required this.severity,
    required this.needsRetake,
    required this.triggeredRules,
    required this.spokenSummary,
    required this.detailedSummary,
    required this.nextSteps,
    required this.disclaimer,
    this.requestId,
    this.processingMs,
  });

  final Assessment assessment;
  final Severity severity;
  final bool needsRetake;
  final List<RuleHit> triggeredRules;

  /// Concise text the backend wrote for text-to-speech. Spoken verbatim —
  /// the app must not paraphrase or soften it.
  final String spokenSummary;
  final String detailedSummary;
  final List<String> nextSteps;
  final String disclaimer;
  final String? requestId;
  final int? processingMs;

  /// The photo could not be read and nothing alarming was found either.
  ///
  /// Here severity `info` means "no evidence", not "all clear", so the UI
  /// must not show the reassuring info label or colour. Mirrors the backend's
  /// verdict rule in safety/summary.ts. An escalation on a poor photo
  /// (needsRetake with monitor or above) is NOT inconclusive: what was seen
  /// still counts and keeps its severity label.
  bool get inconclusive => needsRetake && severity == Severity.info;

  /// Headline for the result screen.
  String get verdictLabelKo => inconclusive ? '판단 불가' : severity.labelKo;

  factory AnalysisResult.fromJson(Map<String, dynamic> json) => AnalysisResult(
        assessment:
            Assessment.fromJson(json['assessment'] as Map<String, dynamic>? ?? const {}),
        severity: SeverityX.parse(json['severity'] as String?),
        needsRetake: json['needsRetake'] as bool? ?? false,
        triggeredRules: (json['triggeredRules'] as List<dynamic>? ?? const [])
            .map((e) => RuleHit.fromJson(e as Map<String, dynamic>))
            .toList(),
        spokenSummary: json['spokenSummary'] as String? ?? '',
        detailedSummary: json['detailedSummary'] as String? ?? '',
        nextSteps:
            (json['nextSteps'] as List<dynamic>? ?? const []).map((e) => '$e').toList(),
        disclaimer: json['disclaimer'] as String? ?? '',
        requestId: json['requestId'] as String?,
        processingMs: (json['processingMs'] as num?)?.toInt(),
      );
}

/// A failure the user needs to hear about, with a sentence already written in
/// Korean so every call site speaks the same wording.
class AnalysisException implements Exception {
  const AnalysisException(this.spoken, {this.code});

  final String spoken;
  final String? code;

  /// Worth resending the same photo: the photo was fine, the trip was not.
  bool get retryable {
    final c = code ?? '';
    return c == 'timeout' ||
        c == 'offline' ||
        c == 'network' ||
        c == 'http_429' ||
        c.startsWith('http_5');
  }

  @override
  String toString() => 'AnalysisException($code): $spoken';
}
