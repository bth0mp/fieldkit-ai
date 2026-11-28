import UIKit

/// Keeps the screen on while a screen of the app needs it (the First aid timers), by switching off the
/// idle timer. Same method and argument as the Android module.
@objc(FieldkitScreenModule)
class FieldkitScreenModule: NSObject {

  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc
  func setKeepScreenOn(_ on: Bool) {
    DispatchQueue.main.async {
      UIApplication.shared.isIdleTimerDisabled = on
    }
  }
}
