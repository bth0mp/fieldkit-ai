import CoreMotion
import Foundation

/// The compass and the barometer, for the Compass screen. Same methods and event as the Android module:
/// heading, pitch and roll in degrees (heading from magnetic north; pitch positive when the top edge is
/// lowered, roll positive when the right edge is lowered, phone flat at 0), accuracy 0 (unreliable) to 3
/// (high), and one pressure reading in hPa.
@objc(FieldkitSensorsModule)
class FieldkitSensorsModule: RCTEventEmitter {

  private let motion = CMMotionManager()
  private let altimeter = CMAltimeter()
  private var hasListeners = false
  private var lastEmit = Date.distantPast

  @objc
  override static func requiresMainQueueSetup() -> Bool {
    return false
  }

  override func supportedEvents() -> [String]! {
    return ["FieldkitSensors_orientation"]
  }

  override func startObserving() { hasListeners = true }
  override func stopObserving() { hasListeners = false }

  @objc
  func getAvailability(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    resolve([
      "compass": motion.isDeviceMotionAvailable,
      "barometer": CMAltimeter.isRelativeAltitudeAvailable(),
    ])
  }

  @objc
  func startOrientation() {
    guard motion.isDeviceMotionAvailable else { return }
    motion.stopDeviceMotionUpdates()
    motion.deviceMotionUpdateInterval = 0.1
    motion.startDeviceMotionUpdates(using: .xMagneticNorthZVertical, to: OperationQueue.main) { [weak self] data, _ in
      guard let self = self, self.hasListeners, let data = data else { return }
      var heading = data.heading
      if heading < 0 { heading += 360 }
      self.sendEvent(withName: "FieldkitSensors_orientation", body: [
        "heading": heading,
        "pitch": -data.attitude.pitch * 180 / Double.pi,
        "roll": data.attitude.roll * 180 / Double.pi,
        "accuracy": FieldkitSensorsModule.accuracy(data.magneticField.accuracy),
      ])
    }
  }

  @objc
  func stopOrientation() {
    motion.stopDeviceMotionUpdates()
  }

  /// One pressure reading in hPa. Rejects NO_BAROMETER without the sensor and TIMEOUT if none arrives in 3 s.
  @objc
  func readPressure(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard CMAltimeter.isRelativeAltitudeAvailable() else {
      reject("NO_BAROMETER", "This phone has no barometer", nil)
      return
    }
    var settled = false
    let finish: (@escaping () -> Void) -> Void = { [weak self] body in
      DispatchQueue.main.async {
        if settled { return }
        settled = true
        self?.altimeter.stopRelativeAltitudeUpdates()
        body()
      }
    }
    altimeter.startRelativeAltitudeUpdates(to: OperationQueue.main) { data, _ in
      guard let data = data else { return }
      let hPa = data.pressure.doubleValue * 10 // kPa to hPa
      finish { resolve(hPa) }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
      finish { reject("TIMEOUT", "The barometer gave no reading", nil) }
    }
  }

  private static func accuracy(_ calibration: CMMagneticFieldCalibrationAccuracy) -> Int {
    switch calibration {
    case .uncalibrated: return 0
    case .low: return 1
    case .medium: return 2
    case .high: return 3
    @unknown default: return 0
    }
  }
}
