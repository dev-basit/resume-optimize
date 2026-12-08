"use client";

import { Modal } from "@/components/ui/Modal";
import { FollowUpContactsPanel } from "@/components/jobHistory/FollowUpContactsPanel";

/**
 * Job History's follow-up details modal. The contact UI itself lives in
 * FollowUpContactsPanel (shared with the Follow-Up screen); this is just the
 * modal shell, so both places render the exact same rows and options.
 */
export function JobFollowUpModal({
  open,
  jobHistoryId,
  jobTitle,
  onClose,
}: {
  open: boolean;
  jobHistoryId: string | null;
  jobTitle: string;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} wide title={`Follow-up · ${jobTitle || "Untitled job"}`}>
      <FollowUpContactsPanel jobHistoryId={jobHistoryId} active={open} layout="tabs" />
    </Modal>
  );
}
