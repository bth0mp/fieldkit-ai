/**
 * RENDERED INTEGRATION — a send that is refused keeps what the user typed and attached.
 *
 * The composer used to clear the box before the chat decided whether to take the message, so a refused send
 * (here: a photo for a model whose vision file is gone) lost the text and the photo. Now the box clears only
 * when the send is taken up, and a refused one shows its reason.
 *
 * Real ChatScreen, composer, attach menu and generation actions. Faked ONLY at the device boundary.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

const TIMEOUT = { timeout: 4000 };

describe('a refused send (rendered)', () => {
  it('keeps the typed text and the photo, and says why', async () => {
    const h = await setupChatScreen({ engine: 'litert', platform: 'android', vision: true });
    h.render();
    await h.attachImageViaUI();
    await h.rtl.waitFor(() => expect(h.view!.getByTestId(/^attachment-image-/)).toBeTruthy(), TIMEOUT);
    // The model's vision file goes missing after the photo was attached.
    const models = h.useAppStore.getState().downloadedModels;
    h.useAppStore.setState({ downloadedModels: models.map((m: { id: string }) => ({ ...m, liteRTVision: false })) });

    await h.tapSend('what is this plant');

    await h.rtl.waitFor(() => expect(h.view!.queryByText('Vision Not Supported')).not.toBeNull(), TIMEOUT);
    expect(h.view!.getByTestId('chat-input').props.value).toBe('what is this plant');
    expect(h.view!.queryByTestId(/^attachment-image-/)).not.toBeNull();
    expect(h.useChatStore.getState().getConversationMessages(h.conversationId ?? '')).toHaveLength(0);
  }, 40000);

  it('clears the box when the send is taken up', async () => {
    const h = await setupChatScreen({ engine: 'llama' });
    h.render();
    await h.send('hello there', { text: 'Hi.' });
    await h.rtl.waitFor(() => expect(h.view!.queryByText(/Hi\./)).not.toBeNull(), TIMEOUT);
    expect(h.view!.getByTestId('chat-input').props.value).toBe('');
  }, 40000);
});
