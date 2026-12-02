/**
 * Developer credit shown in the site footer.
 * Edit these three lines to show your own identity on the project.
 */
export const DEVELOPER_NAME = "Abaami Emmanuel";
export const DEVELOPER_PROGRAMME = "Department of Computer Science and Technology";
export const DEVELOPER_INSTITUTION = "Cape Coast Technical University";

export function developerCredit(): string {
  return `Developed by ${DEVELOPER_NAME} · ${DEVELOPER_PROGRAMME}, ${DEVELOPER_INSTITUTION}`;
}