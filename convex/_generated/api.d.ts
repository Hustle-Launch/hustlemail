/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as attachments from "../attachments.js";
import type * as cleanup from "../cleanup.js";
import type * as crons from "../crons.js";
import type * as delivery from "../delivery.js";
import type * as dkimActions from "../dkimActions.js";
import type * as domainActions from "../domainActions.js";
import type * as domains from "../domains.js";
import type * as drafts from "../drafts.js";
import type * as http from "../http.js";
import type * as inbound from "../inbound.js";
import type * as labels from "../labels.js";
import type * as lib_attachments from "../lib/attachments.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_auth_config from "../lib/auth_config.js";
import type * as lib_cleanup from "../lib/cleanup.js";
import type * as lib_delivery from "../lib/delivery.js";
import type * as lib_dkim_node from "../lib/dkim_node.js";
import type * as lib_dkim_shared from "../lib/dkim_shared.js";
import type * as lib_dns_verify from "../lib/dns_verify.js";
import type * as lib_domains from "../lib/domains.js";
import type * as lib_drafts from "../lib/drafts.js";
import type * as lib_inbound from "../lib/inbound.js";
import type * as lib_invitations from "../lib/invitations.js";
import type * as lib_labels from "../lib/labels.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_mailboxes from "../lib/mailboxes.js";
import type * as lib_messages from "../lib/messages.js";
import type * as lib_outbound from "../lib/outbound.js";
import type * as lib_outbound_worker from "../lib/outbound_worker.js";
import type * as lib_pro_gate from "../lib/pro_gate.js";
import type * as lib_queries from "../lib/queries.js";
import type * as lib_resend_domains from "../lib/resend_domains.js";
import type * as lib_rules from "../lib/rules.js";
import type * as lib_sent_receipt from "../lib/sent_receipt.js";
import type * as lib_stats from "../lib/stats.js";
import type * as lib_svix from "../lib/svix.js";
import type * as mailboxes from "../mailboxes.js";
import type * as messages from "../messages.js";
import type * as mutations from "../mutations.js";
import type * as outbound from "../outbound.js";
import type * as outboundActions from "../outboundActions.js";
import type * as queries from "../queries.js";
import type * as rules from "../rules.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  attachments: typeof attachments;
  cleanup: typeof cleanup;
  crons: typeof crons;
  delivery: typeof delivery;
  dkimActions: typeof dkimActions;
  domainActions: typeof domainActions;
  domains: typeof domains;
  drafts: typeof drafts;
  http: typeof http;
  inbound: typeof inbound;
  labels: typeof labels;
  "lib/attachments": typeof lib_attachments;
  "lib/auth": typeof lib_auth;
  "lib/auth_config": typeof lib_auth_config;
  "lib/cleanup": typeof lib_cleanup;
  "lib/delivery": typeof lib_delivery;
  "lib/dkim_node": typeof lib_dkim_node;
  "lib/dkim_shared": typeof lib_dkim_shared;
  "lib/dns_verify": typeof lib_dns_verify;
  "lib/domains": typeof lib_domains;
  "lib/drafts": typeof lib_drafts;
  "lib/inbound": typeof lib_inbound;
  "lib/invitations": typeof lib_invitations;
  "lib/labels": typeof lib_labels;
  "lib/limits": typeof lib_limits;
  "lib/mailboxes": typeof lib_mailboxes;
  "lib/messages": typeof lib_messages;
  "lib/outbound": typeof lib_outbound;
  "lib/outbound_worker": typeof lib_outbound_worker;
  "lib/pro_gate": typeof lib_pro_gate;
  "lib/queries": typeof lib_queries;
  "lib/resend_domains": typeof lib_resend_domains;
  "lib/rules": typeof lib_rules;
  "lib/sent_receipt": typeof lib_sent_receipt;
  "lib/stats": typeof lib_stats;
  "lib/svix": typeof lib_svix;
  mailboxes: typeof mailboxes;
  messages: typeof messages;
  mutations: typeof mutations;
  outbound: typeof outbound;
  outboundActions: typeof outboundActions;
  queries: typeof queries;
  rules: typeof rules;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
