/**
 * Selecting several chats and deleting them together (rendered), on the Chats list and on a project's chats.
 *
 * A long press starts selecting, a tap adds or drops a chat (and does not open it), the header counts them and
 * offers All, Delete and close, Delete asks first, and Back leaves selecting without deleting. Confirming removes
 * the chats with their images and voice notes.
 *
 * Real ChatsListScreen, ProjectChatsScreen, stores and services. Device leaves only: the file system and the
 * diffusion module (nativeBoundary) and the hardware Back button.
 */
import { setupChatScreen } from '../../harness/chatHarness';

const mockNavigate = jest.fn();
const mockRoute = { params: { projectId: 'p1' } };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: (...a: unknown[]) => mockNavigate(...a), goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => mockRoute,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

jest.setTimeout(30000);

const MESSAGE = "Their messages, images and voice notes are removed. This can't be undone.";

async function seed(screenName: string) {
  const t = await setupChatScreen({ engine: 'llama' });
  // The test world loads its own react-native; the Back button is watched on that one.
  const back = jest.spyOn(require('react-native').BackHandler, 'addEventListener');
  const fs = t.boundary.fs!;
  const voice = (id: string) => `${fs.DocumentDirectoryPath}/recordings/${id}.wav`;
  ['a', 'b', 'c'].forEach((id) => fs.seedFile(voice(id), 100));
  t.boundary.diffusion.seedImage('img-a');
  t.boundary.diffusion.seedImage('img-b');
  const { useChatStore, useAppStore } = require('../../../src/stores');
  const now = new Date().toISOString();
  const projectId = screenName === 'ProjectChatsScreen' ? 'p1' : undefined;
  const chat = (id: string, title: string, content: string, offset: number) => ({
    id, title, modelId: 'm', projectId, createdAt: now,
    updatedAt: new Date(Date.parse(now) - offset).toISOString(),
    messages: [{ id: `${id}-m`, role: 'user', content, timestamp: 1, audioPath: voice(id) }],
  });
  useChatStore.setState({
    conversations: [
      chat('a', 'Camp stove', 'Which fuel burns cleanest?', 0),
      chat('b', 'First aid', 'How tight does a tourniquet go?', 1000),
      chat('c', 'River crossing', 'Unbuckle the hip belt first.', 2000),
    ],
    activeConversationId: null,
  });
  const image = (id: string, conversationId: string) => ({
    id, prompt: id, imagePath: `/generated_images/${id}.png`, width: 512, height: 512, steps: 8, seed: 1,
    modelId: 'sd', createdAt: now, conversationId,
  });
  useAppStore.setState({ generatedImages: [image('img-a', 'a'), image('img-b', 'b')] });
  const Screen = require(`../../../src/screens/${screenName}`)[screenName];
  const view = t.rtl.render(t.React.createElement(Screen, {}));
  const exists = (p: string) => (fs.module.exists as (p: string) => Promise<boolean>)(p);
  return { t, view, voice, exists, back };
}

describe.each([
  ['the Chats list', 'ChatsListScreen'],
  ['a project\'s chats', 'ProjectChatsScreen'],
])('deleting several chats on %s (rendered)', (_label, screenName) => {
  beforeEach(() => { mockNavigate.mockClear(); });

  it('long press selects, taps add, Delete asks and then removes the chats with their files', async () => {
    const { t, view, voice, exists } = await seed(screenName);
    const { fireEvent, waitFor } = t.rtl;

    fireEvent(view.getByText('Camp stove'), 'longPress');
    fireEvent.press(view.getByText('First aid'));
    expect(view.getByText('2 selected')).toBeTruthy();
    expect(view.getByText('All')).toBeTruthy();
    expect(view.getByLabelText('Delete selected')).toBeTruthy();
    expect(view.getByLabelText('Cancel selection')).toBeTruthy();
    expect(view.UNSAFE_getByProps({ name: 'trash-2' })).toBeTruthy();
    expect(view.UNSAFE_getByProps({ name: 'x' })).toBeTruthy();
    expect(view.getByPlaceholderText('Search chats')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(view.getByTestId("conversation-item-0").props.accessibilityState).toMatchObject({ selected: true });
    expect(view.getByTestId("conversation-item-2").props.accessibilityState).toMatchObject({ selected: false });

    fireEvent.press(view.getByLabelText('Delete selected'));
    expect(view.getByText('Delete 2 chats?')).toBeTruthy();
    expect(view.getByText(MESSAGE)).toBeTruthy();
    fireEvent.press(view.getByText('Delete'));

    await waitFor(() => { expect(view.queryByText('Camp stove')).toBeNull(); });
    expect(view.queryByText('First aid')).toBeNull();
    expect(view.getByText('River crossing')).toBeTruthy();
    expect(view.queryByText(/selected$/)).toBeNull();
    await waitFor(async () => { expect(await exists(voice('a'))).toBe(false); });
    await waitFor(async () => { expect(await t.boundary.diffusion.hasImage('img-a')).toBe(false); });
    expect(await exists(voice('b'))).toBe(false);
    expect(await t.boundary.diffusion.hasImage('img-b')).toBe(false);
    expect(await exists(voice('c'))).toBe(true);
    view.unmount();
  });

  it('asks about one chat, and Back or the close button leave selecting without deleting', async () => {
    const { t, view, back } = await seed(screenName);
    const { fireEvent, act } = t.rtl;

    fireEvent(view.getByText('Camp stove'), 'longPress');
    fireEvent.press(view.getByLabelText('Delete selected'));
    expect(view.getByText('Delete 1 chat?')).toBeTruthy();
    fireEvent.press(view.getByText('Cancel'));
    expect(view.getByText('1 selected')).toBeTruthy();

    const handlers = back.mock.calls.filter((c) => c[0] === 'hardwareBackPress').map((c) => c[1] as () => boolean);
    let handled = false;
    act(() => { handled = handlers[handlers.length - 1](); });
    expect(handled).toBe(true);
    expect(view.queryByText('1 selected')).toBeNull();
    expect(view.getByText('Camp stove')).toBeTruthy();

    fireEvent(view.getByText('First aid'), 'longPress');
    fireEvent.press(view.getByLabelText('Cancel selection'));
    expect(view.queryByText('1 selected')).toBeNull();
    expect(view.getByText('First aid')).toBeTruthy();
    fireEvent.press(view.getByText('First aid'));
    expect(mockNavigate).toHaveBeenCalledWith('Chat', { conversationId: 'b' });
    back.mockRestore();
    view.unmount();
  });

  it('All selects the chats the search shows, and Delete is off when none is ticked', async () => {
    const { t, view } = await seed(screenName);
    const { fireEvent } = t.rtl;

    fireEvent.changeText(view.getByPlaceholderText('Search chats'), 'ur');
    expect(view.queryByText('River crossing')).toBeNull();
    fireEvent(view.getByText('Camp stove'), 'longPress');
    fireEvent.press(view.getByText('All'));
    expect(view.getByText('2 selected')).toBeTruthy();
    fireEvent.press(view.getByText('Camp stove'));
    fireEvent.press(view.getByText('First aid'));
    expect(view.getByText('0 selected')).toBeTruthy();
    expect(view.getByLabelText('Delete selected').props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(view.getByLabelText('Cancel selection'));
    expect(view.queryByText(/selected$/)).toBeNull();
    view.unmount();
  });
});
