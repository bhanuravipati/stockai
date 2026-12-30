/** Who may do what. The super admin runs the product and is in no organization; an admin runs one; an operator works in one. */
export type Role = "admin" | "operator";

export interface Viewer {
  id: string;
  name: string;
  email: string;
  superAdmin: boolean;
  /** Null for a person on their own, and while their organization is paused. */
  member: { organizationId: string; organizationName: string; role: Role } | null;
  /** A member who switched to their own space for now. */
  personal?: boolean;
}

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", operator: "Operator" };

/** The one kind of person this viewer may invite to, or remove from, the organization. */
export function manages(viewer: Viewer | null, organizationId: string): Role | null {
  if (viewer?.superAdmin) return "admin";
  return viewer?.member?.role === "admin" && viewer.member.organizationId === organizationId ? "operator" : null;
}

export function roleName(viewer: Viewer): string {
  if (viewer.superAdmin) return "Super admin";
  return viewer.member ? ROLE_LABEL[viewer.member.role] : "Individual";
}

/** Where a member works now, for the menu. Null for those with one space only. */
export const spaceName = (viewer: Viewer): "personal" | "organization" | null => (viewer.member ? (viewer.personal ? "personal" : "organization") : null);

export const homeOf = (viewer: Viewer): string => (viewer.superAdmin ? "/admin" : viewer.member?.role === "admin" ? "/team" : "/screens");
