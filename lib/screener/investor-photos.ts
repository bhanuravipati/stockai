/**
 * Photos of the investors behind the Towers. Only free ones, each with its credit.
 * A licence covers the photographer's right, not the person's own right to their face: ask a lawyer before the site goes public.
 */
/** Turns every photo and credit off; everybody then has initials. */
export const SHOW_PHOTOS = true;

export interface Photo { src: string; by: string; from: string; licence: string; terms: string }
const COMMONS = "https://commons.wikimedia.org/wiki/File:";
const PHOTOS: Record<string, Photo> = {
  graham: { src: "/investors/graham.jpg", by: "unknown photographer, 1950", from: `${COMMONS}Benjamin_Graham_(1894-1976)_portrait_on_23_March_1950.jpg`, licence: "public domain in the US", terms: "https://commons.wikimedia.org/wiki/Template:PD-US-not_renewed/en" },
  buffett: { src: "/investors/buffett.jpg", by: "Mark Hirschey", from: `${COMMONS}Warren_Buffett_KU_Visit.jpg`, licence: "CC BY-SA 2.0", terms: "https://creativecommons.org/licenses/by-sa/2.0" },
  neff: { src: "/investors/neff.jpg", by: "Bill Cramer/Wonderful Machine", from: `${COMMONS}John_neff_mutual_fund_manager.jpg`, licence: "CC BY-SA 4.0", terms: "https://creativecommons.org/licenses/by-sa/4.0" },
};
export const photoOf = (id: string): Photo | null => (SHOW_PHOTOS && Object.hasOwn(PHOTOS, id) ? PHOTOS[id] : null);
export const initialsOf = (name: string) => name.split(" ").map((part) => part[0]).join("").slice(0, 2);
