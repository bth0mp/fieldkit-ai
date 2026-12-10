/**
 * A project's icon: a Feather icon name, picked from PROJECT_ICONS in the project's edit screen. Older versions
 * saved a colour (a hex string) there, and the app never drew it; such a value, or none, shows the built-in
 * project's own icon, or a folder.
 */
import { isLibraryProject } from '../features/library/libraryProjectId';

/** The icons a project can wear, in the order the picker shows them, each with what a screen reader says. */
export const PROJECT_ICONS = [
  ['folder', 'Folder'], ['message-circle', 'Speech bubble'], ['book-open', 'Book'], ['globe', 'Globe'],
  ['code', 'Code'], ['edit-3', 'Pen'], ['compass', 'Compass'], ['map', 'Map'],
  ['sun', 'Sun'], ['cloud', 'Cloud'], ['anchor', 'Anchor'], ['feather', 'Feather'],
  ['heart', 'Heart'], ['activity', 'Pulse'], ['life-buoy', 'Life buoy'], ['tool', 'Wrench'],
  ['home', 'House'], ['briefcase', 'Briefcase'], ['users', 'People'], ['coffee', 'Cup'],
  ['camera', 'Camera'], ['music', 'Music'], ['star', 'Star'], ['zap', 'Lightning'],
] as const;

type ProjectIconName = (typeof PROJECT_ICONS)[number][0];

const DEFAULT_ICON: ProjectIconName = 'folder';
/** A chat outside any project. */
const NO_PROJECT_ICON = 'message-square';
/** The guide library's category projects all open a shelf of books. */
const LIBRARY_ICON: ProjectIconName = 'book-open';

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
  if (isLibraryProject(project.id)) return LIBRARY_ICON;
  return BUILT_IN[project.id] ?? DEFAULT_ICON;
}

/** The icon to draw for a project, or for a chat with no project. */
export function projectIconName(project: { id: string; icon?: string } | null | undefined): string {
  return project ? iconOf(project) : NO_PROJECT_ICON;
}
