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
    // Preserve destination (e.g. /dashboard/renew from reminder links) across login
    const callback = `${nextUrl.pathname}${nextUrl.search}`
    const loginUrl = new URL("/login", nextUrl)
    if (callback && callback !== "/dashboard") {
      loginUrl.searchParams.set("callbackUrl", callback)
    }
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
})

// Only run Auth.js proxy on routes enforced here (/dashboard/*).
// Admin (/admin/*) and Employee (/employee/*) enforce auth in their own server layouts,
// avoiding redundant Proxy JWT DB lookups and login CSRF cookie interference.
export const config = {
  matcher: ['/dashboard/:path*'],
}
