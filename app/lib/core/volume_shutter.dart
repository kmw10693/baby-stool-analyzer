import 'dart:io';

import 'package:flutter/services.dart';

/// Android volume keys as a camera shutter (see MainActivity.kt).
///
/// The framework cannot do this itself: by the time a volume key reaches
/// Flutter the system has already changed the volume. iOS offers no public
/// way to intercept the volume buttons, so this is a no-op there.
class VolumeShutter {
  VolumeShutter._();

  static const _channel = MethodChannel('baby_stool/volume_shutter');

  static bool get supported => Platform.isAndroid;

  /// Route volume presses to [onShutter] until [disable] is called.
  static Future<void> enable(void Function() onShutter) async {
    if (!supported) return;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'shutter') onShutter();
    });
    try {
      await _channel.invokeMethod<void>('setEnabled', true);
    } on PlatformException {
      // Without it the double tap still works.
    }
  }

  static Future<void> disable() async {
    if (!supported) return;
    _channel.setMethodCallHandler(null);
    try {
      await _channel.invokeMethod<void>('setEnabled', false);
    } on PlatformException {
      // ignore
    }
  }
}
