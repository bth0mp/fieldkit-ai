package com.bth0mp.fieldkit.sensors

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * The compass and the barometer, for the Compass screen. Heading, pitch and roll come from the rotation vector
 * sensor (magnetic north); a pressure reading is one value in hPa. The sensors run only between
 * startOrientation and stopOrientation, and for the moment a readPressure waits for its value.
 *
 * Pitch is positive when the top edge is lowered and roll is positive when the right edge is lowered, both in
 * degrees with the phone flat at 0. Accuracy is 0 (unreliable) to 3 (high), the sensor's own rating.
 */
class FieldkitSensorsModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private val sensorManager: SensorManager? =
        reactContext.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    private val mainHandler = Handler(Looper.getMainLooper())
    private var accuracy = SensorManager.SENSOR_STATUS_UNRELIABLE
    private var lastEmitMs = 0L

    private val rotation = FloatArray(9)
    private val angles = FloatArray(3)

    private val orientationListener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent) {
            val now = System.currentTimeMillis()
            if (now - lastEmitMs < EMIT_EVERY_MS) return
            lastEmitMs = now
            SensorManager.getRotationMatrixFromVector(rotation, event.values)
            SensorManager.getOrientation(rotation, angles)
            val heading = (Math.toDegrees(angles[0].toDouble()) + 360.0) % 360.0
            emit(EVENT_ORIENTATION) {
                putDouble("heading", heading)
                putDouble("pitch", Math.toDegrees(angles[1].toDouble()))
                putDouble("roll", Math.toDegrees(angles[2].toDouble()))
                putInt("accuracy", accuracy)
            }
        }

        override fun onAccuracyChanged(sensor: Sensor, newAccuracy: Int) {
            accuracy = newAccuracy
        }
    }

    override fun getName(): String = NAME

    @ReactMethod
    fun getAvailability(promise: Promise) {
        val manager = sensorManager
        promise.resolve(Arguments.createMap().apply {
            putBoolean("compass", manager?.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) != null)
            putBoolean("barometer", manager?.getDefaultSensor(Sensor.TYPE_PRESSURE) != null)
        })
    }

    @ReactMethod
    fun startOrientation() {
        val manager = sensorManager ?: return
        val sensor = manager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: return
        manager.unregisterListener(orientationListener)
        manager.registerListener(orientationListener, sensor, SensorManager.SENSOR_DELAY_UI)
    }

    @ReactMethod
    fun stopOrientation() {
        sensorManager?.unregisterListener(orientationListener)
    }

    /** One pressure reading in hPa. Rejects NO_BAROMETER without the sensor and TIMEOUT if none arrives in 3 s. */
    @ReactMethod
    fun readPressure(promise: Promise) {
        val manager = sensorManager
        val sensor = manager?.getDefaultSensor(Sensor.TYPE_PRESSURE)
        if (manager == null || sensor == null) {
            promise.reject("NO_BAROMETER", "This phone has no barometer")
            return
        }
        var settled = false
        lateinit var listener: SensorEventListener
        val timeout = Runnable {
            if (settled) return@Runnable
            settled = true
            manager.unregisterListener(listener)
            promise.reject("TIMEOUT", "The barometer gave no reading")
        }
        listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent) {
                if (settled) return
                settled = true
                mainHandler.removeCallbacks(timeout)
                manager.unregisterListener(this)
                promise.resolve(event.values[0].toDouble())
            }

            override fun onAccuracyChanged(sensor: Sensor, newAccuracy: Int) {}
        }
        manager.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL)
        mainHandler.postDelayed(timeout, READ_TIMEOUT_MS)
    }

    override fun invalidate() {
        sensorManager?.unregisterListener(orientationListener)
        super.invalidate()
    }

    @ReactMethod
    fun addListener(eventName: String) { /* required for RN event emitter */ }

    @ReactMethod
    fun removeListeners(count: Int) { /* required for RN event emitter */ }

    private fun emit(eventName: String, build: com.facebook.react.bridge.WritableMap.() -> Unit) {
        val reactContext = reactApplicationContext
        if (!reactContext.hasActiveReactInstance()) return
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, Arguments.createMap().apply(build))
    }

    companion object {
        const val NAME = "FieldkitSensors"
        const val EVENT_ORIENTATION = "FieldkitSensors_orientation"
        private const val EMIT_EVERY_MS = 100L
        private const val READ_TIMEOUT_MS = 3000L
    }
}
