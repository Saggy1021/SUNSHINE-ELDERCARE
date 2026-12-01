import { auth } from "@/auth"
import { NextResponse } from "next/server"

// Define protected routes (prefixes)
const protectedRoutes = ['/dashboard']

export default auth((req) => {
  const { nextUrl } = req
  const isAuthenticated = !!req.auth

  const isProtectedRoute = protectedRoutes.some((route) => 
    nextUrl.pathname.startsWith(route)
  )

  if (isProtectedRoute && !isAuthenticated) {
    // Redirect unauthenticated users to login
    return NextResponse.redirect(new URL("/login", nextUrl))
  }

  return NextResponse.next()
})

// Only run Auth.js proxy on routes enforced here (/dashboard/*).
// Admin (/admin/*) and Employee (/employee/*) enforce auth in their own server layouts,
// avoiding redundant Proxy JWT DB lookups and login CSRF cookie interference.
export const config = {
  matcher: ['/dashboard/:path*'],
}
