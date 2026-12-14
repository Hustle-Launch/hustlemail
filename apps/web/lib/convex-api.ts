/**
 * Strongly typed Convex function references constructed via `makeFunctionReference`.
 * Keeps `apps/web` completely self-contained (zero out-of-root `../../convex/*` imports),
 * avoiding Next.js 16 Turbopack / Vercel Root Directory `apps/web` bundling failures and
 * cross-tsconfig typecheck coupling. Verified against `convex/*.ts` exports in `tests/convex.test.js`.
 */

import { makeFunctionReference } from "convex/server";
import type { DomainStatus } from "@/lib/domains";

export type MailboxType = "personal" | "shared" | "alias";
export type MailboxRole = "owner" | "member" | "readonly";

export interface SafeDomainRecord {
  _id: string;
  _creationTime?: number;
  name: string;
  ownerId: string;
  status: DomainStatus;
  dkimSelector: string;
  dkimPublicKey: string;
  spfRecord: string;
  dmarcRecord: string;
  config: {
    spamThreshold: number;
    largeFileStrategy: "store" | "bounce" | "byo";
    maxAttachmentSize: number;
    catchAllMailbox?: string;
  };
  createdAt: number;
  verifiedAt?: number;
}

export interface DashboardDomainItem extends SafeDomainRecord {
  mailboxCount: number;
  messagesThisWeek: number;
}

export interface DomainDnsRecords {
  mx: {
    type: "MX";
    host: string;
    value: string;
    priority: number;
    description: string;
  };
  spf: {
    type: "TXT";
    host: string;
    value: string;
    description: string;
  };
  dkim: {
    type: "TXT";
    host: string;
    value: string;
    pendingProvisioning: boolean;
    description: string;
  };
  dmarc: {
    type: "TXT";
    host: string;
    value: string;
    description: string;
  };
  webmail: {
    type: "CNAME";
    host: string;
    value: string;
    description: string;
  };
}

export interface MailboxSummary {
  _id: string;
  domainId: string;
  name: string;
  displayName?: string;
  type: MailboxType;
  forwardTo?: string[];
  createdAt: number;
}

export interface MailboxMemberSummary {
  _id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  createdAt: number;
  role: MailboxRole;
  isDomainOwner: boolean;
}

export interface DomainMailboxListItem extends MailboxSummary {
  domain: SafeDomainRecord;
  unreadCount: number;
  messagesThisWeek: number;
  members: MailboxMemberSummary[];
}

export interface DomainUserMailboxAccess {
  mailboxId: string;
  mailboxName: string;
  role: MailboxRole;
}

export interface DomainUserItem {
  _id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  createdAt: number;
  role: MailboxRole;
  isDomainOwner: boolean;
  mailboxes: string[];
  mailboxAccess: DomainUserMailboxAccess[];
}

export interface DomainInvitationItem {
  _id: string;
  domainId: string;
  mailboxId: string;
  mailboxName: string;
  email: string;
  role: "member" | "readonly";
  createdAt: number;
}

export interface MyInvitationItem {
  _id: string;
  domainId: string;
  domainName: string;
  mailboxId: string;
  mailboxName: string;
  email: string;
  role: "member" | "readonly";
  createdAt: number;
}

export interface DomainSetupState {
  domain: SafeDomainRecord;
  dnsRecords: DomainDnsRecords;
  mailboxes: MailboxSummary[];
}

export interface DomainVerificationCheck {
  type: string;
  host: string;
  expectedValue: string;
  actualValue?: string;
  status: "pass" | "fail" | "pending";
}

export interface DomainVerificationResponse {
  domain: string;
  verified: boolean;
  status: DomainStatus;
  checks: DomainVerificationCheck[];
  timestamp: string;
}

export const domainsListRef = makeFunctionReference<
  "query",
  { ownerId?: string; sinceDay?: string },
  DashboardDomainItem[]
>("domains:list");

export const domainsListBasicRef = makeFunctionReference<
  "query",
  Record<string, never>,
  SafeDomainRecord[]
>("domains:listBasic");

export const domainsCreateRef = makeFunctionReference<
  "mutation",
  { name: string; ownerId?: string },
  string
>("domains:create");

export const domainsUpdateConfigRef = makeFunctionReference<
  "mutation",
  {
    id: string;
    config: {
      spamThreshold?: number;
      largeFileStrategy?: "store" | "bounce" | "byo";
      maxAttachmentSize?: number;
      catchAllMailbox?: string;
    };
  },
  void
>("domains:updateConfig");

export const domainsGetSetupStateRef = makeFunctionReference<
  "query",
  { id: string },
  DomainSetupState | null
>("domains:getSetupState");

export const domainsRemoveRef = makeFunctionReference<
  "mutation",
  { id: string },
  void
>("domains:remove");

export const domainActionsVerifyRef = makeFunctionReference<
  "action",
  { id: string },
  DomainVerificationResponse
>("domainActions:verify");

export const mailboxesListByDomainRef = makeFunctionReference<
  "query",
  { domainId: string },
  MailboxSummary[]
>("mailboxes:listByDomain");

export const mailboxesCreateRef = makeFunctionReference<
  "mutation",
  {
    domainId: string;
    name: string;
    displayName?: string;
    type: MailboxType;
    forwardTo?: string[];
  },
  string
>("mailboxes:create");

export const mailboxesUpdateRef = makeFunctionReference<
  "mutation",
  {
    id: string;
    displayName?: string;
    type?: MailboxType;
    forwardTo?: string[];
  },
  void
>("mailboxes:update");

export const mailboxesRemoveRef = makeFunctionReference<
  "mutation",
  { id: string },
  void
>("mailboxes:remove");

export const mailboxesGrantAccessRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    userId: string;
    role: MailboxRole;
  },
  string
>("mailboxes:grantAccess");

export const mailboxesRevokeAccessRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    userId: string;
  },
  void
>("mailboxes:revokeAccess");

export const queriesListMailboxesRef = makeFunctionReference<
  "query",
  { domainId?: string; sinceDay?: string },
  DomainMailboxListItem[]
>("queries:listMailboxes");

export const queriesListUsersRef = makeFunctionReference<
  "query",
  { domainId: string },
  DomainUserItem[]
>("queries:listUsers");

export const queriesListDomainInvitationsRef = makeFunctionReference<
  "query",
  { domainId: string },
  DomainInvitationItem[]
>("queries:listDomainInvitations");

export const queriesListMyInvitationsRef = makeFunctionReference<
  "query",
  Record<string, never>,
  MyInvitationItem[]
>("queries:listMyInvitations");

export const mutationsInviteUserToMailboxRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    email: string;
    role: "member" | "readonly";
  },
  { success: boolean; invitationId: string; pending: boolean }
>("mutations:inviteUserToMailbox");

export const mutationsCancelMailboxInvitationRef = makeFunctionReference<
  "mutation",
  { invitationId: string },
  { success: boolean }
>("mutations:cancelMailboxInvitation");

export const mutationsAcceptMailboxInvitationRef = makeFunctionReference<
  "mutation",
  { invitationId: string },
  { success: boolean; mailboxId: string }
>("mutations:acceptMailboxInvitation");

export const mutationsRevokeDomainUserAccessRef = makeFunctionReference<
  "mutation",
  { domainId: string; userId: string },
  { removedCount: number; cancelledInvites: number }
>("mutations:revokeDomainUserAccess");
