import 'package:flutter/widgets.dart';

/// Root navigator, for delivering a result that arrives after the screen that
/// asked for it has gone (see CaptureScreen._deliver).
final rootNavigatorKey = GlobalKey<NavigatorState>();
