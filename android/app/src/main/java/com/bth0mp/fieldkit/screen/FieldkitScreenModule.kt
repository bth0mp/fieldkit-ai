package com.bth0mp.fieldkit.screen

import android.view.WindowManager
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil

/**
 * Keeps the screen on while a screen of the app needs it (the First aid timers). Window flags are changed
 * on the UI thread; with no current activity there is no window to change, so the call does nothing.
 */
class FieldkitScreenModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "FieldkitScreen"

    @ReactMethod
    fun setKeepScreenOn(on: Boolean) {
        UiThreadUtil.runOnUiThread {
            val window = reactApplicationContext.currentActivity?.window ?: return@runOnUiThread
            if (on) {
                window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }
}
