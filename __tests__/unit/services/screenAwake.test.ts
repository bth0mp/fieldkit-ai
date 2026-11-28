/**
 * screenAwake hands the request to the FieldkitScreen native module, and does nothing when the module is
 * missing. Device leaf only: NativeModules.
 */
import { NativeModules } from 'react-native';
import { setKeepScreenOn } from '../../../src/services/screenAwake';

const modules = NativeModules as Record<string, unknown>;

describe('screenAwake', () => {
  afterEach(() => { delete modules.FieldkitScreen; });

  it('passes the request to the native module', () => {
    const native = { setKeepScreenOn: jest.fn() };
    modules.FieldkitScreen = native;
    setKeepScreenOn(true);
    setKeepScreenOn(false);
    expect(native.setKeepScreenOn.mock.calls).toEqual([[true], [false]]);
  });

  it('does nothing when the device has no such module', () => {
    delete modules.FieldkitScreen;
    expect(() => setKeepScreenOn(true)).not.toThrow();
  });
});
