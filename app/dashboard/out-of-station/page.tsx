import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getMemberOutOfStationStateCore } from "@/lib/services/out-of-station";
import {
  OutOfStationClient,
  type SerializedMemberOosData,
} from "@/components/member/OutOfStationClient";

export const dynamic = "force-dynamic";

export default async function MemberOutOfStationPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/dashboard/out-of-station");
  }

  const state = await getMemberOutOfStationStateCore(session.user.id, db);
  const serialized: SerializedMemberOosData = JSON.parse(JSON.stringify(state));

  return <OutOfStationClient initialData={serialized} />;
}
