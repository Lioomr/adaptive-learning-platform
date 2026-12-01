/** Upload rights rule shared by every live upload form (D35: reference of at least 5 characters). */
export const RIGHTS_REFERENCE_MIN = 5;

export function rightsReady(confirmed: boolean, reference: string) {
  return confirmed && reference.trim().length >= RIGHTS_REFERENCE_MIN;
}
