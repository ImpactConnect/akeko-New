"use client";

import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { ParentWorkspace } from "@/components/parent/parent-workspace";

export default function ParentGuardrailsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      }
    >
      <ParentWorkspace section="guardrails" />
    </Suspense>
  );
}
