/**
 * Emergency strip on Home (rendered): First aid, Signals and Ask sit first on the page, and each opens its screen.
 * Real HomeScreen and stores; device leaves only (setupChatScreen) and the navigation mock.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

const makeNav = () => ({ navigate: jest.fn(), goBack: () => {}, setOptions: () => {}, addListener: () => () => {} });

describe('Home emergency strip (rendered)', () => {
  it('shows first on Home and opens First aid, the distress signals card and a new chat', async () => {
    const h = await setupChatScreen({ engine: 'llama', sqlite: true });
    const { HomeScreen } = require('../../../src/screens/HomeScreen');
    const nav = makeNav();
    const home = h.rtl.render(h.React.createElement(HomeScreen, { navigation: nav }));

    const order = home.getAllByTestId(/^(emergency-strip|home-card-|field-mode-)/).map(n => n.props.testID as string);
    expect(order[0]).toBe('emergency-strip');
    expect(home.getByTestId('emergency-first-aid')).toHaveTextContent('First aid');
    expect(home.getByTestId('emergency-signals')).toHaveTextContent('Signals');
    expect(home.getByTestId('emergency-ask')).toHaveTextContent('Ask');

    h.rtl.fireEvent.press(home.getByTestId('emergency-first-aid'));
    expect(nav.navigate).toHaveBeenLastCalledWith('FirstAid');
    h.rtl.fireEvent.press(home.getByTestId('emergency-signals'));
    expect(nav.navigate).toHaveBeenLastCalledWith('QuickReference', { cardId: 'distress' });
    h.rtl.fireEvent.press(home.getByTestId('emergency-ask'));
    expect(nav.navigate).toHaveBeenLastCalledWith('Chat', {});
  }, 30000);

  it('puts First aid first in the Field kit card', async () => {
    const h = await setupChatScreen({ engine: 'llama', sqlite: true });
    const { HomeScreen } = require('../../../src/screens/HomeScreen');
    const home = h.rtl.render(h.React.createElement(HomeScreen, { navigation: makeNav() }));
    const kit = h.rtl.within(home.getByTestId('home-card-fieldKit'));
    const ids = kit.getAllByTestId(/^home-kit-/).map(n => n.props.testID as string);
    expect(ids[0]).toBe('home-kit-first aid');
  }, 30000);
});
