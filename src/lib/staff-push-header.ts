/**
 * Marks a web push sent to the commercial team (new sale / new lead). SAFE_MODE lets these
 * through: they only ever go to staff devices (admin, sdr, closer), never to students.
 */
export const STAFF_PUSH_HEADER = "x-mm-staff-push";
