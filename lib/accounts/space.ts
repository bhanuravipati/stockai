/**
 * Whose something is. Every report, run and added document belongs to one owner, and only that owner's space shows it.
 * `null` is the product's own: made on the command line, or before there were accounts. Only the super admin sees it.
 */
import path from "node:path";
import type { Viewer } from "./roles";

export type Owner = string | null;

export interface Space {
  owner: Owner;
  /** Who is at work in it. Null on the command line. */
  by: string | null;
}

export const COMMAND_LINE: Space = { owner: null, by: null };

export function spaceOf(viewer: Viewer): Space {
  if (viewer.superAdmin) return { owner: null, by: viewer.id };
  const owner = viewer.member && !viewer.personal ? orgOwner(viewer.member.organizationId) : `person-${viewer.id}`;
  return { owner, by: viewer.id };
}

export const orgOwner = (organizationId: string) => `org-${organizationId}`;
/** The organization's id, when the owner is one. */
export const organizationIn = (owner: Owner): string | null => (owner?.startsWith("org-") ? owner.slice(4) : null);

/** A folder for one owner's own files. The product's own stay where they always were, in `own`. */
export function ownerFolder(owner: Owner, own: string, kind: "research" | "picks", env: Record<string, string | undefined> = process.env): string {
  if (owner === null) return path.resolve(process.cwd(), own);
  if (!/^(person|org)-[A-Za-z0-9_-]{1,64}$/.test(owner)) throw new Error("Not an owner.");
  return path.resolve(process.cwd(), env.CUSTOMER_FILES_DIR || "customer_files", owner, kind);
}
