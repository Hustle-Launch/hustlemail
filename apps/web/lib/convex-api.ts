/**
 * Strongly typed Convex function references constructed via `makeFunctionReference`.
 * Keeps `apps/web` completely self-contained (zero out-of-root `../../convex/*` imports),
 * avoiding Next.js 16 Turbopack / Vercel Root Directory `apps/web` bundling failures and
 * cross-tsconfig typecheck coupling. Verified against `convex/*.ts` exports in `tests/convex.test.js`.
 */

import { makeFunctionReference } from "convex/server";
import type { DomainStatus } from "@/lib/domains";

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
  type: "personal" | "shared" | "alias";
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

export const domainsCreateRef = makeFunctionReference<
  "mutation",
  { name: string; ownerId?: string },
  string
>("domains:create");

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

export const mailboxesCreateRef = makeFunctionReference<
  "mutation",
  {
    domainId: string;
    name: string;
    displayName?: string;
    type: "personal" | "shared" | "alias";
    forwardTo?: string[];
  },
  string
>("mailboxes:create");
