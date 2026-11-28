#import <React/RCTBridgeModule.h>

// Registered as FieldkitScreen, the name the Android module and the JS wrapper use.
@interface RCT_EXTERN_REMAP_MODULE(FieldkitScreen, FieldkitScreenModule, NSObject)

RCT_EXTERN_METHOD(setKeepScreenOn:(BOOL)on)

@end
