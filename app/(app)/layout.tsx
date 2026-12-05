import { requireUser } from "@/lib/auth/dal";
import { Sidebar } from "@/components/layout/sidebar";
import { HeaderBar } from "@/components/layout/header-bar";
import { RacketProvider } from "@/components/racket/racket-provider";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  return (
    <RacketProvider>
      <div className="flex min-h-screen flex-col md:h-screen md:flex-row">
        <Sidebar user={{ name: user.name, role: user.role }} />
        <div className="flex min-w-0 flex-1 flex-col md:h-screen">
          <HeaderBar />
          <main className="min-w-0 flex-1 overflow-y-auto p-4 md:p-8">
            <div className="mx-auto max-w-6xl">{children}</div>
          </main>
        </div>
      </div>
    </RacketProvider>
  );
}
