import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';

import '../core/settings.dart';
import '../models/analysis.dart';

/// Client for the analysis backend (`POST /v1/analyze`).
///
/// Every failure is turned into an [AnalysisException] carrying a Korean
/// sentence ready to be spoken, because the parent cannot read a stack trace
/// or an HTTP status code.
class ApiClient {
  ApiClient(this._settings, {http.Client? client})
      : _client = client ?? IOClient(HttpClient()..connectionTimeout = _connectTimeout);

  final Settings _settings;
  final http.Client _client;

  /// An unreachable server fails within this, instead of after the whole
  /// request budget. The parent is waiting in silence-adjacent suspense with
  /// a nappy open; a dead address should be reported fast.
  static const _connectTimeout = Duration(seconds: 10);

  /// Whole request. A normal analysis takes 10-20 s (image upload plus the
  /// vision model); 45 s leaves headroom without the old 60+ s wait.
  static const _timeout = Duration(seconds: 45);

  Future<AnalysisResult> analyze(Uint8List jpegBytes) async {
    final base = _settings.baseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    final uri = Uri.tryParse('$base/v1/analyze');
    if (uri == null || !uri.hasScheme || uri.host.isEmpty) {
      throw const AnalysisException(
        '서버 주소가 올바르지 않습니다. 설정에서 주소를 확인해 주세요.',
        code: 'bad_base_url',
      );
    }

    // Release builds send photos only over HTTPS (Android enforces it too;
    // see network_security_config.xml). Say so plainly instead of failing
    // with a vague network error.
    const localHosts = {'10.0.2.2', 'localhost', '127.0.0.1'};
    if (kReleaseMode && uri.scheme == 'http' && !localHosts.contains(uri.host)) {
      throw const AnalysisException(
        '서버 주소가 암호화되지 않은 http 주소입니다. 사진을 보호하기 위해 https 주소만 사용할 수 있습니다.',
        code: 'insecure_url',
      );
    }

    final body = <String, dynamic>{
      'image': base64Encode(jpegBytes),
      'mimeType': 'image/jpeg',
      'context': <String, dynamic>{
        'locale': 'ko',
        if (_settings.babyAgeDays != null) 'babyAgeDays': _settings.babyAgeDays,
        if (_settings.feeding != null) 'feeding': _settings.feeding!.wire,
      },
    };

    http.Response res;
    try {
      res = await _client
          .post(
            uri,
            headers: const {'content-type': 'application/json'},
            body: jsonEncode(body),
          )
          .timeout(_timeout);
    } on TimeoutException {
      throw const AnalysisException(
        '서버 응답이 너무 오래 걸립니다. 잠시 후 다시 시도해 주세요.',
        code: 'timeout',
      );
    } on SocketException {
      throw const AnalysisException(
        '서버에 연결할 수 없습니다. 인터넷 연결과 서버 주소를 확인해 주세요.',
        code: 'offline',
      );
    } catch (_) {
      throw const AnalysisException(
        '서버에 연결하는 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.',
        code: 'network',
      );
    }

    if (res.statusCode != 200) {
      throw AnalysisException(_messageForStatus(res), code: 'http_${res.statusCode}');
    }

    try {
      final decoded = jsonDecode(utf8.decode(res.bodyBytes));
      if (decoded is! Map<String, dynamic>) {
        throw const FormatException('not an object');
      }
      return AnalysisResult.fromJson(decoded);
    } catch (_) {
      throw const AnalysisException(
        '서버 응답을 이해할 수 없습니다. 잠시 후 다시 시도해 주세요.',
        code: 'bad_response',
      );
    }
  }

  /// Prefer the server's own Korean message when it sent one — it is written
  /// for the parent. Fall back to a sentence per status class.
  String _messageForStatus(http.Response res) {
    try {
      final decoded = jsonDecode(utf8.decode(res.bodyBytes));
      if (decoded is Map<String, dynamic>) {
        final msg = decoded['message'] ?? decoded['error'];
        if (msg is String && msg.trim().isNotEmpty) return msg.trim();
      }
    } catch (_) {
      // fall through
    }

    return switch (res.statusCode) {
      400 || 415 => '사진을 처리할 수 없습니다. 다시 촬영해 주세요.',
      413 => '사진 용량이 너무 큽니다. 다시 촬영해 주세요.',
      429 => '요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.',
      >= 500 => '서버에 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.',
      _ => '분석에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    };
  }

  void dispose() => _client.close();
}
