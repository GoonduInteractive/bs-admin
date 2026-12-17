"use client";

import { CloudOff } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

/**
 * The dashboard's shell didn't load: its layout asks the API who's signed in
 * before anything shows, and `(dashboard)/error.tsx` can't catch its own
 * layout. Usually the API waking up or down. The same words as a page that
 * didn't load, full screen, since there's no sidebar to sit in.
 */
export default function RootError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="grid min-h-svh place-items-center bg-background p-4">
      <EmptyState
        icon={CloudOff}
        title="Couldn't load the admin"
        description="The server didn't answer properly. It may be waking up, which can take a minute. Try again; if it keeps failing, tell the backend team."
        action={
          <Button size="xl" onClick={() => retry()}>
            Try again
          </Button>
        }
      />
    </main>
  );
}
