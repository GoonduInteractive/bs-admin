"use client";

import { useEffect } from "react";
import { toast } from "sonner";

/**
 * Back from the bundle form: say it saved, once. The id makes a second call
 * (React runs effects twice in development) replace the toast, not add one.
 * The item table does the same for an item.
 */
export function SavedToast({ name }: { name: string | undefined }) {
  useEffect(() => {
    if (name) toast.success(`${name} saved`, { id: `saved:${name}` });
  }, [name]);
  return null;
}
