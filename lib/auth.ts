import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import prisma from "@/lib/db";
import bcrypt from "bcryptjs";

type Role = "PRODUCT_OWNER" | "ADMIN" | "USER";

type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  organizationId: string | null;
  isSystemAdmin: boolean;
  imageQuota: number;
  organizationQuota: number;
};

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
    maxAge: 24 * 60 * 60,
  },

  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },

      async authorize(credentials): Promise<AuthUser | null> {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
          include: { organization: true },
        });

        if (!user) return null;

        const isValid = await bcrypt.compare(credentials.password, user.password);
        if (!isValid) return null;

        return {
          id: String(user.id),
          name: user.name ?? "",
          email: user.email,
          role: user.role as Role,
          organizationId: user.organizationId ?? null,
          isSystemAdmin: user.isSystemAdmin ?? false,
          imageQuota: user.imageQuota ?? 5,
          organizationQuota: user.organization?.imageQuota ?? 0,
        };
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as AuthUser;
        token.id = u.id;
        token.name = u.name;
        token.email = u.email;
        token.role = u.role;
        token.organizationId = u.organizationId;
        token.isSystemAdmin = u.isSystemAdmin;
        token.imageQuota = u.imageQuota;
        token.organizationQuota = u.organizationQuota;
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.name = token.name as string;
        session.user.email = token.email as string;
        session.user.role = token.role as Role;
        session.user.organizationId = (token.organizationId as string) ?? null;
        session.user.isSystemAdmin = (token.isSystemAdmin as boolean) ?? false;
        session.user.imageQuota = (token.imageQuota as number) ?? 5;
        session.user.organizationQuota = (token.organizationQuota as number) ?? 0;
      }
      return session;
    },
  },

  secret: process.env.NEXTAUTH_SECRET,
};