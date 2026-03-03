// lib/db.ts
import { PrismaClient } from "@prisma/client";

const globalForPrisma = global as typeof globalThis & {
  prisma?: PrismaClient;
};

// Use a global variable so we don’t create multiple instances in dev
export const prisma =
  globalForPrisma.prisma ?? new PrismaClient({ log: ["query", "error"] });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export default prisma;