import { redirect } from "next/navigation";
import { AlertCircle, LogOut } from "lucide-react";
import { db, eq, users } from "@athang/db";
import { MorningRouteShell } from "@/components/MorningRouteShell";
import { createCookieSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

async function signOutAction() {
  "use server";
  const supabase = await createCookieSupabaseClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export default async function OpsHomePage() {
  const supabase = await createCookieSupabaseClient();
  const {
    data: { user: authUser },
    error,
  } = await supabase.auth.getUser();

  if (error || !authUser) {
    redirect("/login");
  }

  const [dbUser] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      isActive: users.isActive,
    })
    .from(users)
    .where(eq(users.id, authUser.id))
    .limit(1);

  if (!dbUser || dbUser.role !== "admin" || !dbUser.isActive) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center px-5 py-8">
        <div className="w-full max-w-sm bg-card border border-border rounded-xl p-6 shadow-card">
          <div className="flex items-start gap-2.5 bg-missed-surface border border-missed/20 rounded-md p-3.5 mb-5">
            <AlertCircle
              className="w-5 h-5 text-missed shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <div>
              <h1 className="text-sm font-semibold text-missed">
                Owner/Admin access required
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                Signed in as {authUser.email}. Only authorized Athang Dairy Farm admins can view the morning route.
              </p>
            </div>
          </div>

          <form action={signOutAction}>
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-md border border-border bg-background text-foreground font-semibold text-sm flex items-center justify-center gap-2 hover:border-primary"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} />
              Sign Out
            </button>
          </form>
        </div>
      </main>
    );
  }

  return <MorningRouteShell ownerName={dbUser.name} />;
}
