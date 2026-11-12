import { auth } from "@/auth";
import { db } from "@/lib/db";
import { CalendarDays, Clock, MapPin, FileText, CheckCircle2 } from "lucide-react";

export const metadata = { title: "My Schedule — Staff Portal" };

function formatISTDate(dateInput: Date | string, includeYear = false): string {
  try {
    const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return "—";
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      weekday: "short",
      month: "short",
      day: "numeric",
      ...(includeYear ? { year: "numeric" } : {}),
    }).format(d);
  } catch {
    return "—";
  }
}

function formatISTTime(dateInput: Date | string): string {
  try {
    const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return "—";
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(d);
  } catch {
    return "—";
  }
}

export default async function EmployeeSchedulePage() {
  const session = await auth();
  if (!session?.user?.id) return null;

  const employee = await db.employee.findUnique({
    where: { userId: session.user.id },
    select: {
      id: true,
      firstName: true,
      lastName: true,
    },
  });

  if (!employee) {
    return (
      <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-xs text-center">
        <p className="text-slate-500">Your employee profile is not fully set up. Contact administration.</p>
      </div>
    );
  }

  // Get assignments for this employee with selective projection (omitting passwordHash and credentials)
  const assignments = await db.visitAssignment.findMany({
    where: { employeeId: employee.id },
    select: {
      id: true,
      visit: {
        select: {
          id: true,
          status: true,
          scheduledStart: true,
          scheduledEnd: true,
          operationalNotes: true,
          careCase: {
            select: {
              id: true,
              elder: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  user: {
                    select: {
                      memberProfile: {
                        select: {
                          serviceAddress: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          assignments: {
            select: {
              id: true,
              employee: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: { visit: { scheduledStart: "asc" } },
  });

  const upcomingVisits = assignments.filter((a) => new Date(a.visit.scheduledEnd) > new Date()).map((a) => a.visit);
  const pastVisits = assignments.filter((a) => new Date(a.visit.scheduledEnd) <= new Date()).map((a) => a.visit);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b-2 border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/50 mb-1">
            <span>Staff</span>
            <span>/</span>
            <span className="text-primary font-bold">My Schedule</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-primary flex items-center gap-2">
            <CalendarDays className="h-6 w-6 text-gold" /> My Schedule
          </h1>
          <p className="text-sm text-foreground/60 mt-0.5">Upcoming care operations, eldercare visits, and daily assignments.</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b-2 border-primary/10">
            <h2 className="text-xs font-bold text-primary uppercase tracking-wider">Upcoming Operations</h2>
            <span className="text-xs text-foreground/60 font-mono font-bold">{upcomingVisits.length} scheduled</span>
          </div>
          {upcomingVisits.length === 0 ? (
            <div className="bg-card p-8 rounded-md border-2 border-primary/20 shadow-[2px_2px_0_#162850] text-center text-foreground/60 text-sm">
              <CalendarDays className="w-8 h-8 mx-auto mb-2 opacity-40 text-primary" />
              No upcoming operations assigned at this time.
            </div>
          ) : (
            upcomingVisits.map((visit) => {
              const elderName = visit.careCase?.elder
                ? `${visit.careCase.elder.firstName || ""} ${visit.careCase.elder.lastName || ""}`.trim()
                : "Elder";
              const serviceAddress = visit.careCase?.elder?.user?.memberProfile?.serviceAddress || "Address not provided";

              return (
                <div key={visit.id} className="bg-card p-5 rounded-md border-2 border-primary/20 shadow-[3px_3px_0_#162850] relative overflow-hidden transition-all duration-150 hover:-translate-y-0.5">
                  <div className="absolute top-0 left-0 w-1.5 h-full bg-gold"></div>
                  <div className="flex justify-between items-start mb-3 pl-2">
                    <div>
                      <h3 className="font-display font-bold text-primary text-base">
                        {elderName}
                      </h3>
                      <div className="flex items-center gap-1.5 text-xs text-foreground/65 mt-1 font-mono">
                        <Clock className="h-3.5 w-3.5 text-gold" />
                        {formatISTDate(visit.scheduledStart)} • {formatISTTime(visit.scheduledStart)} - {formatISTTime(visit.scheduledEnd)}
                      </div>
                    </div>
                    <span className="bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-xs text-xs font-bold font-mono">
                      {visit.status}
                    </span>
                  </div>

                  <div className="space-y-2 mt-4 text-xs bg-primary/5 p-3.5 rounded-md border border-primary/10">
                    <div className="flex gap-2">
                      <FileText className="h-4 w-4 text-gold shrink-0 mt-0.5" />
                      <span className="text-foreground/80 leading-relaxed">{visit.operationalNotes || "No specific instructions provided."}</span>
                    </div>
                    <div className="flex gap-2 pt-2 border-t border-primary/10 mt-2">
                      <MapPin className="h-4 w-4 text-gold shrink-0 mt-0.5" />
                      <span className="text-foreground/70">{serviceAddress}</span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-primary/10 flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold text-foreground/50 uppercase tracking-wider mr-1">Care Team:</span>
                    {visit.assignments?.map((a) => {
                      const empName = a.employee ? `${a.employee.firstName || ""} ${a.employee.lastName || ""}`.trim() : "Staff Member";
                      const isSelf = a.employee?.id === employee.id;
                      return (
                        <span
                          key={a.id}
                          className={`text-xs px-2.5 py-0.5 rounded-xs border font-medium ${
                            isSelf
                              ? "bg-primary text-primary-foreground border-primary font-bold"
                              : "bg-background text-foreground/70 border-primary/20"
                          }`}
                        >
                          {empName} {isSelf && " (You)"}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b-2 border-primary/10">
            <h2 className="text-xs font-bold text-primary uppercase tracking-wider">Past Operations</h2>
            <span className="text-xs text-foreground/60 font-mono font-bold">{pastVisits.length} recorded</span>
          </div>
          {pastVisits.length === 0 ? (
            <div className="bg-card p-8 rounded-md border-2 border-primary/20 shadow-[2px_2px_0_#162850] text-center text-foreground/60 text-sm">
              No past operations recorded.
            </div>
          ) : (
            pastVisits.slice(0, 5).map((visit) => {
              const elderName = visit.careCase?.elder
                ? `${visit.careCase.elder.firstName || ""} ${visit.careCase.elder.lastName || ""}`.trim()
                : "Elder";

              return (
                <div key={visit.id} className="bg-card p-4 rounded-md border-2 border-primary/15 shadow-[2px_2px_0_#162850] opacity-90 transition-all hover:opacity-100">
                  <div className="flex justify-between items-center">
                    <h3 className="font-semibold text-primary text-sm">
                      {elderName}
                    </h3>
                    <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-xs flex items-center gap-1 border border-emerald-300">
                      <CheckCircle2 className="h-3 w-3 text-emerald-700" /> {visit.status}
                    </span>
                  </div>
                  <div className="text-xs text-foreground/60 mt-1.5 flex items-center gap-1.5 font-mono">
                    <Clock className="h-3 w-3 text-gold" />
                    {formatISTDate(visit.scheduledStart, true)} • {formatISTTime(visit.scheduledStart)}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
