import { cleanName } from '@/realtime/presence'

/** Where the join form remembers the first name, for this tab only (so a reload does not ask again). */
export const NAME_STORAGE_KEY = 'livestaff.studentName'

export const DEFAULT_STUDENT_NAME = 'Student'

/**
 * The name to show the teacher: the one in the link (`?name=`) first, then the one remembered from the join form,
 * then a plain "Student". Always tidied, because the link is something anyone can edit.
 */
export function resolveStudentName(fromLink: string | null, remembered: string | null): string {
  return cleanName(fromLink ?? '') || cleanName(remembered ?? '') || DEFAULT_STUDENT_NAME
}
