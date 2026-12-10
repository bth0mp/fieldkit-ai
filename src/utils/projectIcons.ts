/**
 * A project's icon: a Feather icon name, picked from PROJECT_ICONS in the project's edit screen. Older versions
 * saved a colour (a hex string) there, and the app never drew it; such a value, or none, shows the built-in
 * project's own icon (a guide library category's subject), or a folder.
 */
import { isLibraryProject, libraryProjectId } from '../features/library/libraryProjectId';

/** The icons a project can wear, in the order the picker shows them, each with what a screen reader says. */
export const PROJECT_ICONS = [
  ['folder', 'Folder'], ['message-circle', 'Speech bubble'], ['book-open', 'Book'], ['globe', 'Globe'],
  ['code', 'Code'], ['edit-3', 'Pen'], ['compass', 'Compass'], ['map', 'Map'],
  ['sun', 'Sun'], ['cloud', 'Cloud'], ['anchor', 'Anchor'], ['feather', 'Feather'],
  ['heart', 'Heart'], ['activity', 'Pulse'], ['life-buoy', 'Life buoy'], ['tool', 'Wrench'],
  ['home', 'House'], ['briefcase', 'Briefcase'], ['users', 'People'], ['coffee', 'Cup'],
  ['camera', 'Camera'], ['music', 'Music'], ['star', 'Star'], ['zap', 'Lightning'],
  ['droplet', 'Drop'], ['radio', 'Radio'], ['alert-triangle', 'Warning'],
] as const;

type ProjectIconName = (typeof PROJECT_ICONS)[number][0];

const DEFAULT_ICON: ProjectIconName = 'folder';
/** A chat outside any project. */
const NO_PROJECT_ICON = 'message-square';
/** A guide library category project with no icon of its own below. */
const LIBRARY_ICON: ProjectIconName = 'book-open';
/** The guide library's category projects, by category id (the catalogue's), each with an icon of its subject. */
const LIBRARY_CATEGORY: Record<string, ProjectIconName> = {
  building: 'home', disasters: 'alert-triangle', farming: 'sun', fieldcraft: 'life-buoy', food: 'coffee',
  mechanical: 'tool', medical: 'activity', navigation: 'map', power: 'zap', radio: 'radio', water: 'droplet',
};

/** The icons of the projects the app ships with, for installs that saved them with a colour. */
const BUILT_IN: Record<string, ProjectIconName> = {
  'default-assistant': 'message-circle',
  'spanish-learning': 'globe',
  'code-review': 'code',
  'writing-helper': 'edit-3',
};

const ICON_NAMES = new Set<string>(PROJECT_ICONS.map(([name]) => name));
const isIconName = (value: string | undefined): value is ProjectIconName => value !== undefined && ICON_NAMES.has(value);

/** The project's icon as the picker shows it chosen: always one of PROJECT_ICONS. */
export function iconOf(project: { id: string; icon?: string }): ProjectIconName {
  if (isIconName(project.icon)) return project.icon;
  if (isLibraryProject(project.id)) {
    const category = Object.keys(LIBRARY_CATEGORY).find(id => libraryProjectId(id) === project.id);
    return category ? LIBRARY_CATEGORY[category] : LIBRARY_ICON;
  }
  return BUILT_IN[project.id] ?? DEFAULT_ICON;
}

/** The icon to draw for a project, or for a chat with no project. */
export function projectIconName(project: { id: string; icon?: string } | null | undefined): string {
  return project ? iconOf(project) : NO_PROJECT_ICON;
}
