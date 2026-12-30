/** The address of a course's page. The matching route is in App.tsx. */
export function coursePagePath(id: string): string {
  return `/courses/${encodeURIComponent(id)}`;
}
