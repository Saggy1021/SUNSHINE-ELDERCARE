'use client'

import { Search, ShieldCheck } from 'lucide-react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useTransition, useState, useEffect } from 'react'

export interface MemberDirectoryCustodianOption {
  id: string
  employeeId: string
  firstName: string
  lastName: string
  designation: string
}

interface MembersSearchProps {
  custodians?: MemberDirectoryCustodianOption[]
}

export function MembersSearch({ custodians = [] }: MembersSearchProps) {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const { replace } = useRouter()
  const [isPending, startTransition] = useTransition()

  const defaultQuery = searchParams.get('q')?.toString() || ''
  const selectedCustodian = searchParams.get('custodian')?.toString() || 'ALL'
  const [searchTerm, setSearchTerm] = useState(defaultQuery)

  useEffect(() => {
    const currentQuery = searchParams.get('q')?.toString() || ''
    if (searchTerm === currentQuery) return

    const delayDebounceFn = setTimeout(() => {
      startTransition(() => {
        const params = new URLSearchParams(searchParams)
        if (searchTerm) {
          params.set('q', searchTerm)
        } else {
          params.delete('q')
        }
        params.delete('p')
        const qs = params.toString()
        replace(qs ? `${pathname}?${qs}` : pathname)
      })
    }, 300)

    return () => clearTimeout(delayDebounceFn)
  }, [searchTerm, pathname, replace, searchParams])

  const handleCustodianChange = (nextVal: string) => {
    startTransition(() => {
      const params = new URLSearchParams(searchParams)
      if (nextVal && nextVal !== 'ALL') {
        params.set('custodian', nextVal)
      } else {
        params.delete('custodian')
      }
      params.delete('p')
      const qs = params.toString()
      replace(qs ? `${pathname}?${qs}` : pathname)
    })
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full">
      <div className="relative flex-1 max-w-md">
        <Search className={`absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 ${isPending ? 'text-[#B08A4A] animate-pulse' : 'text-slate-400'}`} />
        <input
          type="text"
          placeholder="Search by name, email, Member ID, or custodian..."
          className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#091329] focus:ring-1 focus:ring-[#091329] transition-all shadow-xs"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="relative sm:w-72">
        <ShieldCheck className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#B08A4A] pointer-events-none" />
        <select
          aria-label="Filter by Custodian"
          value={selectedCustodian}
          onChange={(e) => handleCustodianChange(e.target.value)}
          className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-[#091329] focus:ring-1 focus:ring-[#091329] transition-all shadow-xs"
        >
          <option value="ALL">All Custodians</option>
          <option value="UNASSIGNED">Unassigned Members Only</option>
          {custodians.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.firstName} {emp.lastName} ({emp.employeeId})
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
