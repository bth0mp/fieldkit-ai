/**
 * Rendered: while the user holds the mic, the bubble shows the words whisper has settled in the
 * primary text colour and the newest guess in the secondary colour, three lines, newest in view.
 * Real ChatScreen, real hold gesture, real whisperService; only whisper.rn is faked.
 */
import { StyleSheet } from 'react-native';
import { setupChatScreen } from '../../harness/chatHarness';
import { COLORS_DARK, COLORS_LIGHT } from '../../../src/theme/palettes';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {}, useIsFocused: () => true,
}));

describe('dictation live words (rendered)', () => {
  it('shows settled words in the primary colour and the newest guess in the secondary colour', async () => {
    const h = await setupChatScreen({ engine: 'llama', whisper: true });
    await h.setupWhisperModel('tiny.en');
    h.render();
    const whisper = h.boundary.whisper!;

    await h.tapMic();
    await h.rtl.waitFor(() => { expect(whisper.hasRealtimeSubscriber()).toBe(true); });
    whisper.emitRealtime({ isCapturing: true, text: 'find the' });
    whisper.emitRealtime({ isCapturing: true, text: 'find the water' });
    whisper.emitRealtime({ isCapturing: true, text: 'find the water filter' });

    // Newest words are in the rendered text however long it grows.
    const settled = await h.rtl.waitFor(() => h.view!.getByTestId('live-settled'));
    const guess = h.view!.getByTestId('live-guess');
    expect(settled.props.children).toBe('find the water');
    expect(guess.props.children).toBe('filter');
    expect([COLORS_LIGHT.text, COLORS_DARK.text]).toContain(StyleSheet.flatten(settled.props.style).color);
    expect([COLORS_LIGHT.textSecondary, COLORS_DARK.textSecondary]).toContain(StyleSheet.flatten(guess.props.style).color);

    const bubble = h.view!.getByTestId('live-words');
    expect(bubble.props.numberOfLines).toBeUndefined();
    expect(bubble.props.ellipsizeMode).toBeUndefined();
    const clip = h.view!.getByTestId('live-words-clip');
    const clipStyle = StyleSheet.flatten(clip.props.style);
    const textStyle = StyleSheet.flatten(bubble.props.style);
    expect(clipStyle.overflow).toBe('hidden');
    expect(clipStyle.justifyContent).toBe('flex-end');
    expect(clipStyle.maxHeight).toBe(textStyle.lineHeight * 3);
  });

  it('clears the words when the recording ends', async () => {
    const h = await setupChatScreen({ engine: 'llama', whisper: true });
    await h.setupWhisperModel('tiny.en');
    h.render();
    const whisper = h.boundary.whisper!;

    await h.tapMic();
    await h.rtl.waitFor(() => { expect(whisper.hasRealtimeSubscriber()).toBe(true); });
    whisper.emitRealtime({ isCapturing: true, text: 'find the water' });
    await h.rtl.waitFor(() => h.view!.getByTestId('live-guess'));
    whisper.emitRealtime({ isCapturing: false, text: 'find the water' });
    await h.settle(900);

    expect(h.view!.queryByTestId('live-guess')).toBeNull();
    expect(h.view!.queryByTestId('live-settled')).toBeNull();
  });
});
