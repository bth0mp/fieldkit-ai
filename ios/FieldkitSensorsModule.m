#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

// Registered as FieldkitSensors, the name the Android module and the JS wrapper use.
@interface RCT_EXTERN_REMAP_MODULE(FieldkitSensors, FieldkitSensorsModule, RCTEventEmitter)

RCT_EXTERN_METHOD(getAvailability:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(startOrientation)

RCT_EXTERN_METHOD(stopOrientation)

RCT_EXTERN_METHOD(readPressure:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
