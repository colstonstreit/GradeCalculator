import { setUpUsers } from "../routes/auth";
import { setUpCourses } from "../routes/courses";
import { setUpSessions } from "../sessions";

/** Creates the indexes every collection relies on (unique usernames and titles, session expiry). Run once after connecting. */
export async function setUpCollections(): Promise<void> {
  await Promise.all([setUpUsers(), setUpCourses(), setUpSessions()]);
}
