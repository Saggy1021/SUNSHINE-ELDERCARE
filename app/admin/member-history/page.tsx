import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AuthorizationService } from "@/lib/services/authorization";
import {
  getMemberHistoryLedgerCore,
  searchMemberHistoryDirectoryCore,
} from "@/lib/services/member-history";
import { MemberHistoryClient } from "@/components/admin/member-history/MemberHistoryClient";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = {
  title: "Member History — Sunshine Eldercare Admin",
};

export default async function AdminMemberHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ mid?: string; memberId?: string; q?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin/member-history");
  }

  const isOwner = session.user.email === "info.sunshineeldercare@gmail.com";
  const canView =
    isOwner ||
    Boolean(
      (await AuthorizationService.can(
        session.user.id,
        "MEMBER_VIEW",
        session.user.email || undefined
      )) ||
        (await AuthorizationService.can(
          session.user.id,
          "MEMBER_MANAGE",
          session.user.email || undefined
        ))
    );

  if (!canView) {
    redirect("/admin");
  }

  const { mid, memberId, q } = await searchParams;
  const lookup = (mid || memberId || "").trim();

  const [initialDirectory, initialLedger] = await Promise.all([
    searchMemberHistoryDirectoryCore(
      { q: q || "", includeInactive: false, limit: 25 },
      db
    ),
    lookup
      ? getMemberHistoryLedgerCore({ memberIdOrMid: lookup, sortOrder: "asc" }, db)
      : Promise.resolve(null),
  ]);

  return (
    <MemberHistoryClient
      initialDirectory={initialDirectory}
      initialLedger={initialLedger}
      initialQueryParam={lookup || q || ""}
    />
  );
}
