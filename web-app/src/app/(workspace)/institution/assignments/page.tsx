"use client";

import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { InstitutionWorkspace } from "@/components/institution/institution-workspace";

export default function InstitutionAssignmentsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      }
    >
      <InstitutionWorkspace section="assignments" />
    </Suspense>
  );
}
