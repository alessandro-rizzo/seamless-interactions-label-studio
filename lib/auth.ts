import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/db";

const sessionMaxAge = 60 * 60;

export function isLocalSignInEnabled() {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.LOCAL_DEV_SIGN_IN !== "1"
  ) {
    return false;
  }

  // Local sign-in must only create sessions in the local database.
  try {
    const { hostname } = new URL(process.env.DATABASE_URL ?? "");
    return ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  } catch {
    return false;
  }
}

export async function signInLocally() {
  "use server";

  if (!isLocalSignInEnabled()) redirect("/auth/signin");

  const user = await prisma.user.upsert({
    where: { email: "local-dev@example.invalid" },
    create: { email: "local-dev@example.invalid", name: "Local Developer" },
    update: { name: "Local Developer" },
    select: { id: true },
  });
  const sessionToken = randomUUID();
  const expires = new Date(Date.now() + sessionMaxAge * 1000);
  await prisma.session.create({
    data: { sessionToken, userId: user.id, expires },
  });

  const cookieStore = await cookies();
  cookieStore.set("authjs.session-token", sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires,
  });
  redirect("/");
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  session: {
    strategy: "database", // Use database sessions for security
    maxAge: sessionMaxAge,
  },
  pages: {
    signIn: "/auth/signin",
  },
  callbacks: {
    async signIn({ user }) {
      // Allowlist of authorized email addresses from environment variable
      // Format: comma-separated list (e.g., "email1@example.com,email2@example.com")
      const allowedEmailsEnv = process.env.ALLOWED_EMAILS || "";
      const allowedEmails = allowedEmailsEnv
        .split(",")
        .map((email) => email.trim())
        .filter((email) => email.length > 0);

      if (allowedEmails.length === 0) {
        console.warn(
          "ALLOWED_EMAILS environment variable is not set or empty. No users will be able to sign in.",
        );
        return false;
      }

      return user.email ? allowedEmails.includes(user.email) : false;
    },
    authorized: async ({ auth }) => {
      // Returns true if the user is authenticated
      return !!auth;
    },
  },
});
