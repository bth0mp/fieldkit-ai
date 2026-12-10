/**
 * Deleting a chat deletes its voice notes and the copies of attachments the app made.
 *
 * Chat 1 holds a voice note, a document copied into the app, a photo that lives in the photo library, and a
 * document copy that chat 2 also uses. Swipe-delete chat 1 and confirm: the voice note and the private copy
 * go; the photo (not ours) and the shared copy stay, and chat 2 still shows.
 *
 * Real HomeScreen, stores and services. Fake only at the device boundary: the file system (nativeBoundary).
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

jest.setTimeout(30000);

const NAV = { navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} };

describe('deleting a chat deletes its files (rendered)', () => {
  it('removes the voice note and private attachment copies, keeps outside and shared files', async () => {
    const t = await setupChatScreen({ engine: 'llama' });
    const fs = t.boundary.fs!;
    const docs = fs.DocumentDirectoryPath;
    const exists = (p: string) => (fs.module.exists as (p: string) => Promise<boolean>)(p);
    const A = `${docs}/recordings/a.wav`;
    const B = `${docs}/attachments/x_b.pdf`;
    const C = '/storage/emulated/0/Pictures/c.jpg';
    const D = `${docs}/attachments/y_d.pdf`;
    [A, B, C, D].forEach((p) => fs.seedFile(p, 100));

    const { useChatStore } = require('../../../src/stores');
    const now = new Date().toISOString();
    const att = (id: string, type: string, uri: string) => ({ id, type, uri });
    useChatStore.setState({
      conversations: [
        {
          id: 'c1', title: 'Chat one', modelId: 'm', createdAt: now, updatedAt: now,
          messages: [
            { id: 'm1', role: 'user', content: 'hi', timestamp: 1, audioPath: A,
              attachments: [att('b', 'document', `file://${B}`), att('c', 'image', C), att('d', 'document', D)] },
          ],
        },
        {
          id: 'c2', title: 'Chat two', modelId: 'm', createdAt: now, updatedAt: now,
          messages: [{ id: 'm2', role: 'user', content: 'yo', timestamp: 2, attachments: [att('d2', 'document', D)] }],
        },
      ],
      activeConversationId: null,
    });

    const { HomeScreen } = require('../../../src/screens/HomeScreen');
    const home = t.rtl.render(t.React.createElement(HomeScreen, { navigation: NAV }));
    await t.rtl.waitFor(() => { expect(home.getByText('Chat one')).toBeTruthy(); });

    t.rtl.fireEvent.press(home.getAllByTestId('delete-conversation-button')[0]);
    t.rtl.fireEvent.press(home.getByText('Delete'));

    await t.rtl.waitFor(() => { expect(home.queryByText('Chat one')).not.toBeOnTheScreen(); });
    await t.rtl.waitFor(async () => { expect(await exists(A)).toBe(false); });
    expect(await exists(B)).toBe(false);
    expect(await exists(C)).toBe(true);
    expect(await exists(D)).toBe(true);
    expect(home.getByText('Chat two')).toBeTruthy();
    home.unmount();
  });
});
