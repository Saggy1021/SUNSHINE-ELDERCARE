import { getEmployeeSalaryDetails } from "@/app/actions/payroll-salary"
import { SalaryDetailClient } from "./SalaryDetailClient"

export const metadata = {
  title: "Employee Compensation Details — Admin Portal",
}

export default async function EmployeeSalaryDetailPage({
  params,
}: {
  params: Promise<{ employeeId: string }>
}) {
  const { employeeId } = await params
  const data = await getEmployeeSalaryDetails(employeeId)

  return (
    <div className="space-y-6">
      <SalaryDetailClient data={data} />
    </div>
  )
}
