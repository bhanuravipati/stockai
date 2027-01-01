import { prisma } from "@/lib/db";
import { createAuth } from "./auth-config";

export const auth = createAuth(prisma);
