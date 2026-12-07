/** Which channel a follow-up contact belongs to. */
export type FollowUpType = "LINKEDIN_MESSAGE" | "EMAIL";

/** LinkedIn connection state (LinkedIn contacts only). */
export type ConnectionStatus = "PENDING" | "ACCEPTED";

/** Whether a contact is a recruiter or an employee at the company. */
export type PersonJob = "RECRUITER" | "EMPLOYEE";

/** A single follow-up attempt against one contact (1..4), with the date sent. */
export interface FollowUpTrack {
  id: string;
  jobHistoryId: string;
  jobFollowUpId: string;
  followUpNumber: number;
  /** YYYY-MM-DD. */
  followUpDate: string;
  createdAt: string;
  updatedAt: string;
}

/** A LinkedIn or email contact attached to a job, with its follow-up attempts. */
export interface FollowUpContact {
  id: string;
  jobHistoryId: string;
  type: FollowUpType;
  /** Set for LinkedIn contacts; null for email contacts. */
  profileUrl: string | null;
  /** Set for email contacts; null for LinkedIn contacts. */
  email: string | null;
  /** Set for LinkedIn contacts; null for email contacts. */
  connectionStatus: ConnectionStatus | null;
  /** Recruiter or employee. */
  personJob: PersonJob;
  createdAt: string;
  updatedAt: string;
  /** Attempts ordered by number (1..4). */
  tracks: FollowUpTrack[];
}

/** The full payload the follow-up modal renders for one job. */
export interface JobFollowUpDetails {
  jobHistoryId: string;
  jobTitle: string;
  jobUrl: string;
  /** Master switch: when false, all contact/track writes are rejected. */
  followUp: boolean;
  /** Configured day intervals [FU1..FU4] used to schedule each attempt's next follow-up. */
  followUpIntervals: number[];
  contacts: FollowUpContact[];
}

/** Create/update payload for a contact (type is fixed at creation). */
export interface FollowUpContactInput {
  type: FollowUpType;
  profileUrl?: string | null;
  email?: string | null;
  connectionStatus?: ConnectionStatus | null;
  personJob?: PersonJob;
}
