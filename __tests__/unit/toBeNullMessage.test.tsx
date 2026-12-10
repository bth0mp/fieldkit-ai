/**
 * jest.setup's toBeNull: same pass and fail as Jest's, but a rendered element that should be gone is named in one
 * line instead of printing its whole fiber graph (seconds a time, which starved waitFor's polls).
 */
import React from 'react';
import { View } from 'react-native';
import { render } from '@testing-library/react-native';

describe('toBeNull', () => {
  it('passes and fails as before', () => {
    expect(null).toBeNull();
    expect(undefined).not.toBeNull();
    expect(0).not.toBeNull();
    expect(() => expect(0).toBeNull()).toThrow(/Received: 0/);
    expect(() => expect(null).not.toBeNull()).toThrow(/Received: null/);
  });

  it('names a rendered element in one line', () => {
    const screen = render(<View testID="banner" />);
    const element = screen.getByTestId('banner');
    expect(element).not.toBeNull();
    let message = '';
    try { expect(element).toBeNull(); } catch (e) { message = (e as Error).message; }
    expect(message).toMatch(/Received: <View testID="banner"> \(a rendered element\)/);
    expect(message).not.toMatch(/_fiber/);
  });
});
