import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';

import '../capture/framing_guide.dart';
import '../capture/light_meter.dart';
import '../core/haptics.dart';
import '../core/navigation.dart';
import '../core/settings.dart';
import '../core/speech.dart';
import '../core/volume_shutter.dart';
import '../data/api_client.dart';
import '../models/analysis.dart';
import 'result_screen.dart';

/// Camera screen driven entirely by voice and touch.
///
/// The viewfinder is the shutter: a parent who cannot see the screen should
/// not have to find a small button. There is deliberately no app bar, so the
/// shutter is the first thing TalkBack/VoiceOver focuses; with a back button
/// first, "double-tap anywhere" would have meant "leave".
///
/// Every state the parent can end up in is spoken, including coming back
/// from a result, after an error, and while waiting for the server.
class CaptureScreen extends StatefulWidget {
  const CaptureScreen({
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
  State<CaptureScreen> createState() => _CaptureScreenState();
}

class _CaptureScreenState extends State<CaptureScreen>
    with WidgetsBindingObserver {
  static const _repeatGuidanceEvery = Duration(seconds: 6);
  static const _waitFeedbackEvery = Duration(seconds: 5);
  static const _cancelWindow = Duration(seconds: 4);
  static const _autoCaptureAfter = Duration(milliseconds: 1500);
  static const _frameEvery = Duration(milliseconds: 400);
  static const _darkLine = '너무 어둡습니다. 불을 켜거나 더 밝은 곳으로 옮겨 주세요.';

  CameraController? _camera;
  final _guide = FramingGuide();
  StreamSubscription<FramingReading>? _guideSub;
  Timer? _repeatTimer;
  Timer? _waitTimer;
  Timer? _autoTimer;

  final _light = LightMeter();
  bool _streaming = false;
  DateTime _lastFrame = DateTime.fromMillisecondsSinceEpoch(0);
  bool _torchOn = false;
  bool _torchUnavailable = false;

  String _status = '카메라를 준비하고 있습니다.';
  bool _busy = false;
  bool _denied = false;
  bool _settingUp = false;
  bool _setUpAfterBusy = false;

  /// The parent backed out while a photo was being analysed.
  bool _cancelled = false;
  DateTime? _lastBackWhileBusy;

  /// A photo whose upload failed for a reason unrelated to the photo itself,
  /// kept so it can be resent: by then the nappy may already be gone.
  Uint8List? _unsentPhoto;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(VolumeShutter.enable(_onVolumeShutter));
    unawaited(_setUp());
  }

  // --- Camera ------------------------------------------------------------

  Future<void> _setUp() async {
    if (_settingUp) return;
    _settingUp = true;
    try {
      await _setUpCamera();
    } finally {
      _settingUp = false;
    }
  }

  Future<void> _setUpCamera() async {
    final granted = await Permission.camera.request();
    if (!granted.isGranted) {
      if (!mounted) return;
      setState(() {
        _denied = true;
        _status = '카메라 권한이 없습니다.';
      });
      await widget.speech.speak(
        '카메라 권한이 필요합니다. 휴대폰 설정 앱에서 이 앱의 카메라 권한을 허용한 뒤 돌아와 주세요. '
        '화면 가운데의 휴대폰 설정 열기 버튼을 누르면 바로 이동합니다.',
        priority: SpeechPriority.important,
      );
      return;
    }

    try {
      final cameras = await availableCameras();
      final back = cameras.firstWhere(
        (c) => c.lensDirection == CameraLensDirection.back,
        orElse: () => cameras.first,
      );
      final controller = CameraController(
        back,
        ResolutionPreset.high,
        enableAudio: false,
        // A stream-capable format, for the light meter; takePicture still
        // produces a JPEG.
        imageFormatGroup: Platform.isIOS
            ? ImageFormatGroup.bgra8888
            : ImageFormatGroup.yuv420,
      );
      await controller.initialize();
      await controller.setFlashMode(FlashMode.off);
      if (!mounted) {
        await controller.dispose();
        return;
      }
      _light.reset();
      _torchOn = false;
      setState(() {
        _denied = false;
        _camera = controller;
        _status = '기저귀 위 약 30센티미터에서 휴대폰을 바닥과 나란히 들어 주세요.';
      });

      await widget.speech.speak(
        '카메라가 준비됐습니다. 기저귀 위 약 30센티미터에서 휴대폰을 바닥과 나란히 들고, '
        '화면을 두 번 누르면 촬영합니다.'
        '${VolumeShutter.supported ? ' 볼륨 버튼을 눌러도 촬영됩니다.' : ''}',
        priority: SpeechPriority.important,
      );
      if (!mounted || _busy) return;
      _startGuidance();
      _speakCurrentFraming();
    } catch (_) {
      if (!mounted) return;
      setState(() => _status = '카메라를 열 수 없습니다.');
      await widget.speech.speak(
        '카메라를 열 수 없습니다. 앱을 다시 시작해 주세요.',
        priority: SpeechPriority.important,
      );
    }
  }

  // --- Framing guidance --------------------------------------------------

  void _startGuidance() {
    _stopGuidance();
    _guide.start();
    unawaited(_startStream());
    _guideSub = _guide.readings.listen((r) {
      if (!mounted || _busy) return;
      _updateAutoCapture();
      // While it is too dark to shoot, that is the one thing worth saying.
      if (_tooDark) return;
      setState(() => _status = r.spokenKo);
      if (r.state == FramingState.ready) {
        unawaited(widget.haptics.framingGood());
      }
      unawaited(
          widget.speech.speak(r.spokenKo, priority: SpeechPriority.guidance));
    });
    // State changes alone are not enough: a change that happens while a
    // longer sentence is playing is dropped, and a parent holding still
    // would otherwise hear nothing at all. Repeat the current state when the
    // app has been quiet for a while.
    _repeatTimer =
        Timer.periodic(_repeatGuidanceEvery, (_) => _speakCurrentFraming());
  }

  void _stopGuidance() {
    unawaited(_guideSub?.cancel());
    _guideSub = null;
    _repeatTimer?.cancel();
    _repeatTimer = null;
    _autoTimer?.cancel();
    _autoTimer = null;
  }

  /// Too dark and nothing the app can do about it (no torch).
  bool get _tooDark => _light.isDark && !_torchOn;

  void _speakCurrentFraming() {
    if (!mounted || _busy || _camera == null || widget.speech.isSpeaking) {
      return;
    }
    final String line;
    if (_tooDark) {
      line = _darkLine;
    } else {
      final r = _guide.current;
      if (r == null) return;
      line = r.spokenKo;
    }
    setState(() => _status = line);
    unawaited(widget.speech.speak(line, priority: SpeechPriority.guidance));
  }

  // --- Light -------------------------------------------------------------

  Future<void> _startStream() async {
    final camera = _camera;
    if (camera == null || _streaming || !camera.value.isInitialized) return;
    try {
      await camera.startImageStream(_onFrame);
      _streaming = true;
    } catch (_) {
      // No light meter on this device; framing guidance still works.
    }
  }

  /// takePicture can fail while a preview stream is running on some devices.
  Future<void> _stopStream() async {
    final camera = _camera;
    if (camera == null || !_streaming) return;
    _streaming = false;
    try {
      await camera.stopImageStream();
    } catch (_) {
      // already stopped
    }
  }

  void _onFrame(CameraImage image) {
    final now = DateTime.now();
    if (now.difference(_lastFrame) < _frameEvery) return;
    _lastFrame = now;
    final lum = frameLuminance(image);
    if (lum == null || !_light.add(lum, now)) return;
    if (!mounted || _busy) return;
    if (_light.isDark) {
      unawaited(_onDark());
    } else {
      _updateAutoCapture();
    }
  }

  /// Turn the torch on by itself; a parent who cannot see the room may not
  /// know it is dark. Only if there is no torch, ask for more light.
  Future<void> _onDark() async {
    final camera = _camera;
    if (camera == null) return;
    _autoTimer?.cancel();
    if (!_torchUnavailable && !_torchOn) {
      try {
        await camera.setFlashMode(FlashMode.torch);
        _torchOn = true;
        _light.reset();
        if (!mounted) return;
        setState(() => _status = '어두워서 손전등을 켰습니다.');
        await widget.speech.speak('어두워서 손전등을 켰습니다.',
            priority: SpeechPriority.important);
        return;
      } catch (_) {
        _torchUnavailable = true;
      }
    }
    if (!mounted) return;
    setState(() => _status = _darkLine);
    await widget.speech.speak(_darkLine, priority: SpeechPriority.important);
  }

  /// Optional auto-capture: once level, steady and lit for a moment, say so
  /// and shoot. Any change before then cancels it.
  void _updateAutoCapture() {
    final ready = widget.settings.autoCapture &&
        !_busy &&
        _camera != null &&
        !_tooDark &&
        _guide.state == FramingState.ready;
    if (!ready) {
      _autoTimer?.cancel();
      _autoTimer = null;
      return;
    }
    _autoTimer ??= Timer(_autoCaptureAfter, () async {
      _autoTimer = null;
      if (!mounted || _busy || _tooDark || _guide.state != FramingState.ready) {
        return;
      }
      await widget.speech.speak('촬영합니다.', priority: SpeechPriority.important);
      if (!mounted || _busy || _guide.state != FramingState.ready) return;
      await _capture();
    });
  }

  // --- Capture and analysis ----------------------------------------------

  Future<void> _capture() async {
    final camera = _camera;
    if (camera == null || _busy || !camera.value.isInitialized) return;

    _beginBusy('촬영 중입니다.');
    final Uint8List bytes;
    try {
      await _stopStream();
      final shot = await camera.takePicture();
      bytes = await shot.readAsBytes();
      // The photo lives only in memory from here on; the temporary file the
      // camera wrote is not left behind on the phone.
      unawaited(File(shot.path).delete().then((_) {}, onError: (_) {}));
    } catch (_) {
      await widget.haptics.error();
      await _endBusy(
        status: '촬영에 실패했습니다.',
        spoken: '촬영에 실패했습니다. 다시 촬영하려면 화면을 두 번 누르세요.',
      );
      return;
    }
    await widget.haptics.captured();
    await _analyze(bytes, announce: '촬영했습니다. 분석 중입니다. 잠시만 기다려 주세요.');
  }

  Future<void> _resend() async {
    final bytes = _unsentPhoto;
    if (bytes == null || _busy) return;
    await widget.haptics.tap();
    _beginBusy('분석 중입니다.');
    await _analyze(bytes, announce: '같은 사진으로 다시 분석합니다. 잠시만 기다려 주세요.');
  }

  void _beginBusy(String status) {
    _stopGuidance();
    _cancelled = false;
    _lastBackWhileBusy = null;
    setState(() {
      _busy = true;
      _status = status;
    });
    unawaited(widget.speech.stop());
  }

  Future<void> _analyze(Uint8List bytes, {required String announce}) async {
    if (mounted) setState(() => _status = '분석 중입니다.');
    // Not awaited: the upload starts now rather than after the sentence.
    unawaited(
        widget.speech.speak(announce, priority: SpeechPriority.important));
    _startWaitFeedback();

    final AnalysisResult result;
    try {
      result = await widget.api.analyze(bytes);
    } on AnalysisException catch (e) {
      _stopWaitFeedback();
      if (!mounted || _cancelled) return;
      await widget.haptics.error();
      _unsentPhoto = e.retryable ? bytes : null;
      await _endBusy(
        status: e.spoken,
        spoken: e.retryable
            ? '${e.spoken} 같은 사진을 다시 보내려면 화면 아래의 다시 보내기 버튼을 누르세요. '
                '새로 찍으려면 화면을 두 번 누르세요.'
            : '${e.spoken} 다시 촬영하려면 화면을 두 번 누르세요.',
      );
      return;
    }
    _stopWaitFeedback();
    _unsentPhoto = null;
    await _deliver(result, bytes);
  }

  /// Silence while waiting reads as "frozen". A short pulse and a word every
  /// few seconds says the app is still working.
  void _startWaitFeedback() {
    _waitTimer?.cancel();
    _waitTimer = Timer.periodic(_waitFeedbackEvery, (_) {
      unawaited(widget.haptics.tap());
      unawaited(widget.speech
          .speak('아직 분석 중입니다.', priority: SpeechPriority.guidance));
    });
  }

  void _stopWaitFeedback() {
    _waitTimer?.cancel();
    _waitTimer = null;
  }

  Future<void> _deliver(AnalysisResult result, Uint8List photo) async {
    Route<void> route() => MaterialPageRoute<void>(
          builder: (_) => ResultScreen(
            result: result,
            photo: photo,
            speech: widget.speech,
            haptics: widget.haptics,
          ),
        );

    if (!mounted || _cancelled) {
      // The parent left while waiting. A result that calls for action must
      // still reach them; leaving the screen is not a decision to ignore it.
      if (result.severity.rank >= Severity.callDoctor.rank) {
        await rootNavigatorKey.currentState?.push(route());
      }
      return;
    }

    // Give the volume keys back while the result is read, so the parent can
    // turn it up; take them again on return.
    await VolumeShutter.disable();
    if (!mounted) return;
    await Navigator.of(context).push(route());
    if (!mounted) return;
    unawaited(VolumeShutter.enable(_onVolumeShutter));
    if (_camera == null || _setUpAfterBusy) {
      // The camera was released while we were away; setting it up again
      // also announces that it is ready.
      _setUpAfterBusy = false;
      setState(() => _busy = false);
      await _setUp();
      return;
    }
    await _endBusy(
      status: '다시 촬영하려면 화면을 두 번 누르세요.',
      spoken: '촬영 화면입니다. 다시 촬영하려면 화면을 두 번 누르세요.',
    );
  }

  Future<void> _endBusy(
      {required String status, required String spoken}) async {
    if (!mounted) return;
    setState(() {
      _busy = false;
      _status = status;
    });
    await widget.speech.speak(spoken, priority: SpeechPriority.important);
    if (!mounted || _busy) return;
    _startGuidance();
    _speakCurrentFraming();
  }

  // --- Back while busy ---------------------------------------------------

  void _onBackWhileBusy() {
    final now = DateTime.now();
    final last = _lastBackWhileBusy;
    if (last != null && now.difference(last) < _cancelWindow) {
      _cancelled = true;
      _stopWaitFeedback();
      unawaited(widget.speech
          .speak('분석을 취소했습니다.', priority: SpeechPriority.important));
      Navigator.of(context).pop();
      return;
    }
    _lastBackWhileBusy = now;
    unawaited(widget.haptics.tap());
    unawaited(widget.speech.speak(
      '아직 분석 중입니다. 결과를 들으려면 잠시 기다려 주세요. 취소하려면 뒤로 가기를 한 번 더 누르세요.',
      priority: SpeechPriority.important,
    ));
  }

  // --- Hardware keys -----------------------------------------------------

  /// Volume keys as a shutter (Android): findable by touch, works one-handed,
  /// and independent of where screen-reader focus happens to be. Ignored
  /// while busy; the keys stay captured on this screen so a press during the
  /// wait does not silently change the volume of the result about to be read.
  void _onVolumeShutter() {
    if (!mounted || _busy || _camera == null) return;
    unawaited(_capture());
  }

  // --- Lifecycle ---------------------------------------------------------

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused) {
      final camera = _camera;
      if (camera == null) return;
      _stopGuidance();
      if (!_busy) unawaited(widget.speech.stop());
      _streaming = false;
      _torchOn = false;
      setState(() => _camera = null);
      unawaited(camera.dispose());
    } else if (state == AppLifecycleState.resumed) {
      if (_camera != null || _settingUp) return;
      // Also covers coming back from the system settings after granting the
      // camera permission.
      if (_busy) {
        _setUpAfterBusy = true;
      } else {
        unawaited(_setUp());
      }
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _stopGuidance();
    _stopWaitFeedback();
    unawaited(VolumeShutter.disable());
    unawaited(_guide.dispose());
    unawaited(_camera?.dispose());
    if (!_cancelled) unawaited(widget.speech.stop());
    super.dispose();
  }

