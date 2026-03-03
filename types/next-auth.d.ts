import NextAuth, { DefaultSession, DefaultUser } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name: string;
      email: string;
      role: "PRODUCT_OWNER" | "ADMIN" | "USER";
      organizationId: string | null;
      isSystemAdmin: boolean;
      imageQuota: number;
      organizationQuota: number;
    } & DefaultSession["user"];
  }

  interface User {
    id: string;
    role: "PRODUCT_OWNER" | "ADMIN" | "USER";
    organizationId: string | null;
    isSystemAdmin: boolean;
    imageQuota: number;
    organizationQuota: number;
  }

  interface JWT {
    id: string;
    name: string;
    email: string;
    role: "PRODUCT_OWNER" | "ADMIN" | "USER";
    organizationId: string | null;
    isSystemAdmin: boolean;
    imageQuota: number;
    organizationQuota: number;
  }
}