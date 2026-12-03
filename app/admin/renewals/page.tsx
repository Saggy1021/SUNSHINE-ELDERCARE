import { getRenewalManagementDashboard } from "@/app/actions/admin";
import RenewalManagementDashboard from "@/components/yoga/admin/renewal-management-dashboard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function AdminRenewalsPage() {
  const data = await getRenewalManagementDashboard();

  return <RenewalManagementDashboard initialData={data} />;
}
