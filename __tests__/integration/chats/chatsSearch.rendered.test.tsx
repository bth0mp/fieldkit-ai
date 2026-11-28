/**
 * Searching chats (rendered): on the Chats list and on a project's chats, typing a word finds the chat whose
 * messages hold it, a word nothing holds says `No chats match`, and the clear button brings every chat back.
 *
 * Real ChatsListScreen, ProjectChatsScreen, stores. Device leaves only: what setupChatScreen installs.
 */
import { setupChatScreen } from '../../harness/chatHarness';

const mockRoute = { params: { projectId: 'p1' } };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => mockRoute,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

jest.setTimeout(30000);

const seed = (projectId?: string) => {
  const { useChatStore } = require('../../../src/stores');
  const now = new Date().toISOString();
  const chat = (id: string, title: string, content: string) => ({
    id, title, modelId: 'm', createdAt: now, updatedAt: now, projectId,
    messages: [{ id: `${id}-m`, role: 'user', content, timestamp: 1 }],
  });
  useChatStore.setState({
    conversations: [
      chat('c1', 'Camp stove', 'Which fuel burns cleanest?'),
      chat('c2', 'First aid', 'How tight does a tourniquet go?'),
      chat('c3', 'River crossing', 'Unbuckle the hip belt first.'),
    ],
    activeConversationId: null,
  });
};

describe.each([
  ['Chats list', 'ChatsListScreen'],
  ['a project\'s chats', 'ProjectChatsScreen'],
])('searching chats on %s (rendered)', (_label, screenName) => {
  it('finds a chat by its message text, says when none match, and clears', async () => {
    const t = await setupChatScreen({ engine: 'llama' });
    seed(screenName === 'ProjectChatsScreen' ? 'p1' : undefined);
    const Screen = require(`../../../src/screens/${screenName}`)[screenName];
    const view = t.rtl.render(t.React.createElement(Screen, {}));
    const field = () => view.getByPlaceholderText('Search chats');

    expect(view.getByText('Camp stove')).toBeTruthy();
    expect(view.getByText('First aid')).toBeTruthy();
    expect(view.getByText('River crossing')).toBeTruthy();
    expect(view.queryByLabelText('Clear search')).toBeNull();

    t.rtl.fireEvent.changeText(field(), 'tourniquet');
    expect(view.getByText('First aid')).toBeTruthy();
    expect(view.queryByText('Camp stove')).toBeNull();
    expect(view.queryByText('River crossing')).toBeNull();

    t.rtl.fireEvent.changeText(field(), 'zzz');
    expect(view.getByText('No chats match')).toBeTruthy();

    t.rtl.fireEvent.press(view.getByLabelText('Clear search'));
    expect(view.queryByText('No chats match')).toBeNull();
    expect(view.getByText('Camp stove')).toBeTruthy();
    expect(view.getByText('First aid')).toBeTruthy();
    expect(view.getByText('River crossing')).toBeTruthy();
    view.unmount();
  });
});
