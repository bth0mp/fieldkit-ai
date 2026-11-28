/** What makes a project a library project: its id. Kept free of imports so core services can ask without a cycle. */
const LIBRARY_PROJECT_PREFIX = 'library-';

export const libraryProjectId = (categoryId: string) => `${LIBRARY_PROJECT_PREFIX}${categoryId}`;

export const isLibraryProject = (projectId: string | undefined): boolean => !!projectId?.startsWith(LIBRARY_PROJECT_PREFIX);
