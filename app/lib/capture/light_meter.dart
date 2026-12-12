import 'package:camera/camera.dart';

/// Average brightness of a preview frame, 0 (black) to 255 (white).
///
/// The parent cannot see that the room is too dark, and a dim photo is the
/// commonest reason the analysis comes back unreadable. Only a sparse grid of
/// pixels is read, so this is cheap enough to run on preview frames.
double? frameLuminance(CameraImage image, {int step = 24}) {
  if (image.planes.isEmpty) return null;
  final plane = image.planes.first;
  final bytes = plane.bytes;
  final rowStride = plane.bytesPerRow;
  final pixelStride = plane.bytesPerPixel ?? 1;

  final isBgra = image.format.group == ImageFormatGroup.bgra8888;
  var sum = 0.0;
  var count = 0;
  for (var y = 0; y < image.height; y += step) {
    final row = y * rowStride;
    for (var x = 0; x < image.width; x += step) {
      final i = row + x * pixelStride;
      if (isBgra) {
        if (i + 2 >= bytes.length) continue;
        // Rec. 601 luma from B, G, R.
        sum += 0.114 * bytes[i] + 0.587 * bytes[i + 1] + 0.299 * bytes[i + 2];
      } else {
        // YUV / NV21: the first plane is luma already.
        if (i >= bytes.length) continue;
        sum += bytes[i];
      }
      count++;
    }
  }
  return count == 0 ? null : sum / count;
}

/// Smooths frame luminance and decides when the scene is too dark.
///
/// Hysteresis (dark below [darkBelow], light again above [lightAbove]) and a
/// hold time stop the verdict flickering at the boundary.
class LightMeter {
  LightMeter({
    this.darkBelow = 45,
    this.lightAbove = 60,
    this.hold = const Duration(milliseconds: 1200),
  });

  final double darkBelow;
  final double lightAbove;
  final Duration hold;

  double? _level;
  bool _dark = false;
  DateTime? _crossedAt;

  bool get isDark => _dark;
  double? get level => _level;

  /// Feed one reading; returns true when [isDark] changed.
  bool add(double luminance, DateTime now) {
    _level = _level == null ? luminance : _level! * 0.7 + luminance * 0.3;
    final wantDark = _dark ? _level! < lightAbove : _level! < darkBelow;
    if (wantDark == _dark) {
      _crossedAt = null;
      return false;
    }
    _crossedAt ??= now;
    if (now.difference(_crossedAt!) < hold) return false;
    _dark = wantDark;
    _crossedAt = null;
    return true;
  }

  void reset() {
    _level = null;
    _dark = false;
    _crossedAt = null;
  }
}
