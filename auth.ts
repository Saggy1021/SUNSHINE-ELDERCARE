import NextAuth from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import { PrismaAdapter } from "@auth/prisma-adapter"
import { db } from "@/lib/db"
import bcrypt from "bcryptjs"
import { cache } from "react"

// A fixed hash for timing attack mitigation (hash of 'dummy' with salt rounds = 10)
const DUMMY_HASH = "$2a$10$w8uQe0bY8R4uU9m4F9w/u.bM/zHwS0E5V1q7xH0O9A3zX1sXwO0cK";

const nextAuthResult = NextAuth({
  adapter: PrismaAdapter(db) as any,
  session: { strategy: "jwt" },
  trustHost: true,
  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        otp: { label: "OTP", type: "text" },
        authType: { label: "AuthType", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.email) {
          return null
        }

        const normalizedEmail = (credentials.email as string).toLowerCase().trim()
        const authType = (credentials.authType as string) || (credentials.otp ? 'otp' : 'password')

        if (authType === 'otp') {
          const rawOtp = (credentials.otp as string)?.trim()
          if (!rawOtp) {
            return null
          }

          const { RateLimitService } = await import('@/lib/services/rate-limit')

          // 1. IP-level rate limiting: prevents automated distributed brute-force without deleting user tokens
          try {
            await RateLimitService.checkLimit('AUTHENTICATION')
          } catch (ipError: any) {
            if (ipError?.name === 'RateLimitError') {
              throw new Error('Too many login attempts from your IP. Please try again later.')
            }
            console.warn('[auth] RateLimit check warning:', ipError?.message || ipError)
          }

          // 2. Email-level rate limiting: strictly limits verification attempts against this email
          try {
            await RateLimitService.checkLimit('OTP_VERIFICATION', normalizedEmail)
          } catch (e: any) {
            if (e?.name === 'RateLimitError') {
              // Delete active tokens on rate limit violation to prevent brute forcing of this token
              await db.verificationToken.deleteMany({
                where: { identifier: `login_${normalizedEmail}` }
              })
              throw new Error('Too many failed attempts. OTP invalidated. Please request a new one.')
            }
            console.warn('[auth] Email rate limit check warning:', e?.message || e)
          }

          const { verifyLoginOtpToken } = await import('@/lib/auth/tokens')
          const verifyResult = await verifyLoginOtpToken(normalizedEmail, rawOtp)
          if (!verifyResult.valid) {
            if (verifyResult.reason === 'EXPIRED') {
              throw new Error('OTP has expired. Please request a new code.')
            }
            return null
          }

          const user = await db.user.findUnique({
            where: { email: normalizedEmail }
          })

          // Strict explicit allowlist: Only ACTIVE users may authenticate.
          // Non-active accounts (PENDING_VERIFICATION, SUSPENDED, BLOCKED, INACTIVE) are strictly rejected.
          // Automatic activation of PENDING_VERIFICATION is forbidden; users must complete /verify.
          if (!user || user.status !== 'ACTIVE') {
            return null
          }

          return {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            sessionVersion: user.sessionVersion,
          }
        }

        // --- PASSWORD AUTHENTICATION (PRESERVED) ---
        if (!credentials?.password) {
          return null
        }
        
        try {
          const { RateLimitService } = await import('@/lib/services/rate-limit')
          await RateLimitService.checkLimit('AUTHENTICATION')
        } catch (e: any) {
          if (e.name === 'RateLimitError') {
            throw new Error('Too many login attempts. Please try again later.')
          }
        }

        const user = await db.user.findUnique({
          where: {
            email: normalizedEmail
          }
        })

        // Always hash to prevent timing attacks for account enumeration
        const isPasswordValid = await bcrypt.compare(
          credentials.password as string,
          user?.passwordHash || DUMMY_HASH
        )

        // Strict explicit allowlist: Only ACTIVE accounts with valid password hashes can log in
        if (!user || !user.passwordHash || user.status !== 'ACTIVE') {
          return null
        }

        if (!isPasswordValid) {
          return null
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          sessionVersion: user.sessionVersion,
        }
      }
    })
  ],
  callbacks: {
    async session({ session, token }) {
      if (token.sub && session.user && token.role) {
        session.user.id = token.sub
        session.user.role = token.role as string
      }
      return session
    },
    async jwt({ token, user }) {
      if (user) {
        // Initial sign-in: authorize() already verified active status and loaded role/sessionVersion
        token.role = user.role
        token.sessionVersion = (user as any).sessionVersion
        return token
      }

      // Authoritative DB lookup on subsequent requests to prevent stale roles and enforce password-reset invalidation
      if (token.sub) {
        const dbUser = await db.user.findUnique({
          where: { id: token.sub },
          select: { role: true, sessionVersion: true, status: true }
        })

        // Invalidate session if user deleted, non-ACTIVE (e.g., SUSPENDED, BLOCKED, INACTIVE), or sessionVersion incremented
        if (!dbUser || dbUser.status !== 'ACTIVE' || dbUser.sessionVersion !== token.sessionVersion) {
          // Returning an empty token effectively revokes the session
          return {} as any
        }

        // Sync with authoritative role
        token.role = dbUser.role
      }

      return token
    }
  },
  pages: {
    signIn: "/login",
  }
})

const uncachedAuth = nextAuthResult.auth;

/**
 * Request-scoped memoized session lookup.
 * React cache() eliminates duplicate database lookups in the jwt callback
 * when auth() is called multiple times across layouts, server components,
 * and server actions during a single HTTP request lifecycle.
 */
const cachedAuth = cache(async () => {
  return await uncachedAuth();
});

export const auth = ((...args: Parameters<typeof uncachedAuth>) => {
  if (args.length > 0) {
    return (uncachedAuth as any)(...args);
  }
  return cachedAuth();
}) as typeof uncachedAuth;

export const handlers = nextAuthResult.handlers;
export const signIn = nextAuthResult.signIn;
export const signOut = nextAuthResult.signOut;