  // --- UI ----------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: !_busy,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _onBackWhileBusy();
      },
      child: Scaffold(
        backgroundColor: Colors.black,
        body: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(child: _denied ? _deniedView() : _shutter()),
              _bottomBar(),
            ],
          ),
        ),
      ),
    );
  }

  Widget _shutter() {
    final camera = _camera;
    final ready = !_busy && camera != null && camera.value.isInitialized;

    return Semantics(
      button: true,
      enabled: ready,
      label: '촬영 버튼. 두 번 누르면 촬영합니다.',
      hint: _status,
      // The semantic tap is what TalkBack/VoiceOver's double-tap triggers.
      onTap: ready ? _capture : null,
      excludeSemantics: true,
      child: GestureDetector(
        // A double tap, as the spoken instructions say, so that merely
        // picking the phone up does not fire the shutter.
        onDoubleTap: _capture,
        behavior: HitTestBehavior.opaque,
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (camera != null && camera.value.isInitialized)
              CameraPreview(camera),
            Align(
              alignment: Alignment.bottomCenter,
              child: Container(
                // Opaque panel: white text over a white nappy is unreadable
                // for low-vision users otherwise.
                width: double.infinity,
                color: Colors.black.withValues(alpha: 0.82),
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (_busy)
                      const Padding(
                        padding: EdgeInsets.only(bottom: 16),
                        child: CircularProgressIndicator(color: Colors.white),
                      ),
                    Text(
                      _status,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 26,
                        fontWeight: FontWeight.w600,
                        height: 1.4,
                      ),
                    ),
                    if (!_busy) ...[
                      const SizedBox(height: 10),
                      Text(
                        VolumeShutter.supported
                            ? '화면을 두 번 누르거나 볼륨 버튼을 누르면 촬영합니다'
                            : '화면을 두 번 누르면 촬영합니다',
                        textAlign: TextAlign.center,
                        style:
                            const TextStyle(color: Colors.white, fontSize: 18),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _deniedView() {
    return const Padding(
      padding: EdgeInsets.all(24),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            '카메라 권한이 없습니다',
            textAlign: TextAlign.center,
            style: TextStyle(
                color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold),
          ),
          SizedBox(height: 12),
          Text(
            '휴대폰 설정 앱에서 카메라 권한을 허용한 뒤 돌아오면 바로 촬영할 수 있습니다.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.white, fontSize: 20, height: 1.4),
          ),
          SizedBox(height: 24),
          SizedBox(
            height: 80,
            child: FilledButton(
              onPressed: openAppSettings,
              child: Text('휴대폰 설정 열기', style: TextStyle(fontSize: 24)),
            ),
          ),
        ],
      ),
    );
  }

  /// After the shutter in reading order, so it is never focused first.
  Widget _bottomBar() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_unsentPhoto != null && !_busy) ...[
            SizedBox(
              height: 88,
              child: FilledButton.icon(
                onPressed: _resend,
                icon: const Icon(Icons.refresh, size: 32),
                label:
                    const Text('같은 사진 다시 보내기', style: TextStyle(fontSize: 24)),
              ),
            ),
            const SizedBox(height: 12),
          ],
          SizedBox(
            height: 64,
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                foregroundColor: Colors.white,
                side: const BorderSide(color: Colors.white, width: 2),
              ),
              // maybePop goes through PopScope, so it asks first while busy.
              onPressed: () => Navigator.of(context).maybePop(),
              icon: const Icon(Icons.home, size: 28),
              label: const Text('처음 화면으로', style: TextStyle(fontSize: 22)),
            ),
          ),
        ],
      ),
    );
  }
}
