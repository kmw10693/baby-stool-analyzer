package com.example.baby_stool_analyzer

import android.view.KeyEvent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/**
 * Volume keys as a camera shutter while the capture screen asks for it.
 *
 * Intercepted here, before the event reaches the Flutter view: by the time
 * the framework sees a volume key the system has already changed the volume.
 * Only active while Dart has enabled it, so volume works everywhere else.
 */
class MainActivity : FlutterActivity() {
    private var channel: MethodChannel? = null
    private var shutterEnabled = false

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL).also {
            it.setMethodCallHandler { call, result ->
                when (call.method) {
                    "setEnabled" -> {
                        shutterEnabled = call.arguments as? Boolean ?: false
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val isVolume = event.keyCode == KeyEvent.KEYCODE_VOLUME_UP ||
            event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
        if (shutterEnabled && isVolume) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                channel?.invokeMethod("shutter", null)
            }
            return true // consume both down and up: no volume change
        }
        return super.dispatchKeyEvent(event)
    }

    companion object {
        private const val CHANNEL = "baby_stool/volume_shutter"
    }
}
