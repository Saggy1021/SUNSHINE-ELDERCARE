import { getSalaryStructures } from "@/app/actions/payroll-salary"
import { SalariesClient } from "./SalariesClient"

export const metadata = {
  title: "Salary Structures — Admin Portal",
}

export default async function SalariesPage() {
  const data = await getSalaryStructures()

  return (
    <div className="space-y-6">
      <SalariesClient
        initialEmployees={data.employees}
        initialCounts={data.counts}
      />
    </div>
  )
}
