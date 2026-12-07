"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { DashboardSubmission, SubmissionStatus } from "@/lib/dashboard";
import {
  applyFields,
  applyStatus,
  getServerSnapshot,
  getSnapshot,
  load,
  subscribe,
} from "@/components/dashboard/submission-cache";

/**
 * Single source of dashboard submissions with status updates.
 * All dashboard pages share one cached fetch (stale-while-revalidate).
 */
export function useSubmissions() {
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, []);

  const refetch = useCallback(() => load({ force: true }), []);

  const updateStatus = useCallback(
    async (id: string, newStatus: SubmissionStatus) => {
      setUpdatingId(id);
      try {
        const res = await fetch("/api/dashboard", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, status: newStatus }),
        });
        const data = await res.json().catch(() => null);

        if (res.ok) {
          applyStatus(id, newStatus);
          if (newStatus === "ENROLLED" && data?.confirmationEmailSent === false) {
            alert(
              "Status saved, but the confirmation email could not be sent. Check the SMTP settings in .env."
            );
          }
        } else {
          alert(data?.error || "Failed to update status in database.");
        }
      } catch (err) {
        console.error("Failed to update status:", err);
        alert("Error updating status. Please verify database connection.");
      } finally {
        setUpdatingId(null);
      }
    },
    []
  );

  /** Save edited application details. Resolves true when the save succeeded. */
  const updateDetails = useCallback(
    async (id: string, fields: Record<string, unknown>) => {
      setUpdatingId(id);
      try {
        const res = await fetch("/api/dashboard", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, fields }),
        });
        const data = await res.json().catch(() => null);

        if (!res.ok) {
          alert(data?.error || "Failed to update the application details.");
          return false;
        }

        applyFields(
          id,
          (data?.submission ?? fields) as Partial<DashboardSubmission>
        );
        return true;
      } catch (err) {
        console.error("Failed to update application details:", err);
        alert("Error updating the application. Please verify the database connection.");
        return false;
      } finally {
        setUpdatingId(null);
      }
    },
    []
  );

  return {
    submissions: snapshot.submissions,
    loading: snapshot.status === "idle" || snapshot.status === "loading",
    error: snapshot.error,
    updatingId,
    refetch,
    updateStatus,
    updateDetails,
  };
}
