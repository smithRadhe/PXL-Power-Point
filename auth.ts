import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID!,
      clientSecret: process.env.AUTH_GOOGLE_SECRET!,
      authorization: { params: { prompt: "select_account", access_type: "offline" } }
    })
  ],
  session: { strategy: "database" },
  pages: { signIn: "/" },
  callbacks: {
    async signIn({ account, profile }) {
      // Google identity is persisted on the Auth.js Account row.
      // Do not reject users based on an unverified client-side email.
      if (account?.provider === "google" && profile && profile.email_verified === false) return false;
      return true;
    }
  },
  events: {
    async linkAccount({ user, account }) {
      if (account.provider === "google") {
        await prisma.user.update({ where: { id: user.id! }, data: { googleId: account.providerAccountId } });
      }
    }
  },
  trustHost: true
});
