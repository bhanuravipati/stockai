import { createHash, randomBytes } from "node:crypto";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { manages, type Role, type Viewer } from "./roles";

/** A problem to show to the person as it is written. */
export class Refused extends Error {}

const INVITE_DAYS = 7;
const REQUESTS_A_DAY = 100;
const NOT_VALID = "This invitation is no longer valid. Ask for a new one.";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const clean = (email: string) => email.trim().toLowerCase();

export async function viewerOf(prisma: PrismaClient, userId: string): Promise<Viewer | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { member: { include: { organization: true } } } });
  if (!user) return null;
  const { member } = user;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    superAdmin: user.superAdmin,
    member:
      member && !member.organization.pausedAt
        ? { organizationId: member.organizationId, organizationName: member.organization.name, role: member.role as Role }
        : null,
  };
}

function mustManage(viewer: Viewer | null, organizationId: string): Role {
  const role = manages(viewer, organizationId);
  if (!role) throw new Refused("You cannot change this organization.");
  return role;
}

function mustBeSuper(viewer: Viewer | null) {
  if (!viewer?.superAdmin) throw new Refused("Only the super admin can do this.");
}

/** Makes an invitation and returns its token, which is never saved and cannot be shown again. An older one for this email stops working. */
export async function invite(prisma: PrismaClient, viewer: Viewer | null, organizationId: string, address: string): Promise<string> {
  const role = mustManage(viewer, organizationId);
  const email = clean(address);
  if (await prisma.member.findFirst({ where: { organizationId, user: { email } } })) throw new Refused("This person is already in the organization.");
  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.invitation.updateMany({ where: { organizationId, email, closedAt: null }, data: { closedAt: new Date() } }),
    prisma.invitation.create({
      data: { organizationId, email, role, tokenHash: hash(token), expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) },
    }),
  ]);
  return token;
}

export async function createOrganization(prisma: PrismaClient, viewer: Viewer | null, name: string, adminEmail: string) {
  mustBeSuper(viewer);
  const { id } = await prisma.organization.create({ data: { name: name.trim() } });
  return { id, token: await invite(prisma, viewer, id, adminEmail) };
}

/** Pausing signs everyone out; until it is lifted they are only individuals. */
export async function setPaused(prisma: PrismaClient, viewer: Viewer | null, id: string, paused: boolean) {
  mustBeSuper(viewer);
  await prisma.organization.update({ where: { id }, data: { pausedAt: paused ? new Date() : null } });
  if (paused) await prisma.session.deleteMany({ where: { user: { member: { organizationId: id } } } });
}

const usable = () => ({ closedAt: null, expiresAt: { gt: new Date() }, organization: { pausedAt: null } });

export async function findInvitation(prisma: PrismaClient, token: string) {
  const found = await prisma.invitation.findFirst({ where: { tokenHash: hash(token), ...usable() }, include: { organization: true } });
  if (!found) return null;
  const hasAccount = !!(await prisma.user.findUnique({ where: { email: found.email }, select: { id: true } }));
  return { email: found.email, role: found.role as Role, organizationName: found.organization.name, hasAccount };
}

export async function acceptInvitation(prisma: PrismaClient, viewer: Viewer | null, token: string) {
  if (!viewer) throw new Refused("Sign in first.");
  if (viewer.superAdmin) throw new Refused("The super admin cannot join an organization.");
  try {
    await prisma.$transaction(async (tx) => {
      const found = await tx.invitation.findFirst({ where: { tokenHash: hash(token), ...usable() } });
      if (!found) throw new Refused(NOT_VALID);
      if (found.email !== clean(viewer.email)) throw new Refused("This invitation is for another email address.");
      if (await tx.member.findUnique({ where: { userId: viewer.id } })) throw new Refused("You already belong to an organization.");
      // Closing it is what decides between two people who open the link at once.
      const closed = await tx.invitation.updateMany({ where: { id: found.id, closedAt: null }, data: { closedAt: new Date() } });
      if (!closed.count) throw new Refused(NOT_VALID);
      await tx.member.create({ data: { organizationId: found.organizationId, userId: viewer.id, role: found.role } });
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") throw new Refused("You already belong to an organization.");
    throw error;
  }
}

export async function removeMember(prisma: PrismaClient, viewer: Viewer | null, id: string) {
  const member = await prisma.member.findUnique({ where: { id } });
  if (!member || mustManage(viewer, member.organizationId) !== member.role) throw new Refused("You cannot remove this person.");
  await prisma.member.delete({ where: { id } });
}

export async function cancelInvitation(prisma: PrismaClient, viewer: Viewer | null, id: string) {
  const found = await prisma.invitation.findUnique({ where: { id } });
  if (!found || mustManage(viewer, found.organizationId) !== found.role) throw new Refused("You cannot cancel this invitation.");
  await prisma.invitation.updateMany({ where: { id, closedAt: null }, data: { closedAt: new Date() } });
}

/** The people and open invitations of one organization, for those who run it. */
export async function team(prisma: PrismaClient, viewer: Viewer | null, organizationId: string) {
  mustManage(viewer, organizationId);
  const [members, invitations] = await Promise.all([
    prisma.member.findMany({
      where: { organizationId },
      orderBy: { createdAt: "asc" },
      select: { id: true, role: true, user: { select: { name: true, email: true } } },
    }),
    prisma.invitation.findMany({
      where: { organizationId, closedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "asc" },
      select: { id: true, role: true, email: true, expiresAt: true },
    }),
  ]);
  return { members, invitations };
}

export async function overview(prisma: PrismaClient, viewer: Viewer | null) {
  mustBeSuper(viewer);
  const [organizations, requests] = await Promise.all([
    prisma.organization.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { members: true } },
        members: { where: { role: "admin" }, select: { id: true, user: { select: { name: true, email: true } } } },
        invitations: { where: { role: "admin", closedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, email: true } },
      },
    }),
    prisma.accessRequest.findMany({ where: { handledAt: null }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  return { organizations, requests };
}

export async function requestAccess(prisma: PrismaClient, asked: { name: string; company: string; email: string; message: string }) {
  const email = clean(asked.email);
  if (await prisma.accessRequest.findFirst({ where: { email, handledAt: null } })) return; // said once is enough
  if ((await prisma.accessRequest.count({ where: { createdAt: { gt: new Date(Date.now() - 86_400_000) } } })) >= REQUESTS_A_DAY) {
    throw new Refused("We have too many requests today. Please try again tomorrow.");
  }
  await prisma.accessRequest.create({ data: { ...asked, email } });
}

export async function closeRequest(prisma: PrismaClient, viewer: Viewer | null, id: string) {
  mustBeSuper(viewer);
  await prisma.accessRequest.updateMany({ where: { id, handledAt: null }, data: { handledAt: new Date() } });
}
