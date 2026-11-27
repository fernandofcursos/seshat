import { AlertCircle } from "lucide-react";
import { GlassCard } from "@/components/vidro/glass";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center">
      <GlassCard className="mx-4 w-full max-w-md p-6">
        <div className="mb-4 flex gap-2">
          <AlertCircle className="h-8 w-8 text-destructive" />
          <h1 className="text-2xl font-bold">404 Page Not Found</h1>
        </div>

        <p className="mt-4 text-sm" style={{ color: "var(--vd-texto-suave)" }}>
          Did you forget to add the page to the router?
        </p>
      </GlassCard>
    </div>
  );
}
