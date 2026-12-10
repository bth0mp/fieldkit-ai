/**
 * Project icons (rendered): a project wears an icon picked on its edit screen, in place of its first letter, on
 * the Projects list and in the chat's project picker. The projects the app ships with, saved by older versions
 * with a colour instead of an icon, show icons of their own; a chat with no project shows a speech bubble.
 *
 * Real screens (ProjectEditScreen, ProjectsScreen, ProjectSelectorSheet) and the real project store. Device leaves
 * only: installNativeBoundary, and the navigation mock, whose route is set here.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

let mockRoute: { params: Record<string, unknown> } = { params: {} };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
  useRoute: () => mockRoute,
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

function boot() {
  installNativeBoundary();
  const React = require('react');
  const rtl = requireRTL();
  const { useProjectStore } = require('../../../src/stores');
  const { ProjectEditScreen } = require('../../../src/screens/ProjectEditScreen');
  const { ProjectsScreen } = require('../../../src/screens/ProjectsScreen');
  const { ProjectSelectorSheet } = require('../../../src/components/ProjectSelectorSheet');
  return { React, rtl, useProjectStore, ProjectEditScreen, ProjectsScreen, ProjectSelectorSheet };
}

/** The Feather icon drawn inside `node`. */
const iconIn = (node: any): string => {
  const icons = node.findAll((n: any) => typeof n.props?.name === 'string' && n.props.size !== undefined);
  return icons[0].props.name;
};

describe('Project icons (rendered)', () => {
  it('a new project gets the icon picked on its form, shown in the Projects list instead of a letter', () => {
    const { React, rtl, useProjectStore, ProjectEditScreen, ProjectsScreen } = boot();
    mockRoute = { params: {} };
    const form = rtl.render(React.createElement(ProjectEditScreen, {}));
    // The folder is chosen until another icon is.
    expect(form.getByLabelText('Folder').props.accessibilityState).toEqual({ checked: true });
    rtl.fireEvent.changeText(form.getByPlaceholderText('e.g., Spanish Learning, Code Review'), 'Trail notes');
    rtl.fireEvent.changeText(form.getByPlaceholderText('Enter the instructions or context for the AI...'), 'You keep trail notes.');
    rtl.fireEvent.press(form.getByLabelText('Compass'));
    expect(form.getByLabelText('Compass').props.accessibilityState).toEqual({ checked: true });
    expect(form.getByLabelText('Folder').props.accessibilityState).toEqual({ checked: false });
    rtl.fireEvent.press(form.getByText('Save'));
    form.unmount();

    const project = useProjectStore.getState().projects.find((p: { name: string }) => p.name === 'Trail notes');
    const list = rtl.render(React.createElement(ProjectsScreen, {}));
    expect(iconIn(list.getByTestId(`project-icon-${project.id}`))).toBe('compass');
    // No first letter stands in for it.
    expect(rtl.within(list.getByTestId(`project-icon-${project.id}`)).queryByText('T')).not.toBeOnTheScreen();
  });

  it('editing a project shows its icon chosen and saves a new one', () => {
    const { React, rtl, useProjectStore, ProjectEditScreen, ProjectsScreen } = boot();
    const project = useProjectStore.getState().createProject({ name: 'Boat', description: '', systemPrompt: 'Sailing.', icon: 'anchor' });
    mockRoute = { params: { projectId: project.id } };
    const form = rtl.render(React.createElement(ProjectEditScreen, {}));
    expect(form.getByLabelText('Anchor').props.accessibilityState).toEqual({ checked: true });
    rtl.fireEvent.press(form.getByLabelText('Cloud'));
    rtl.fireEvent.press(form.getByText('Save'));
    form.unmount();

    const list = rtl.render(React.createElement(ProjectsScreen, {}));
    expect(iconIn(list.getByTestId(`project-icon-${project.id}`))).toBe('cloud');
  });

  it("built-in projects saved with a colour by an older version show their own icons, and a library project its subject's", () => {
    const { React, rtl, useProjectStore, ProjectsScreen, ProjectEditScreen } = boot();
    useProjectStore.getState().createProject({ id: 'library-water', name: 'Water', description: '', systemPrompt: 'x', icon: '#84CC16' });
    useProjectStore.getState().createProject({ id: 'library-medical', name: 'Medical', description: '', systemPrompt: 'x', icon: '#84CC16' });
    useProjectStore.getState().createProject({ id: 'library-somethingnew', name: 'New shelf', description: '', systemPrompt: 'x', icon: '#84CC16' });
    const list = rtl.render(React.createElement(ProjectsScreen, {}));
    expect(iconIn(list.getByTestId('project-icon-default-assistant'))).toBe('message-circle');
    expect(iconIn(list.getByTestId('project-icon-spanish-learning'))).toBe('globe');
    expect(iconIn(list.getByTestId('project-icon-code-review'))).toBe('code');
    expect(iconIn(list.getByTestId('project-icon-writing-helper'))).toBe('edit-3');
    expect(iconIn(list.getByTestId('project-icon-library-water'))).toBe('droplet');
    expect(iconIn(list.getByTestId('project-icon-library-medical'))).toBe('activity');
    // A category this version has no icon for gets a book.
    expect(iconIn(list.getByTestId('project-icon-library-somethingnew'))).toBe('book-open');
    list.unmount();

    // Its form shows that icon chosen, not the folder.
    mockRoute = { params: { projectId: 'spanish-learning' } };
    const form = rtl.render(React.createElement(ProjectEditScreen, {}));
    expect(form.getByLabelText('Globe').props.accessibilityState).toEqual({ checked: true });
  });

  it("the chat's project picker shows each project's icon, and a speech bubble for no project", () => {
    const { React, rtl, useProjectStore, ProjectSelectorSheet } = boot();
    const projects = useProjectStore.getState().projects;
    const sheet = rtl.render(React.createElement(ProjectSelectorSheet, {
      visible: true, onClose: () => {}, projects, activeProject: null, onSelectProject: () => {},
    }));
    const iconBeside = (title: string) => {
      let row = sheet.getByText(title).parent;
      while (row && !row.props.onPress && !row.props.onClick) row = row.parent;
      return iconIn(row);
    };
    expect(iconBeside('Default')).toBe('message-square');
    expect(iconBeside('Spanish Learning')).toBe('globe');
    expect(sheet.queryByText('D')).not.toBeOnTheScreen();
  });
});
