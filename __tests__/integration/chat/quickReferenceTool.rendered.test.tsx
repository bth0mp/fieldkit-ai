/**
 * quick_reference end to end: the user switches Quick Reference on in the real Tools screen and asks for a
 * signal; the model calls the tool, the REAL card search runs, and the chat's tool-result row shows an
 * "Open Distress signals" chip. Tapping the chip opens the card on the Quick reference screen.
 */
import { setupChatScreen } from '../../harness/chatHarness';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

describe('quick_reference in a chat', () => {
  it('shows an Open chip under the result, and tapping it opens the card', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    h.enableToolViaUI('quick_reference');
    h.render();

    await h.send('what is the mayday call?', {
      toolCalls: [{ name: 'quick_reference', arguments: { query: 'mayday' } }],
      content: 'Say Mayday three times, then who you are and where.',
    });

    const chip = await h.rtl.waitFor(() => h.view!.getByText('Open Distress signals'));
    h.rtl.fireEvent.press(chip);
    expect(mockNavigate).toHaveBeenCalledWith('QuickReference', { cardId: 'distress' });
  });
});
