import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { dirname, join, resolve } from "path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config as proxyConfig } from "./proxy";
import sitemap from "./app/sitemap";
import {
  FREE_SIGNUP_HREF,
  GITHUB_REPO_URL,
  MANAGED_CONTACT_HREF,
  OUTBOUND_DELIVERY_NOTE_SHORT,
  PRICING_TIERS,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "./lib/pricing-tiers";
import {
  ALLOWED_ESTIMATOR_SHARE_PATHS,
  DEFAULT_ESTIMATOR_STATE,
  DEFAULT_PER_MAILBOX_RATE,
  ESTIMATOR_PRESETS,
  MAX_DOMAINS,
  MAX_ESTIMATOR_SEARCH_LENGTH,
  MAX_MAILBOXES,
  MAX_PER_MAILBOX_RATE,
  MIN_DOMAINS,
  MIN_MAILBOXES,
  MIN_PER_MAILBOX_RATE,
  buildMailboxEstimatorShareUrl,
  calculateMailboxEstimate,
  clampDomains,
  clampMailboxes,
  clampPerMailboxRateCents,
  formatMailboxEstimatorMarkdown,
  formatUsd,
  formatUsdPerMailbox,
  getEstimatorPreset,
  normalizeEstimatorSharePath,
  parseMailboxEstimatorSearchParams,
  resolveInitialEstimatorState,
} from "./lib/mailbox-estimator";
import {
  COMPARE_HUB_FAQS,
  COMPARE_HUB_META,
  COMPARE_PAGES,
  COMPARE_SLUGS,
  USE_CASES_HUB_FAQS,
  USE_CASES_HUB_META,
  USE_CASE_PAGES,
  USE_CASE_SLUGS,
  getComparePage,
  getUseCasePage,
} from "./lib/acquisition-pages";
import {
  DEFAULT_OG_IMAGE,
  SITE_URL,
  createDetailOgImages,
  createPageMetadata,
  createRouteOgImages,
  normalizeCanonicalPath,
} from "./lib/seo";
import {
  buildCollectionPageJsonLd,
  buildSoftwareApplicationJsonLd,
  buildTechArticleJsonLd,
  buildWebPageJsonLd,
  serializeJsonLd,
} from "./lib/json-ld";
import {
  OG_IMAGE_CACHE_CONTROL,
  OG_IMAGE_CONTENT_TYPE_OPTIONS,
} from "./lib/og-card";
import {
  DEFAULT_DOMAIN_READINESS_SHARE_STATE,
  ILLUSTRATIVE_DOMAIN,
  MAX_READINESS_SEARCH_LENGTH,
  MAX_READINESS_TOKEN_LENGTH,
  READINESS_ANCHOR_ID,
  READINESS_CANONICAL_PATH,
  READINESS_SHARE_ORIGIN,
  SETUP_MODES,
  SETUP_MODE_DEFINITIONS,
  buildDomainReadinessShareUrl,
  buildIllustrativeMailConfig,
  createInitialChecklistSelections,
  formatDomainReadinessMarkdown,
  getReadinessProgress,
  getSetupModeDefinition,
  normalizeDomainReadinessShareState,
  normalizeSetupMode,
  parseDomainReadinessSearchParams,
  resetChecklistMode,
  toggleChecklistStep,
} from "./lib/domain-readiness";
import {
  MailConfigSchema,
  defineMailConfig,
  getRouteRecipients,
  normalizeBox,
  parseMailConfig,
  parseSize,
  validateMailConfig,
} from "../../packages/config/src/index";
import {
  DEFAULT_PLAYGROUND_STATE,
  MAX_PLAYGROUND_SEARCH_LENGTH,
  MAX_PLAYGROUND_TOKEN_LENGTH,
  PLAYGROUND_ANCHOR_ID,
  PLAYGROUND_BOX_IDS,
  PLAYGROUND_CANONICAL_PATH,
  PLAYGROUND_CTAS,
  PLAYGROUND_DOMAIN,
  PLAYGROUND_LARGE_FILE_STRATEGIES,
  PLAYGROUND_PRESETS,
  PLAYGROUND_PRESET_IDS,
  PLAYGROUND_ROUTE_IDS,
  PLAYGROUND_SHARE_ORIGIN,
  PLAYGROUND_SPAM_PROVIDERS,
  PLAYGROUND_SPAM_THRESHOLDS,
  PLAYGROUND_STORAGE_PROVIDERS,
  buildPlaygroundMailConfigObject,
  buildPlaygroundShareUrl,
  buildRouteResolutionRows,
  createPlaygroundStateFromPreset,
  formatPlaygroundConfigMarkdown,
  formatPlaygroundMailConfigTs,
  getPlaygroundPreset,
  normalizePlaygroundBox,
  normalizePlaygroundState,
  parsePlaygroundSearchParams,
  resolvePlaygroundRouteRecipients,
  setPlaygroundCatchAll,
  setPlaygroundLargeFileStrategy,
  setPlaygroundSpamProvider,
  setPlaygroundSpamThreshold,
  setPlaygroundStorageProvider,
  togglePlaygroundBox,
  togglePlaygroundRoute,
  validatePlaygroundMailConfig,
} from "./lib/mail-config-playground";
import {
  DOCS_ANCHOR_LINKS,
  DOCS_BOTTOM_PRIMARY_CTAS,
  DOCS_BOTTOM_SECONDARY_LINKS,
  DOCS_FAQS,
  DOCS_HERO_CTAS,
  DOCS_OG_ALT,
  DOCS_OG_CARD,
  DOCS_PAGE_META,
  DOCS_SCHEMA_FIELDS,
} from "./lib/docs-content";
import {
  ALL_PROVIDER_ADVISORIES,
  DEFAULT_DNS_FORMATTER_SELECTION,
  DNS_DKIM_FORMATS,
  DNS_DMARC_PHASES,
  DNS_DOCS_ANCHOR_LINKS,
  DNS_DOCS_BOTTOM_PRIMARY_CTAS,
  DNS_DOCS_BOTTOM_SECONDARY_LINKS,
  DNS_DOCS_CANONICAL_PATH,
  DNS_DOCS_FAQS,
  DNS_DOCS_HERO_CTAS,
  DNS_DOCS_OG_ALT,
  DNS_DOCS_OG_CARD,
  DNS_DOCS_PAGE_META,
  DNS_DOMAIN_PRESETS,
  DNS_FALLBACK_SENDER_EMAIL,
  DNS_FORMATTER_ANCHOR_ID,
  DNS_FORMATTER_CTAS,
  DNS_ILLUSTRATIVE_DKIM_VALUE,
  DNS_MAX_SCHEDULED_DNS_RETRIES,
  DNS_MAX_SCHEDULED_RESEND_RETRIES,
  DNS_MIGRATION_INTRO,
  DNS_MIGRATION_STEPS,
  DNS_PROVIDER_IDS,
  DNS_PROVIDER_PLAYBOOKS,
  DNS_SHARE_ORIGIN,
  DNS_TROUBLESHOOTING_MATRIX,
  MAX_DNS_SEARCH_LENGTH,
  MAX_DNS_TOKEN_LENGTH,
  buildBindZoneSnippet,
  buildDmarcValue,
  buildDnsFormatterShareUrl,
  buildDnsRecordsForSelection,
  formatDnsFormatterMarkdown,
  formatFullDnsHost as formatPlaybookFullDnsHost,
  formatQuotedDnsTxtValue,
  getDnsProviderOption,
  getProviderAdvisory,
  getUtf8OctetLength,
  normalizeDnsDkimFormat,
  normalizeDnsDmarcPhase,
  normalizeDnsDomainPreset,
  normalizeDnsFormatterSelection,
  normalizeDnsProvider,
  parseDnsFormatterSearchParams,
  parseQuotedDnsTxtValue,
  splitDnsTxtOctets,
  stripDnsControlChars,
} from "./lib/dns-playbook";
import {
  DEFAULT_FALLBACK_SENDER_EMAIL,
  MAX_SCHEDULED_DNS_RETRIES,
  MAX_SCHEDULED_RESEND_RETRIES,
  formatFullDnsHost,
  formatZoneFileTxtValue,
  splitDnsTxtChunks,
} from "./lib/domains";
import {
  DEFAULT_SPAM_MODEL,
  DEFAULT_SPAM_THRESHOLD,
  DEFAULT_SIMULATOR_SELECTION,
  MAX_SPAM_ROUTING_SEARCH_LENGTH,
  MAX_SPAM_ROUTING_TOKEN_LENGTH,
  RUNTIME_ALLOWED_SKIPPED_REASONS,
  RUNTIME_DOWNGRADE_SAFE_CLEANUP_MUTATIONS,
  RUNTIME_LABEL_COLORS,
  RUNTIME_MAX_BULK_MESSAGE_BATCH,
  RUNTIME_MAX_DOMAIN_ATTACHMENT_BYTES,
  RUNTIME_MAX_INBOUND_ATTACHMENTS_SCANNED,
  RUNTIME_MAX_INBOUND_STORED_ATTACHMENTS,
  RUNTIME_MAX_LABEL_NAME_CHARS,
  RUNTIME_MAX_LABELS_PER_MAILBOX,
  RUNTIME_MAX_LABELS_PER_MESSAGE,
  RUNTIME_MAX_OUTBOUND_ATTACHMENTS,
  RUNTIME_MAX_PENDING_ATTACHMENTS_PER_MAILBOX,
  RUNTIME_MAX_RULE_CONDITION_CHARS,
  RUNTIME_MAX_RULE_LABELS_APPLIED_PER_MESSAGE,
  RUNTIME_MAX_RULE_NAME_CHARS,
  RUNTIME_MAX_RULES_EVALUATED_PER_MESSAGE,
  RUNTIME_MAX_RULES_PER_MAILBOX,
  RUNTIME_MAX_WEBHOOK_DOMAINS,
  RUNTIME_MAX_WEBHOOK_RECIPIENTS,
  RUNTIME_PRO_GATE_ACTIONS,
  RUNTIME_PRO_GATE_TTL_MINUTES,
  RUNTIME_SINGLE_ATTACHMENT_CAP_BYTES,
  RUNTIME_TOTAL_ATTACHMENT_CAP_BYTES,
  SIMULATOR_DOMAIN,
  SIMULATOR_LARGE_FILE_STRATEGIES,
  SIMULATOR_LIST_OVERRIDES,
  SIMULATOR_PRO_RULES,
  SIMULATOR_SCENARIOS,
  SIMULATOR_SCENARIO_IDS,
  SIMULATOR_SNIPPET_LINE_COUNT,
  SIMULATOR_SPAM_MODE_IDS,
  SIMULATOR_STORAGE_PROVIDERS,
  SPAM_ROUTING_ANCHOR_LINKS,
  SPAM_ROUTING_BOTTOM_PRIMARY_CTAS,
  SPAM_ROUTING_BOTTOM_SECONDARY_LINKS,
  SPAM_ROUTING_CANONICAL_PATH,
  SPAM_ROUTING_FAQS,
  SPAM_ROUTING_FREE_MONTHLY_USD,
  SPAM_ROUTING_HERO_CTAS,
  SPAM_ROUTING_MANAGED_PER_DOMAIN_MONTHLY_USD,
  SPAM_ROUTING_OG_ALT,
  SPAM_ROUTING_OG_CARD,
  SPAM_ROUTING_OUTBOUND_DELIVERY_NOTE_SHORT,
  SPAM_ROUTING_PAGE_META,
  SPAM_ROUTING_PRO_INCLUDED_DOMAINS,
  SPAM_ROUTING_PRO_MONTHLY_USD,
  SPAM_ROUTING_SHARE_ORIGIN,
  SPAM_ROUTING_SIMULATOR_ANCHOR_ID,
  SPAM_ROUTING_SIMULATOR_CTAS,
  buildSimulatorMailConfigObject,
  buildSpamRoutingShareUrl,
  evaluateSimulatorTrace,
  formatSimulatorMailConfigTs,
  formatSpamRoutingMarkdown,
  getSimulatorScenario,
  getSimulatorSpamMode,
  normalizeSimulatorLargeFileStrategy,
  normalizeSimulatorListOverride,
  normalizeSimulatorScenarioId,
  normalizeSimulatorSelection,
  normalizeSimulatorSpamMode,
  normalizeSimulatorStorageProvider,
  normalizeUnitInterval,
  parseConfigSizeBytes,
  parseSpamRoutingSearchParams,
  resolveSimulatorRouteRecipients,
} from "./lib/spam-routing-playbook";
import {
  DEFAULT_DELIVERABILITY_SELECTION,
  DELIVERABILITY_ANCHOR_LINKS,
  DELIVERABILITY_BOTTOM_PRIMARY_CTAS,
  DELIVERABILITY_BOTTOM_SECONDARY_LINKS,
  DELIVERABILITY_DOMAIN,
  DELIVERABILITY_DOMAIN_STATES,
  DELIVERABILITY_FALLBACK_DOMAIN,
  DELIVERABILITY_FALLBACK_EMAIL,
  DELIVERABILITY_FALLBACK_FROM,
  DELIVERABILITY_FAQS,
  DELIVERABILITY_FREE_MONTHLY_USD,
  DELIVERABILITY_HERO_CTAS,
  DELIVERABILITY_MANAGED_PER_DOMAIN_MONTHLY_USD,
  DELIVERABILITY_MODE_IDS,
  DELIVERABILITY_OG_ALT,
  DELIVERABILITY_OG_CARD,
  DELIVERABILITY_OUTBOUND_DELIVERY_NOTE_SHORT,
  DELIVERABILITY_PAGE_META,
  DELIVERABILITY_PLAN_IDS,
  DELIVERABILITY_PRO_INCLUDED_DOMAINS,
  DELIVERABILITY_PRO_MONTHLY_USD,
  DELIVERABILITY_SCENARIOS,
  DELIVERABILITY_SCENARIO_IDS,
  DELIVERABILITY_SHARE_ORIGIN,
  DELIVERABILITY_SIMULATOR_ANCHOR_ID,
  DELIVERABILITY_SIMULATOR_CTAS,
  DELIVERABILITY_TRACE_LINE_COUNT,
  MAX_DELIVERABILITY_SEARCH_LENGTH,
  MAX_DELIVERABILITY_TOKEN_LENGTH,
  RUNTIME_DNS_VERIFY_LEASE_MS,
  RUNTIME_HMAC_CLOCK_SKEW_MS,
  RUNTIME_HMAC_DOMAIN_LABELS,
  RUNTIME_MAX_ACTIVE_OUTBOUND_PER_MAILBOX,
  RUNTIME_MAX_BUFFERED_DELIVERY_EVENTS,
  RUNTIME_MAX_DAILY_RESEND_SYNCS_PER_OWNER,
  RUNTIME_MAX_DAILY_TEST_EMAILS_PER_OWNER,
  RUNTIME_MAX_MANUAL_RETRIES,
  RUNTIME_MAX_MESSAGE_BODY_BYTES,
  RUNTIME_MAX_OUTBOUND_ATTEMPTS,
  RUNTIME_MAX_OUTBOUND_BATCH_SIZE,
  RUNTIME_MAX_OUTBOUND_RECIPIENTS,
  RUNTIME_MAX_RESEND_DOMAIN_RESPONSE_BYTES,
  RUNTIME_MAX_RESEND_LIST_PAGES,
  RUNTIME_MAX_RESEND_RECORDS_STORED,
  RUNTIME_MAX_RESEND_TRANSITION_ENTRIES,
  RUNTIME_MAX_SCHEDULED_DNS_RETRIES,
  RUNTIME_MAX_SCHEDULED_RESEND_RETRIES,
  RUNTIME_OUTBOUND_BASE_DELAY_MS,
  RUNTIME_OUTBOUND_IDEMPOTENCY_WINDOW_MS,
  RUNTIME_OUTBOUND_LOCK_LEASE_MS,
  RUNTIME_OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS,
  RUNTIME_OUTBOUND_MAX_DELAY_MS,
  RUNTIME_OUTBOUND_MIN_RETRY_AFTER_MS,
  RUNTIME_OUTBOUND_TOKEN_TTL_MS,
  RUNTIME_PRO_GATE_TOKEN_TTL_MS,
  RUNTIME_RESEND_DELIVERY_EVENT_MAP,
  RUNTIME_RESEND_LIST_PAGE_LIMIT,
  RUNTIME_RESEND_PER_REQUEST_TIMEOUT_MS,
  RUNTIME_RESEND_REQUEST_TIMEOUT_MS,
  RUNTIME_RESEND_RETRY_AFTER_MAX_MS,
  RUNTIME_RESEND_RETRY_AFTER_MIN_MS,
  RUNTIME_RESEND_SYNC_COOLDOWN_MS,
  RUNTIME_RESEND_SYNC_DEADLINE_MS,
  RUNTIME_RESEND_VERIFY_DEADLINE_MS,
  RUNTIME_SENT_RECEIPT_TTL_MS,
  RUNTIME_SVIX_MAX_BODY_BYTES,
  RUNTIME_SVIX_TOLERANCE_SECONDS,
  RUNTIME_TEST_EMAIL_COOLDOWN_MS,
  RUNTIME_WORKER_ATTACHMENT_CONCURRENCY,
  buildDeliverabilityShareUrl,
  checkDeliverabilityFromAddressAllowed,
  evaluateDeliverabilityTrace,
  formatDeliverabilityMarkdown,
  formatDeliverabilityTraceOutput,
  getDeliverabilityDomainState,
  getDeliverabilityScenario,
  normalizeDeliverabilityDomainState,
  normalizeDeliverabilityModeId,
  normalizeDeliverabilityPlanId,
  normalizeDeliverabilityScenarioId,
  normalizeDeliverabilitySelection,
  parseDeliverabilitySearchParams,
} from "./lib/deliverability-playbook";
import {
  ALLOWED_SECURITY_SURFACE_EVENTS,
  ALLOWED_SECURITY_TELEMETRY_EVENTS,
  ALLOWED_SECURITY_TELEMETRY_SURFACES,
  DEFAULT_SECURITY_SELECTION,
  RUNTIME_ALLOWED_ATTACHMENT_MIME_COUNT,
  RUNTIME_BLOCKED_ATTACHMENT_EXTENSION_COUNT,
  RUNTIME_CLAIM_PENDING_EXTEND_MS,
  RUNTIME_DKIM_AUTH_TAG_BYTES,
  RUNTIME_DKIM_DERIVED_KEY_BYTES,
  RUNTIME_DKIM_ENVELOPE_VERSION,
  RUNTIME_DKIM_HKDF_INFO,
  RUNTIME_DKIM_IV_BYTES,
  RUNTIME_DKIM_KEY_BITS,
  RUNTIME_DKIM_SALT_BYTES,
  RUNTIME_EXTENSION_TO_SAFE_MIME_COUNT,
  RUNTIME_KEYGEN_RETRY_BASE_MS,
  RUNTIME_KEYGEN_RETRY_COOLDOWN_MS,
  RUNTIME_MAX_ACCESS_RECORDS,
  RUNTIME_MAX_ATTACHMENT_FILENAME_CHARS,
  RUNTIME_MAX_AUTH_HEADERS_BYTES,
  RUNTIME_MAX_DKIM_LABEL_LEN,
  RUNTIME_MAX_DKIM_SELECTOR_LEN,
  RUNTIME_MAX_DNS_FQDN_LEN,
  RUNTIME_MAX_DOMAINS,
  RUNTIME_MAX_DOMAIN_NAME_LEN,
  RUNTIME_MAX_INBOUND_STORED_ATTACHMENTS as SEC_MAX_INBOUND_STORED_ATTACHMENTS,
  RUNTIME_MAX_INVITATIONS_PER_DOMAIN,
  RUNTIME_MAX_KEYGEN_AUTO_ATTEMPTS,
  RUNTIME_MAX_MAILBOXES_PER_DOMAIN,
  RUNTIME_MAX_MEMBERS_PER_MAILBOX,
  RUNTIME_MAX_OUTBOUND_ATTACHMENTS as SEC_MAX_OUTBOUND_ATTACHMENTS,
  RUNTIME_MAX_PENDING_ATTACHMENTS_PER_MAILBOX as SEC_MAX_PENDING_ATTACHMENTS_PER_MAILBOX,
  RUNTIME_MAX_SELECTOR_COLLISION_TRIES,
  RUNTIME_MAX_SINGLE_ATTACHMENT_BYTES,
  RUNTIME_MAX_TOTAL_ATTACHMENT_BYTES,
  RUNTIME_PENDING_ATTACHMENT_TTL_MS,
  RUNTIME_PRO_GATE_ACTIONS as SEC_PRO_GATE_ACTIONS,
  RUNTIME_PRO_GATE_CLOCK_SKEW_MS,
  RUNTIME_PRO_GATE_DOMAIN_LABEL,
  RUNTIME_PRO_GATE_TOKEN_TTL_MS as SEC_PRO_GATE_TOKEN_TTL_MS,
  RUNTIME_PRO_GATE_VERSION,
  RUNTIME_ROTATION_PREPARE_COOLDOWN_MS,
  RUNTIME_STALE_KEYGEN_MS,
  RUNTIME_SVIX_MAX_ID_CHARS,
  RUNTIME_SVIX_MAX_SIGNATURE_CANDIDATES,
  RUNTIME_SVIX_MAX_SIGNATURE_CHARS,
  RUNTIME_SVIX_MAX_TIMESTAMP_CHARS,
  RUNTIME_SVIX_MAX_WEBHOOK_BODY_BYTES,
  RUNTIME_SVIX_TIMESTAMP_TOLERANCE_SECONDS,
  RUNTIME_UPLOAD_REGISTRATION_WINDOW_MS,
  SECURITY_ANALYTICS_CUSTOM_EVENT,
  SECURITY_ANCHOR_LINKS,
  SECURITY_BOTTOM_PRIMARY_CTAS,
  SECURITY_BOTTOM_SECONDARY_LINKS,
  SECURITY_DOMAIN_IDS,
  MAX_SECURITY_SEARCH_LENGTH,
  MAX_SECURITY_TOKEN_LENGTH,
  SECURITY_CANONICAL_PATH,
  SECURITY_FAQS,
  SECURITY_FREE_MONTHLY_USD,
  SECURITY_HERO_CTAS,
  SECURITY_INSPECTOR_ANCHOR_ID,
  SECURITY_INSPECTOR_CTAS,
  SECURITY_MANAGED_PER_DOMAIN_MONTHLY_USD,
  SECURITY_OG_ALT,
  SECURITY_OG_CARD,
  SECURITY_OUTBOUND_DELIVERY_NOTE_SHORT,
  SECURITY_PAGE_META,
  SECURITY_POSTURE_IDS,
  SECURITY_PRIMARY_DOMAIN,
  SECURITY_PRO_INCLUDED_DOMAINS,
  SECURITY_PRO_MONTHLY_USD,
  SECURITY_ROLE_IDS,
  SECURITY_SCENARIOS,
  SECURITY_SCENARIO_IDS,
  SECURITY_SHARE_ORIGIN,
  SECURITY_SUBDOMAIN,
  SECURITY_TRACE_LINE_COUNT,
  buildSecurityInspectorShareUrl,
  buildSecurityTelemetryAttributes,
  emitSecurityTelemetryEvent,
  evaluateSecurityInspection,
  formatSecurityInspectionMarkdown,
  formatSecurityTraceOutput,
  getSecurityDomainOption,
  getSecurityScenario,
  isAllowedSecuritySurfaceEvent,
  normalizeSecurityDomainId,
  normalizeSecurityPostureId,
  normalizeSecurityRoleId,
  normalizeSecurityScenarioId,
  normalizeSecuritySelection,
  parseSecurityInspectorSearchParams,
} from "./lib/security-playbook";
import {
  ALLOWED_CHECKLIST_ITEM_IDS,
  ALLOWED_SELF_HOSTING_SURFACE_EVENTS,
  DEFAULT_SELF_HOSTING_STATE,
  MAX_SELF_HOSTING_CHECKS_LENGTH,
  MAX_SELF_HOSTING_CHECKS_TOKENS,
  MAX_SELF_HOSTING_SEARCH_LENGTH,
  SELF_HOSTING_ANALYTICS_CUSTOM_EVENT,
  SELF_HOSTING_ANCHOR_LINKS,
  SELF_HOSTING_BOTTOM_PRIMARY_CTAS,
  SELF_HOSTING_BOTTOM_SECONDARY_LINKS,
  SELF_HOSTING_CANONICAL_PATH,
  SELF_HOSTING_CHECKLIST_ITEMS,
  SELF_HOSTING_CLI_ENV_VARS,
  SELF_HOSTING_CONVEX_ENV_VARS,
  SELF_HOSTING_FAQS,
  SELF_HOSTING_FREE_MONTHLY_USD,
  SELF_HOSTING_HERO_CTAS,
  SELF_HOSTING_MANAGED_PER_DOMAIN_MONTHLY_USD,
  SELF_HOSTING_MAX_DOMAINS,
  SELF_HOSTING_MAX_HOURLY_RATE_USD,
  SELF_HOSTING_MAX_INFRA_USD,
  SELF_HOSTING_MAX_MAILBOXES,
  SELF_HOSTING_MAX_OPS_HOURS,
  SELF_HOSTING_MIN_DOMAINS,
  SELF_HOSTING_MIN_HOURLY_RATE_USD,
  SELF_HOSTING_MIN_INFRA_USD,
  SELF_HOSTING_MIN_MAILBOXES,
  SELF_HOSTING_MIN_OPS_HOURS,
  SELF_HOSTING_OG_ALT,
  SELF_HOSTING_OG_CARD,
  SELF_HOSTING_PAGE_META,
  SELF_HOSTING_PLANNER_ANCHOR_ID,
  SELF_HOSTING_PRESETS,
  SELF_HOSTING_PRO_INCLUDED_DOMAINS,
  SELF_HOSTING_PRO_MONTHLY_USD,
  SELF_HOSTING_SHARE_ORIGIN,
  SELF_HOSTING_WEB_ENV_VARS,
  TOTAL_CHECKLIST_ITEMS,
  buildSelfHostingPlannerShareUrl,
  buildSelfHostingTelemetryAttributes,
  emitSelfHostingTelemetryEvent,
  evaluateSelfHostingPlan,
  formatSelfHostingChecklistMarkdown,
  formatSelfHostingUsd,
  getSelfHostingPreset,
  isAllowedSelfHostingSurfaceEvent,
  parseSelfHostingPlannerSearchParams,
} from "./lib/self-hosting-playbook";
import {
  ALLOWED_API_REF_SURFACE_EVENTS,
  API_CATEGORY_IDS,
  API_DOCS_ANCHOR_LINKS,
  API_DOCS_BOTTOM_PRIMARY_CTAS,
  API_DOCS_BOTTOM_SECONDARY_LINKS,
  API_DOCS_BUILDER_ANCHOR_ID,
  API_DOCS_CANONICAL_PATH,
  API_DOCS_FAQS,
  API_DOCS_HERO_CTAS,
  API_DOCS_OG_ALT,
  API_DOCS_OG_CARD,
  API_DOCS_PAGE_META,
  API_OUTPUT_TAB_IDS,
  API_REFERENCE_ENDPOINTS,
  API_REF_ANALYTICS_CUSTOM_EVENT,
  API_SHARE_ORIGIN,
  DEFAULT_API_BUILDER_STATE,
  DEFAULT_API_CATEGORY,
  DEFAULT_API_ENDPOINT_ID,
  DEFAULT_API_OUTPUT_TAB,
  DEFAULT_API_SCENARIO_ID,
  MAX_API_SEARCH_LENGTH,
  MAX_API_TOKEN_LENGTH,
  TOTAL_CONVEX_HTTP_ENDPOINTS,
  TOTAL_DOCUMENTED_ENDPOINTS,
  TOTAL_NEXTJS_API_ENDPOINTS,
  buildApiBuilderShareUrl,
  buildApiRefTelemetryAttributes,
  buildEndpointCurlCommand,
  emitApiRefTelemetryEvent,
  escapePosixSingleQuote,
  formatApiEndpointSpecMarkdown,
  formatEndpointPayloadJson,
  getApiCategoryCount,
  getApiEndpointById,
  getApiEndpointsByCategory,
  getApiScenario,
  isAllowedApiRefSurfaceEvent,
  normalizeApiBuilderState,
  normalizeApiCategory,
  normalizeApiOutputTab,
  parseApiBuilderSearchParams,
} from "./lib/api-reference-playbook";
import {
  ALLOWED_CLI_ENV_VAR_NAMES,
  ALLOWED_CLI_REF_SURFACE_EVENTS,
  CLI_BIN_ENTRY,
  CLI_BIN_NAME,
  CLI_DOCS_ANCHOR_LINKS,
  CLI_DOCS_BOTTOM_PRIMARY_CTAS,
  CLI_DOCS_BOTTOM_SECONDARY_LINKS,
  CLI_DOCS_BUILDER_ANCHOR_ID,
  CLI_DOCS_FAQS,
  CLI_DOCS_HERO_CTAS,
  CLI_DOCS_OG_ALT,
  CLI_DOCS_OG_CARD,
  CLI_DOCS_PAGE_META,
  CLI_OUTPUT_TAB_IDS,
  CLI_PACKAGE_NAME,
  CLI_PACKAGE_VERSION,
  CLI_REFERENCE_COMMANDS,
  CLI_REF_ANALYTICS_CUSTOM_EVENT,
  CLI_SHARE_ORIGIN,
  CLI_STAGE_IDS,
  CLI_VERIFIED_ENV_VARS,
  DEFAULT_CLI_BUILDER_STATE,
  DEFAULT_CLI_COMMAND_ID,
  DEFAULT_CLI_OUTPUT_TAB,
  DEFAULT_CLI_SCENARIO_ID,
  DEFAULT_CLI_STAGE,
  MAX_CLI_SEARCH_LENGTH,
  MAX_CLI_TOKEN_LENGTH,
  TOTAL_CLI_ENV_VARS,
  TOTAL_DOCUMENTED_CLI_COMMANDS,
  TOTAL_STUB_CLI_COMMANDS,
  TOTAL_WORKING_CLI_COMMANDS,
  buildCliBuilderShareUrl,
  buildCliCommandSnippet,
  buildCliRefTelemetryAttributes,
  emitCliRefTelemetryEvent,
  escapePosixSingleQuote as escapeCliPosixSingleQuote,
  formatCliCommandSpecMarkdown,
  formatCliMailConfigTs,
  getCliCommandById,
  getCliCommandsByStage,
  getCliMailConfigObject,
  getCliScenario,
  getCliStageCount,
  isAllowedCliRefSurfaceEvent,
  normalizeCliOutputTab,
  normalizeCliStage,
  parseCliBuilderSearchParams,
} from "./lib/cli-reference-playbook";
import {
  INTERACTIVE_MARKDOWN_TOOLS,
  INTERACTIVE_TOOLS_HUB_ANCHOR_ID,
} from "./lib/interactive-tools-catalog";
import { InteractiveToolsHub } from "./components/marketing/interactive-tools-hub";
import { AcquisitionArticle } from "./components/marketing/acquisition-article";
import nextConfig from "./next.config";
import robots from "./app/robots";
import * as homePageRoute from "./app/page";
import * as pricingPageRoute from "./app/pricing/page";
import * as docsPageRoute from "./app/docs/page";
import * as docsDnsPageRoute from "./app/docs/dns/page";
import * as docsSpamRoutingPageRoute from "./app/docs/spam-and-routing/page";
import * as docsDeliverabilityPageRoute from "./app/docs/deliverability/page";
import * as docsSecurityPageRoute from "./app/docs/security/page";
import * as docsSelfHostingPageRoute from "./app/docs/self-hosting/page";
import * as docsApiPageRoute from "./app/docs/api/page";
import * as docsCliPageRoute from "./app/docs/cli/page";
import * as compareHubRoute from "./app/compare/page";
import * as compareDetailRoute from "./app/compare/[slug]/page";
import * as useCasesHubRoute from "./app/use-cases/page";
import * as useCaseDetailRoute from "./app/use-cases/[slug]/page";
import * as demoPageRoute from "./app/demo/page";
import * as privacyPageRoute from "./app/privacy/page";
import * as termsPageRoute from "./app/terms/page";
import * as pricingOgRoute from "./app/pricing/opengraph-image";
import * as pricingTwitterRoute from "./app/pricing/twitter-image";
import * as docsOgRoute from "./app/docs/opengraph-image";
import * as docsTwitterRoute from "./app/docs/twitter-image";
import * as docsDnsOgRoute from "./app/docs/dns/opengraph-image";
import * as docsDnsTwitterRoute from "./app/docs/dns/twitter-image";
import * as docsSpamRoutingOgRoute from "./app/docs/spam-and-routing/opengraph-image";
import * as docsSpamRoutingTwitterRoute from "./app/docs/spam-and-routing/twitter-image";
import * as docsDeliverabilityOgRoute from "./app/docs/deliverability/opengraph-image";
import * as docsDeliverabilityTwitterRoute from "./app/docs/deliverability/twitter-image";
import * as docsSecurityOgRoute from "./app/docs/security/opengraph-image";
import * as docsSecurityTwitterRoute from "./app/docs/security/twitter-image";
import * as docsSelfHostingOgRoute from "./app/docs/self-hosting/opengraph-image";
import * as docsSelfHostingTwitterRoute from "./app/docs/self-hosting/twitter-image";
import * as docsApiOgRoute from "./app/docs/api/opengraph-image";
import * as docsApiTwitterRoute from "./app/docs/api/twitter-image";
import * as docsCliOgRoute from "./app/docs/cli/opengraph-image";
import * as docsCliTwitterRoute from "./app/docs/cli/twitter-image";
import * as compareOgRoute from "./app/compare/opengraph-image";
import * as compareTwitterRoute from "./app/compare/twitter-image";
import * as compareDetailOgRoute from "./app/compare/[slug]/opengraph-image";
import * as compareDetailTwitterRoute from "./app/compare/[slug]/twitter-image";
import * as useCasesOgRoute from "./app/use-cases/opengraph-image";
import * as useCasesTwitterRoute from "./app/use-cases/twitter-image";
import * as useCaseDetailOgRoute from "./app/use-cases/[slug]/opengraph-image";
import * as useCaseDetailTwitterRoute from "./app/use-cases/[slug]/twitter-image";
import * as demoOgRoute from "./app/demo/opengraph-image";
import * as demoTwitterRoute from "./app/demo/twitter-image";
import * as privacyOgRoute from "./app/privacy/opengraph-image";
import * as privacyTwitterRoute from "./app/privacy/twitter-image";
import * as termsOgRoute from "./app/terms/opengraph-image";
import * as termsTwitterRoute from "./app/terms/twitter-image";

const PNG_MAGIC_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function extractJsxSelfClosingTags(code, tagName) {
  const tags = [];
  const openRe = new RegExp(`<${tagName}\\b`, "gi");
  let match;
  while ((match = openRe.exec(code)) !== null) {
    let i = match.index + match[0].length;
    let braceDepth = 0;
    let quote = null;
    while (i < code.length) {
      const ch = code[i];
      if (quote) {
        if (ch === "\\" && i + 1 < code.length) {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        quote = ch;
        i += 1;
        continue;
      }
      if (ch === "{") {
        braceDepth += 1;
        i += 1;
        continue;
      }
      if (ch === "}") {
        braceDepth = Math.max(0, braceDepth - 1);
        i += 1;
        continue;
      }
      if (braceDepth === 0 && ch === ">") {
        tags.push(code.slice(match.index, i + 1));
        break;
      }
      i += 1;
    }
  }
  return tags;
}

async function expectNotFoundThrow(fn) {
  let caught;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeDefined();
  expect(String(caught?.digest ?? caught?.message ?? "")).toMatch(
    /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/
  );
}

const WEB_ROOT = import.meta.dir;

const ALLOWED_EXTERNAL_HTTPS_URLS = new Set([
  GITHUB_REPO_URL,
  "https://x.com/michaelh_rley",
  "https://x.com/hustlelaunch",
]);

function isSafeHref(href) {
  if (typeof href !== "string" || href.length === 0) return false;
  if (/[\u0000-\u001f\u007f\\]/.test(href)) return false;
  if (/^(?:javascript|data|vbscript):/i.test(href)) return false;
  if (href.startsWith("#")) return href.length > 1;
  if (href.startsWith("/")) {
    return !href.startsWith("//") && !href.split(/[?#]/, 1)[0].includes("//");
  }
  if (href.startsWith("mailto:")) {
    return (
      href === "mailto:support@hustlelaunch.com" ||
      href.startsWith("mailto:support@hustlelaunch.com?")
    );
  }
  if (href.startsWith("https://")) {
    return (
      ALLOWED_EXTERNAL_HTTPS_URLS.has(href) ||
      href === SITE_URL ||
      href.startsWith(`${SITE_URL}/`)
    );
  }
  return false;
}

describe("canonical pricing tiers module", () => {
  test("preserves exact settled pricing, quotas, CTAs, and deep immutability", () => {
    expect(Object.isFrozen(PRICING_TIERS)).toBe(true);
    expect(PRICING_TIERS.map((t) => t.id)).toEqual([
      "free",
      "pro",
      "managed",
      "self-hosted",
    ]);

    const free = getPricingTier("free");
    expect(free.price).toBe("$0");
    expect(free.monthlyPriceUsd).toBe(0);
    expect(free.href).toBe(FREE_SIGNUP_HREF);
    expect(free.canonicalOfferUrl).toBe(`${SITE_URL}/pricing#free`);
    expect(Object.isFrozen(free)).toBe(true);
    expect(Object.isFrozen(free.features)).toBe(true);

    const pro = getPricingTier("pro");
    expect(pro.price).toBe("$8");
    expect(pro.period).toBe("/month");
    expect(pro.monthlyPriceUsd).toBe(8);
    expect(pro.includedManagedDomains).toBe(1);
    expect(pro.href).toBe(PRO_SIGNUP_HREF);
    expect(pro.canonicalOfferUrl).toBe(`${SITE_URL}/pricing#pro`);
    expect(pro.features).toContain("1 managed domain included");
    expect(pro.features).toContain("Unlimited mailboxes, routes & rules");

    const managed = getPricingTier("managed");
    expect(managed.price).toBe("$80");
    expect(managed.period).toBe("/domain/month");
    expect(managed.monthlyPriceUsd).toBe(80);
    expect(managed.href).toBe(MANAGED_CONTACT_HREF);
    expect(managed.canonicalOfferUrl).toBe(`${SITE_URL}/pricing#managed`);
    expect(managed.features).toContain("1TB file bandwidth/mo");

    const oss = getPricingTier("self-hosted");
    expect(oss.price).toBe("Free");
    expect(oss.period).toBe("OSS");
    expect(oss.monthlyPriceUsd).toBe(0);
    expect(oss.href).toBe(GITHUB_REPO_URL);
    expect(oss.canonicalOfferUrl).toBe(GITHUB_REPO_URL);
    expect(oss.external).toBe(true);
  });
});

describe("unlimited-mailbox cost & plan estimator math", () => {
  test("evaluates all 3 presets accurately with expected tier and CTA routing", () => {
    expect(ESTIMATOR_PRESETS).toHaveLength(3);

    const solo = getEstimatorPreset("solo-founder");
    expect(solo).toBeDefined();
    const soloEst = calculateMailboxEstimate({
      domains: solo.domains,
      mailboxes: solo.mailboxes,
      mode: solo.mode,
    });
    expect(soloEst.recommendedTierId).toBe("pro");
    expect(soloEst.recommendedMonthly).toBe(8);
    expect(soloEst.recommendedAnnual).toBe(96);
    expect(soloEst.userPerSeatMonthly).toBe(36);
    expect(soloEst.monthlySavingsVsUserRate).toBe(28);
    expect(soloEst.annualSavingsVsUserRate).toBe(336);
    expect(soloEst.comparisonState).toBe("saves");
    expect(soloEst.primaryCta.href).toBe(PRO_SIGNUP_HREF);
    expect(soloEst.matchedPresetId).toBe("solo-founder");

    const team = getEstimatorPreset("growing-team");
    expect(team).toBeDefined();
    const teamEst = calculateMailboxEstimate({
      domains: team.domains,
      mailboxes: team.mailboxes,
      mode: team.mode,
    });
    expect(teamEst.recommendedTierId).toBe("pro");
    expect(teamEst.recommendedMonthly).toBe(8);
    expect(teamEst.effectiveCostPerMailbox).toBe(0.32);
    expect(teamEst.monthlySavingsVsUserRate).toBe(142);
    expect(teamEst.primaryCta.href).toBe(PRO_SIGNUP_HREF);
    expect(teamEst.matchedPresetId).toBe("growing-team");

    const agency = getEstimatorPreset("agency-multi-domain");
    expect(agency).toBeDefined();
    const agencyEst = calculateMailboxEstimate({
      domains: agency.domains,
      mailboxes: agency.mailboxes,
      mode: agency.mode,
    });
    expect(agencyEst.recommendedTierId).toBe("managed");
    expect(agencyEst.proMonthly).toBeNull();
    expect(agencyEst.recommendedMonthly).toBe(400);
    expect(agencyEst.managedMonthly).toBe(400);
    expect(agencyEst.userPerSeatMonthly).toBe(480);
    expect(agencyEst.monthlySavingsVsUserRate).toBe(80);
    expect(agencyEst.annualSavingsVsUserRate).toBe(960);
    expect(agencyEst.primaryCta.href).toBe(MANAGED_CONTACT_HREF);
    expect(agencyEst.secondaryCta.href).toBe(FREE_SIGNUP_HREF);
    expect(agencyEst.matchedPresetId).toBe("agency-multi-domain");

    // Prototype keys strictly rejected
    expect(getEstimatorPreset("__proto__")).toBeUndefined();
    expect(getEstimatorPreset("constructor")).toBeUndefined();
    expect(getEstimatorPreset("toString")).toBeUndefined();
  });

  test("handles BYO mode, negative-delta scenarios, exact-match, and $0 rate without negative savings", () => {
    const byo = calculateMailboxEstimate({
      domains: 5,
      mailboxes: 50,
      mode: "byo",
      perMailboxRate: 6,
    });
    expect(byo.recommendedTierId).toBe("free");
    expect(byo.recommendedMonthly).toBe(0);
    expect(byo.effectiveCostPerMailbox).toBe(0);
    expect(byo.monthlySavingsVsUserRate).toBe(300);
    expect(byo.primaryCta.href).toBe(FREE_SIGNUP_HREF);
    expect(byo.secondaryCta.href).toBe(MANAGED_CONTACT_HREF);

    const byoSingleDomain = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 6,
      mode: "byo",
      perMailboxRate: 6,
    });
    expect(byoSingleDomain.recommendedTierId).toBe("free");
    expect(byoSingleDomain.primaryCta.href).toBe(FREE_SIGNUP_HREF);
    expect(byoSingleDomain.secondaryCta.href).toBe(PRO_SIGNUP_HREF);

    // Negative delta: 1 domain / 1 mailbox at $6 ($8 Pro vs $6 user rate)
    const small = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 1,
      mode: "managed",
      perMailboxRate: 6,
    });
    expect(small.comparisonState).toBe("higher_than_rate");
    expect(small.monthlyDeltaVsUserRate).toBe(-2);
    expect(small.monthlySavingsVsUserRate).toBeNull();
    expect(small.annualSavingsVsUserRate).toBeNull();

    // Negative delta: 5 domains / 20 mailboxes at $6 ($400 Managed vs $120 user rate)
    const smallAgency = calculateMailboxEstimate({
      domains: 5,
      mailboxes: 20,
      mode: "managed",
      perMailboxRate: 6,
    });
    expect(smallAgency.comparisonState).toBe("higher_than_rate");
    expect(smallAgency.monthlyDeltaVsUserRate).toBe(-280);
    expect(smallAgency.monthlySavingsVsUserRate).toBeNull();

    // Exact match: 1 domain / 2 mailboxes at $4 ($8 Pro vs $8 user rate)
    const exact = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 2,
      mode: "managed",
      perMailboxRate: 4,
    });
    expect(exact.comparisonState).toBe("matches");
    expect(exact.monthlyDeltaVsUserRate).toBe(0);
    expect(exact.monthlySavingsVsUserRate).toBeNull();

    // $0 rate hides per-seat comparison cleanly
    const hidden = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 10,
      mode: "managed",
      perMailboxRate: 0,
    });
    expect(hidden.comparisonState).toBe("no_rate");
    expect(hidden.userPerSeatMonthly).toBeNull();
    expect(hidden.monthlyDeltaVsUserRate).toBeNull();
    expect(hidden.monthlySavingsVsUserRate).toBeNull();
  });

  test("clamps bounds safely, guards NaN/Infinity, and avoids IEEE-754 cent drift", () => {
    expect(clampDomains(undefined)).toBe(DEFAULT_ESTIMATOR_STATE.domains);
    expect(clampDomains(Number.NaN)).toBe(MIN_DOMAINS);
    expect(clampDomains(Number.POSITIVE_INFINITY)).toBe(MIN_DOMAINS);
    expect(clampDomains(Number.NEGATIVE_INFINITY)).toBe(MIN_DOMAINS);
    expect(clampDomains(-5)).toBe(MIN_DOMAINS);
    expect(clampDomains(999)).toBe(MAX_DOMAINS);
    expect(clampDomains(1.4)).toBe(1);
    expect(clampDomains(1.6)).toBe(2);

    expect(clampMailboxes(undefined)).toBe(DEFAULT_ESTIMATOR_STATE.mailboxes);
    expect(clampMailboxes(Number.NaN)).toBe(MIN_MAILBOXES);
    expect(clampMailboxes(Number.POSITIVE_INFINITY)).toBe(MIN_MAILBOXES);
    expect(clampMailboxes(0)).toBe(MIN_MAILBOXES);
    expect(clampMailboxes(500)).toBe(MAX_MAILBOXES);

    expect(clampPerMailboxRateCents(undefined)).toBe(
      DEFAULT_PER_MAILBOX_RATE * 100
    );
    expect(clampPerMailboxRateCents(Number.NaN)).toBe(0);
    expect(clampPerMailboxRateCents(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampPerMailboxRateCents(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(clampPerMailboxRateCents(-10)).toBe(MIN_PER_MAILBOX_RATE * 100);
    expect(clampPerMailboxRateCents(99)).toBe(MAX_PER_MAILBOX_RATE * 100);

    // 3 * 6.1 must equal exact 18.3 (no 18.299999999999997 drift)
    const centSafe = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 3,
      perMailboxRate: 6.1,
      mode: "managed",
    });
    expect(centSafe.userPerSeatMonthly).toBe(18.3);
    expect(centSafe.monthlySavingsVsUserRate).toBe(10.3);
    expect(Object.is(centSafe.recommendedMonthly, -0)).toBe(false);

    // Unknown hosting mode normalizes to managed
    const badMode = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 6,
      mode: "unexpected",
    });
    expect(badMode.mode).toBe("managed");

    expect(formatUsd(8)).toBe("$8");
    expect(formatUsd(18.3)).toBe("$18.30");
    expect(formatUsd(-0)).toBe("$0");
    expect(formatUsdPerMailbox(0.32)).toBe("$0.32");
  });
});

describe("estimator pure-client shareable deep-links and Markdown summary", () => {
  test("normalizeEstimatorSharePath enforces frozen closed allowlist and rejects traversal/external/query inputs", () => {
    expect(Object.isFrozen(ALLOWED_ESTIMATOR_SHARE_PATHS)).toBe(true);
    expect(ALLOWED_ESTIMATOR_SHARE_PATHS).toHaveLength(
      2 + COMPARE_SLUGS.length + USE_CASE_SLUGS.length
    );

    expect(normalizeEstimatorSharePath(undefined)).toBe("/pricing");
    expect(normalizeEstimatorSharePath("/")).toBe("/");
    expect(normalizeEstimatorSharePath("/pricing")).toBe("/pricing");
    expect(normalizeEstimatorSharePath("/pricing/")).toBe("/pricing");
    for (const slug of COMPARE_SLUGS) {
      expect(normalizeEstimatorSharePath(`/compare/${slug}`)).toBe(
        `/compare/${slug}`
      );
      expect(normalizeEstimatorSharePath(`/compare/${slug}/`)).toBe(
        `/compare/${slug}`
      );
    }
    for (const slug of USE_CASE_SLUGS) {
      expect(normalizeEstimatorSharePath(`/use-cases/${slug}`)).toBe(
        `/use-cases/${slug}`
      );
    }

    const unsafePaths = [
      "",
      "//",
      "//evil.com",
      "//evil.com/pricing",
      "https://evil.com/pricing",
      "javascript:alert(1)",
      "/compare/unknown-slug",
      "/compare/__proto__",
      "/use-cases/constructor",
      "/pricing?evil=1",
      "/pricing#other",
      "/pricing\\evil",
      "/../pricing",
      "/compare/../pricing",
      "/%2e%2e/pricing",
      "/sign-up",
      "/dashboard",
      "/pricing\r\nX-Injected: 1",
      " /pricing",
      `/${"a".repeat(300)}`,
    ];
    for (const bad of unsafePaths) {
      expect(normalizeEstimatorSharePath(bad)).toBe("/pricing");
    }
  });

  test("parseMailboxEstimatorSearchParams enforces closed allowlists, precedence, clamping, HPP rejection, and fail-closed defaults", () => {
    // Empty & default baseline
    expect(parseMailboxEstimatorSearchParams("")).toEqual({
      ...DEFAULT_ESTIMATOR_STATE,
      hasExplicitParams: false,
    });
    expect(parseMailboxEstimatorSearchParams("?")).toEqual({
      ...DEFAULT_ESTIMATOR_STATE,
      hasExplicitParams: false,
    });

    // Valid preset + explicit overrides
    const agencyOverride = parseMailboxEstimatorSearchParams(
      "?preset=agency-multi-domain&domains=4&mailboxes=25"
    );
    expect(agencyOverride).toEqual({
      domains: 4,
      mailboxes: 25,
      mode: "managed",
      perMailboxRate: 6,
      hasExplicitParams: true,
    });

    const teamByoRate = parseMailboxEstimatorSearchParams(
      "?preset=growing-team&mode=byo&rate=12.5"
    );
    expect(teamByoRate).toEqual({
      domains: 1,
      mailboxes: 25,
      mode: "byo",
      perMailboxRate: 12.5,
      hasExplicitParams: true,
    });

    // Explicit rate=0 MUST stay 0 (hides comparison), not fall back to default 6
    const zeroRate = parseMailboxEstimatorSearchParams("?rate=0");
    expect(zeroRate).toEqual({
      domains: 1,
      mailboxes: 6,
      mode: "managed",
      perMailboxRate: 0,
      hasExplicitParams: true,
    });
    expect(calculateMailboxEstimate(zeroRate).comparisonState).toBe("no_rate");

    // Invalid preset paired with valid override falls back to base preset then applies override
    expect(
      parseMailboxEstimatorSearchParams("?preset=invalid&domains=4", "growing-team")
    ).toEqual({
      domains: 4,
      mailboxes: 25,
      mode: "managed",
      perMailboxRate: 6,
      hasExplicitParams: true,
    });

    // Unsigned bounds clamping & cent rounding
    expect(
      parseMailboxEstimatorSearchParams(
        "?domains=0&mailboxes=500&rate=99.99"
      )
    ).toEqual({
      domains: MIN_DOMAINS,
      mailboxes: MAX_MAILBOXES,
      mode: "managed",
      perMailboxRate: MAX_PER_MAILBOX_RATE,
      hasExplicitParams: true,
    });
    expect(
      parseMailboxEstimatorSearchParams("?domains=999&mailboxes=0&rate=6.129")
    ).toEqual({
      domains: MAX_DOMAINS,
      mailboxes: MIN_MAILBOXES,
      mode: "managed",
      perMailboxRate: 6.13,
      hasExplicitParams: true,
    });

    // Duplicate keys (HPP) fail closed cleanly
    expect(
      parseMailboxEstimatorSearchParams("?domains=4&domains=99&mailboxes=10&mailboxes=20")
    ).toEqual({
      ...DEFAULT_ESTIMATOR_STATE,
      hasExplicitParams: false,
    });

    // Adversarial, prototype-pollution, negative, loose coercion, overlong & fragment inputs fail closed
    const adversarialQueries = [
      "?preset=__proto__&domains=-5&mailboxes=-1&mode=BYO&rate=-10",
      "?preset=constructor&domains=1.5&mailboxes=2.5&mode=evil&rate=Infinity",
      "?preset=toString&domains=4px&mailboxes=1e2&rate=0x10",
      "?domains=NaN&mailboxes=6.5abc&rate=NaN",
      "?__proto__=1&constructor=2&toString=3&hasOwnProperty=4",
      "?utm_source=newsletter&xss=<script>alert(1)</script>",
      "?domains=5#estimator",
      "?domains=5\r\n&mailboxes=10",
      "?domains=%20&mailboxes=%20&rate=%20",
      `?domains=4&pad=${"a".repeat(MAX_ESTIMATOR_SEARCH_LENGTH)}`,
    ];
    for (const bad of adversarialQueries) {
      const parsed = parseMailboxEstimatorSearchParams(bad, "agency-multi-domain");
      expect(parsed).toEqual({
        domains: 5,
        mailboxes: 80,
        mode: "managed",
        perMailboxRate: DEFAULT_PER_MAILBOX_RATE,
        hasExplicitParams: false,
      });
      // Zero arbitrary string echo
      expect(JSON.stringify(parsed)).not.toContain("<script>");
      expect(JSON.stringify(parsed)).not.toContain("__proto__");
      expect(JSON.stringify(parsed)).not.toContain("evil");
    }

    // Untrusted runtime defaultPresetId fails closed to DEFAULT_ESTIMATOR_STATE
    expect(resolveInitialEstimatorState("__proto__")).toEqual(
      DEFAULT_ESTIMATOR_STATE
    );
  });

  test("buildMailboxEstimatorShareUrl generates canonical, short, unconditionally round-trippable URLs", () => {
    // Default state on default-preset routes omits query string cleanly
    expect(buildMailboxEstimatorShareUrl(DEFAULT_ESTIMATOR_STATE)).toBe(
      `${SITE_URL}/pricing#estimator`
    );
    expect(buildMailboxEstimatorShareUrl(DEFAULT_ESTIMATOR_STATE, "/")).toBe(
      `${SITE_URL}/#estimator`
    );

    // Preset shorthand on /pricing
    expect(
      buildMailboxEstimatorShareUrl(
        { domains: 1, mailboxes: 25, mode: "managed", perMailboxRate: 6 },
        "/pricing"
      )
    ).toBe(`${SITE_URL}/pricing?preset=growing-team#estimator`);

    expect(
      buildMailboxEstimatorShareUrl(
        { domains: 5, mailboxes: 80, mode: "managed", perMailboxRate: 10 },
        "/pricing"
      )
    ).toBe(`${SITE_URL}/pricing?preset=agency-multi-domain&rate=10#estimator`);

    // Custom params omit defaults cleanly
    expect(
      buildMailboxEstimatorShareUrl(
        { domains: 4, mailboxes: 25, mode: "managed", perMailboxRate: 6 },
        "/pricing"
      )
    ).toBe(`${SITE_URL}/pricing?domains=4&mailboxes=25#estimator`);

    expect(
      buildMailboxEstimatorShareUrl(
        { domains: 1, mailboxes: 6, mode: "byo", perMailboxRate: 0 },
        "/pricing"
      )
    ).toBe(`${SITE_URL}/pricing?mode=byo&rate=0#estimator`);

    // Detail pages ALWAYS emit self-contained params so sharing solo-founder on an agency page
    // round-trips identically regardless of which defaultPresetId the page mounts with!
    const agencyDetailPath = "/use-cases/agency-multi-domain-email-ops";
    const soloOnAgencyUrl = buildMailboxEstimatorShareUrl(
      DEFAULT_ESTIMATOR_STATE,
      agencyDetailPath
    );
    expect(soloOnAgencyUrl).toBe(
      `${SITE_URL}${agencyDetailPath}?preset=solo-founder#estimator`
    );

    const roundTripCases = [
      DEFAULT_ESTIMATOR_STATE,
      { domains: 1, mailboxes: 25, mode: "managed", perMailboxRate: 6 },
      { domains: 5, mailboxes: 80, mode: "managed", perMailboxRate: 6 },
      { domains: 4, mailboxes: 25, mode: "managed", perMailboxRate: 6 },
      { domains: 1, mailboxes: 6, mode: "byo", perMailboxRate: 0 },
      { domains: 3, mailboxes: 12, mode: "byo", perMailboxRate: 7.5 },
    ];
    const basePaths = [
      "/",
      "/pricing",
      "/compare/self-hosted-oss-vs-managed-pro-email",
      "/compare/custom-domain-email-vs-gmail-aliases",
      "/compare/hustlemail-vs-cloudflare-email-routing",
      "/compare/hustlemail-vs-improvmx-forwarding",
      "/compare/hustlemail-vs-forwardemail",
      "/compare/hustlemail-vs-fastmail-for-teams",
      "/compare/hustlemail-vs-zoho-mail-for-teams",
      "/compare/hustlemail-vs-migadu-for-domains",
      "/compare/hustlemail-vs-mxroute-for-domains",
      "/compare/hustlemail-vs-purelymail-for-domains",
      "/compare/hustlemail-vs-mailgun-routes",
      "/compare/hustlemail-vs-postmark-inbound",
      "/compare/hustlemail-vs-sendgrid-inbound-parse",
      "/compare/hustlemail-vs-aws-ses-inbound",
      "/compare/hustlemail-vs-amazon-workmail",
      "/compare/hustlemail-vs-rackspace-email",
      "/compare/hustlemail-vs-namecheap-private-email",
      "/compare/hustlemail-vs-titan-email",
      "/compare/hustlemail-vs-ionos-mail",
      "/use-cases/saas-transactional-and-team-domain-email",
      "/use-cases/consultants-and-fractional-executives",
      "/use-cases/ecommerce-and-local-business-domain-email",
      "/use-cases/open-source-maintainers-and-dev-communities",
      "/use-cases/bootstrapped-saas-and-micro-acquisitions",
      "/use-cases/ai-agent-and-automation-inboxes",
      "/use-cases/dev-agencies-and-client-handovers",
      "/use-cases/startup-domain-email-migration",
      "/use-cases/security-and-compliance-domain-email",
      "/use-cases/incident-response-and-oncall-alert-inboxes",
      "/use-cases/customer-onboarding-and-lifecycle-email-ops",
      "/use-cases/b2b-sales-and-partner-inbox-ops",
      "/use-cases/recruiting-and-hiring-inbox-ops",
      "/use-cases/legal-and-finance-ops-inbox-routing",
      "/use-cases/property-management-and-real-estate-team-inboxes",
      "/use-cases/logistics-and-supply-chain-ops-inboxes",
      "/use-cases/nonprofit-and-community-org-domain-inboxes",
      "/use-cases/events-and-hospitality-venue-inboxes",
      "/use-cases/education-and-training-academy-domain-inboxes",
      agencyDetailPath,
    ];
    for (const basePath of basePaths) {
      for (const scenario of roundTripCases) {
        const built = buildMailboxEstimatorShareUrl(scenario, basePath);
        const parsedUrl = new URL(built);
        expect(parsedUrl.origin).toBe(SITE_URL);
        expect(parsedUrl.pathname).toBe(basePath);
        expect(parsedUrl.hash).toBe("#estimator");

        // Round-trips identically with NO defaultPresetId AND with EVERY possible presetId
        const isDefaultPath = basePath === "/" || basePath === "/pricing";
        const presetsToTest = isDefaultPath
          ? [undefined, "solo-founder"]
          : [undefined, "solo-founder", "growing-team", "agency-multi-domain"];
        for (const presetId of presetsToTest) {
          const decoded = parseMailboxEstimatorSearchParams(
            parsedUrl.search,
            presetId
          );
          expect({
            domains: decoded.domains,
            mailboxes: decoded.mailboxes,
            mode: decoded.mode,
            perMailboxRate: decoded.perMailboxRate,
          }).toEqual(scenario);
        }
      }
    }

    // Disallowed basePath fails closed to /pricing#estimator
    expect(
      buildMailboxEstimatorShareUrl(DEFAULT_ESTIMATOR_STATE, "//evil.com/p")
    ).toBe(`${SITE_URL}/pricing#estimator`);
    expect(
      buildMailboxEstimatorShareUrl(
        { domains: 4, mailboxes: 25, mode: "managed", perMailboxRate: 6 },
        "/compare/unknown-slug"
      )
    ).toBe(`${SITE_URL}/pricing?domains=4&mailboxes=25#estimator`);
  });

  test("formatMailboxEstimatorMarkdown derives settled pricing cleanly, preserves mailto CTA, and blocks shareUrl injection", () => {
    const proEst = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 25,
      mode: "managed",
      perMailboxRate: 6,
    });
    const proUrl = buildMailboxEstimatorShareUrl(
      proEst,
      "/use-cases/saas-transactional-and-team-domain-email"
    );
    const proMd = formatMailboxEstimatorMarkdown(proEst, proUrl);
    expect(proMd).toContain("# HustleMail Flat-Rate Mailbox Cost Estimate");
    expect(proMd).toContain("$8/mo");
    expect(proMd).toContain("$0/mo + direct provider usage");
    expect(proMd).toContain("$80/domain/month");
    expect(proMd).toContain("Saves $142/mo ($1,704/yr)");
    expect(proMd).toContain(`[Open estimate in HustleMail](${proUrl})`);
    expect(proMd).toContain(`[Start Pro ($8/mo)](${SITE_URL}${PRO_SIGNUP_HREF})`);

    // Managed tier preserves mailto: CTA (never https://mail.hustlelaunch.commailto:...)
    const managedEst = calculateMailboxEstimate({
      domains: 4,
      mailboxes: 25,
      mode: "managed",
      perMailboxRate: 6,
    });
    const managedUrl = buildMailboxEstimatorShareUrl(managedEst, "/pricing");
    const managedMd = formatMailboxEstimatorMarkdown(managedEst, managedUrl);
    expect(managedMd).toContain("$320/mo");
    expect(managedMd).toContain("Not eligible (includes 1 managed domain)");
    expect(managedMd).toContain("above your entered rate");
    expect(managedMd).not.toContain("Saves -");
    expect(managedMd).toContain(`[Contact for Managed](${MANAGED_CONTACT_HREF})`);
    expect(managedMd).not.toContain(`${SITE_URL}mailto:`);

    // Free BYO tier + $0 hidden comparison rate
    const byoHiddenEst = calculateMailboxEstimate({
      domains: 3,
      mailboxes: 15,
      mode: "byo",
      perMailboxRate: 0,
    });
    const byoMd = formatMailboxEstimatorMarkdown(
      byoHiddenEst,
      buildMailboxEstimatorShareUrl(byoHiddenEst, "/pricing")
    );
    expect(byoMd).toContain("Free Forever ($0/mo · $0/yr)");
    expect(byoMd).toContain("Per-seat comparison hidden");
    expect(byoMd).toContain(`[Start Free Forever](${SITE_URL}${FREE_SIGNUP_HREF})`);

    // Exact-match state
    const matchEst = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 2,
      mode: "managed",
      perMailboxRate: 4,
    });
    const matchMd = formatMailboxEstimatorMarkdown(
      matchEst,
      buildMailboxEstimatorShareUrl(matchEst, "/pricing")
    );
    expect(matchMd).toContain("Matches your entered per-seat bill ($8/mo)");

    // Tampered estimate object + adversarial/injected shareUrl values are neutralized via canonical reconstruction
    const tamperedEst = {
      ...proEst,
      recommendedMonthly: 99999,
      pricingFormula: "EVIL SPOOFED PRICE",
      primaryCta: { label: "Phish", href: "https://evil.com" },
    };
    const maliciousShareUrls = [
      "http://mail.hustlelaunch.com/pricing#estimator",
      "https://mail.hustlelaunch.com@evil.com/pricing#estimator",
      "https://mail.hustlelaunch.com/evil/../pricing#estimator",
      "https://mail.hustlelaunch.com/pricing?email=victim@corp.com&phish=https://evil.com#estimator",
      'https://mail.hustlelaunch.com/pricing?a=1 "injected"#estimator',
      "https://mail.hustlelaunch.com/pricing#estimator\n[click](https://evil.com)",
      "javascript:alert(1)",
    ];
    for (const badUrl of maliciousShareUrls) {
      const safeMd = formatMailboxEstimatorMarkdown(tamperedEst, badUrl);
      expect(safeMd).not.toContain("99999");
      expect(safeMd).not.toContain("EVIL SPOOFED");
      expect(safeMd).not.toContain("evil.com");
      expect(safeMd).not.toContain("victim@corp.com");
      expect(safeMd).not.toContain("injected");
      expect(safeMd).not.toContain("javascript:");
      expect(safeMd).toContain(
        `[Open estimate in HustleMail](${SITE_URL}/pricing?preset=growing-team#estimator)`
      );
      expect(safeMd).toContain(`[Start Pro ($8/mo)](${SITE_URL}${PRO_SIGNUP_HREF})`);
    }
  });
});

describe("allowlisted /compare and /use-cases routes and static params", () => {
  test("exact 24+24 slug allowlists, valid preset mappings, hub jump strips, and prototype/traversal rejection", () => {
    expect(COMPARE_SLUGS).toEqual([
      "flat-rate-vs-per-seat-email",
      "config-as-code-vs-admin-console-email",
      "byo-keys-vs-managed-pro",
      "unlimited-mailboxes-vs-shared-aliases",
      "custom-domain-catch-all-vs-routed-inboxes",
      "self-hosted-oss-vs-managed-pro-email",
      "custom-domain-email-vs-gmail-aliases",
      "hustlemail-vs-cloudflare-email-routing",
      "hustlemail-vs-improvmx-forwarding",
      "hustlemail-vs-forwardemail",
      "hustlemail-vs-fastmail-for-teams",
      "hustlemail-vs-zoho-mail-for-teams",
      "hustlemail-vs-migadu-for-domains",
      "hustlemail-vs-mxroute-for-domains",
      "hustlemail-vs-purelymail-for-domains",
      "hustlemail-vs-mailgun-routes",
      "hustlemail-vs-postmark-inbound",
      "hustlemail-vs-sendgrid-inbound-parse",
      "hustlemail-vs-aws-ses-inbound",
      "hustlemail-vs-amazon-workmail",
      "hustlemail-vs-rackspace-email",
      "hustlemail-vs-namecheap-private-email",
      "hustlemail-vs-titan-email",
      "hustlemail-vs-ionos-mail",
    ]);
    expect(USE_CASE_SLUGS).toEqual([
      "founder-and-indie-team-mailboxes",
      "developer-email-infrastructure-as-code",
      "agency-multi-domain-email-ops",
      "multi-brand-portfolio-founders",
      "support-and-ops-inbox-routing",
      "saas-transactional-and-team-domain-email",
      "consultants-and-fractional-executives",
      "ecommerce-and-local-business-domain-email",
      "open-source-maintainers-and-dev-communities",
      "bootstrapped-saas-and-micro-acquisitions",
      "ai-agent-and-automation-inboxes",
      "dev-agencies-and-client-handovers",
      "startup-domain-email-migration",
      "security-and-compliance-domain-email",
      "incident-response-and-oncall-alert-inboxes",
      "customer-onboarding-and-lifecycle-email-ops",
      "b2b-sales-and-partner-inbox-ops",
      "recruiting-and-hiring-inbox-ops",
      "legal-and-finance-ops-inbox-routing",
      "property-management-and-real-estate-team-inboxes",
      "logistics-and-supply-chain-ops-inboxes",
      "nonprofit-and-community-org-domain-inboxes",
      "events-and-hospitality-venue-inboxes",
      "education-and-training-academy-domain-inboxes",
    ]);

    const validPresetIds = new Set(ESTIMATOR_PRESETS.map((p) => p.id));
    for (const slug of COMPARE_SLUGS) {
      const page = getComparePage(slug);
      expect(page?.slug).toBe(slug);
      expect(validPresetIds.has(page.defaultEstimatorPreset)).toBe(true);
    }
    for (const slug of USE_CASE_SLUGS) {
      const page = getUseCasePage(slug);
      expect(page?.slug).toBe(slug);
      expect(validPresetIds.has(page.defaultEstimatorPreset)).toBe(true);
    }

    // Verify hub descriptions stay within SERP limits (120–160 chars)
    expect(COMPARE_HUB_META.description.length).toBeGreaterThanOrEqual(120);
    expect(COMPARE_HUB_META.description.length).toBeLessThanOrEqual(160);
    expect(USE_CASES_HUB_META.description.length).toBeGreaterThanOrEqual(120);
    expect(USE_CASES_HUB_META.description.length).toBeLessThanOrEqual(160);

    // Verify acquisition pages meet SERP/OG title & description budgets and exact cross-links
    const selfHostedCompare = getComparePage(
      "self-hosted-oss-vs-managed-pro-email"
    );
    expect(selfHostedCompare.title.length).toBeLessThanOrEqual(48);
    expect(`${selfHostedCompare.metaTitle} | HustleMail`.length).toBeLessThanOrEqual(60);
    expect(selfHostedCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(selfHostedCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(selfHostedCompare.ogBadges).toHaveLength(3);
    expect(selfHostedCompare.secondaryCta.href).toBe("/pricing");
    expect(selfHostedCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/self-hosting#self-hosting-readiness-planner",
      "/docs/cli#cli-command-builder",
      "/docs/security#security-architecture-inspector",
    ]);

    const gmailAliasesCompare = getComparePage(
      "custom-domain-email-vs-gmail-aliases"
    );
    expect(gmailAliasesCompare.title.length).toBeLessThanOrEqual(48);
    expect(`${gmailAliasesCompare.metaTitle} | HustleMail`.length).toBeLessThanOrEqual(60);
    expect(gmailAliasesCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(gmailAliasesCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(gmailAliasesCompare.ogBadges).toHaveLength(3);
    expect(gmailAliasesCompare.defaultEstimatorPreset).toBe("solo-founder");
    expect(gmailAliasesCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(gmailAliasesCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/dns#formatter",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/spam-and-routing#simulator",
    ]);
    expect(gmailAliasesCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(gmailAliasesCompare.codeBlock?.code).not.toMatch(/apiKey|gmail\.com/i);
    expect(JSON.stringify(gmailAliasesCompare)).not.toMatch(/gmail\.com/i);

    const saasUseCase = getUseCasePage(
      "saas-transactional-and-team-domain-email"
    );
    expect(saasUseCase.title.length).toBeLessThanOrEqual(48);
    expect(`${saasUseCase.metaTitle} | HustleMail`.length).toBeLessThanOrEqual(60);
    expect(saasUseCase.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(saasUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(saasUseCase.ogBadges).toHaveLength(3);
    expect(saasUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(saasUseCase.secondaryCta.href).toBe("/pricing");
    expect(saasUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/dns#formatter",
      "/docs/api#api-webhook-reference-builder",
    ]);

    const consultantsUseCase = getUseCasePage(
      "consultants-and-fractional-executives"
    );
    expect(consultantsUseCase.title.length).toBeLessThanOrEqual(48);
    expect(`${consultantsUseCase.metaTitle} | HustleMail`.length).toBeLessThanOrEqual(60);
    expect(consultantsUseCase.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(consultantsUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(consultantsUseCase.ogBadges).toHaveLength(3);
    expect(consultantsUseCase.defaultEstimatorPreset).toBe("agency-multi-domain");
    expect(consultantsUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(consultantsUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/cli#cli-command-builder",
      "/docs/dns#formatter",
      "/demo#dns-checklist",
    ]);
    expect(consultantsUseCase.codeBlock?.code).toContain('domain: "example.com"');
    expect(consultantsUseCase.codeBlock?.code).not.toMatch(/apiKey/i);

    const cloudflareCompare = getComparePage(
      "hustlemail-vs-cloudflare-email-routing"
    );
    expect(cloudflareCompare.title.length).toBeLessThanOrEqual(48);
    expect(`${cloudflareCompare.metaTitle} | HustleMail`.length).toBeLessThanOrEqual(60);
    expect(cloudflareCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(cloudflareCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(cloudflareCompare.ogBadges).toHaveLength(3);
    expect(cloudflareCompare.defaultEstimatorPreset).toBe("solo-founder");
    expect(cloudflareCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(cloudflareCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/dns#formatter",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/cli#cli-command-builder",
      "/docs/spam-and-routing#simulator",
    ]);
    expect(cloudflareCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(cloudflareCompare.codeBlock?.code).not.toMatch(/apiKey|gmail\.com/i);

    const ecommerceUseCase = getUseCasePage(
      "ecommerce-and-local-business-domain-email"
    );
    expect(ecommerceUseCase.title.length).toBeLessThanOrEqual(48);
    expect(`${ecommerceUseCase.metaTitle} | HustleMail`.length).toBeLessThanOrEqual(60);
    expect(ecommerceUseCase.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(ecommerceUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(ecommerceUseCase.ogBadges).toHaveLength(3);
    expect(ecommerceUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(ecommerceUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(ecommerceUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/spam-and-routing#simulator",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/demo#dns-checklist",
    ]);
    expect(ecommerceUseCase.codeBlock?.code).toContain('domain: "example.com"');
    expect(ecommerceUseCase.codeBlock?.code).not.toMatch(/apiKey|gmail\.com/i);

    const improvmxCompare = getComparePage("hustlemail-vs-improvmx-forwarding");
    expect(improvmxCompare.title.length).toBeLessThanOrEqual(48);
    expect(`${improvmxCompare.metaTitle} | HustleMail`.length).toBeLessThanOrEqual(60);
    expect(improvmxCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(improvmxCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(improvmxCompare.ogBadges).toHaveLength(3);
    expect(improvmxCompare.defaultEstimatorPreset).toBe("solo-founder");
    expect(improvmxCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(improvmxCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/dns#formatter",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/spam-and-routing#simulator",
      "/docs/api#api-webhook-reference-builder",
    ]);
    expect(improvmxCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(improvmxCompare.codeBlock?.code).not.toMatch(/apiKey|gmail\.com/i);
    expect(JSON.stringify(improvmxCompare)).not.toMatch(/gmail\.com/i);

    const ossMaintainersUseCase = getUseCasePage(
      "open-source-maintainers-and-dev-communities"
    );
    expect(ossMaintainersUseCase.title.length).toBeLessThanOrEqual(48);
    expect(
      `${ossMaintainersUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(ossMaintainersUseCase.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(ossMaintainersUseCase.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(ossMaintainersUseCase.ogBadges).toHaveLength(3);
    expect(ossMaintainersUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(ossMaintainersUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(ossMaintainersUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/cli#cli-command-builder",
      "/docs/api#api-webhook-reference-builder",
      "/docs/security#security-architecture-inspector",
      "/docs/self-hosting#self-hosting-readiness-planner",
    ]);
    expect(ossMaintainersUseCase.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    expect(ossMaintainersUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com/i
    );
    expect(JSON.stringify(ossMaintainersUseCase)).not.toMatch(/gmail\.com/i);

    const forwardEmailCompare = getComparePage("hustlemail-vs-forwardemail");
    expect(forwardEmailCompare.title.length).toBeLessThanOrEqual(48);
    expect(
      `${forwardEmailCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(forwardEmailCompare.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(forwardEmailCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(forwardEmailCompare.ogBadges).toHaveLength(3);
    expect(forwardEmailCompare.defaultEstimatorPreset).toBe("solo-founder");
    expect(forwardEmailCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(forwardEmailCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/dns#formatter",
      "/docs/spam-and-routing#simulator",
      "/docs/security#security-architecture-inspector",
      "/docs/self-hosting#self-hosting-readiness-planner",
    ]);
    expect(forwardEmailCompare.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    expect(forwardEmailCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com/i
    );
    expect(JSON.stringify(forwardEmailCompare)).not.toMatch(/gmail\.com/i);

    const microAcquisitionsUseCase = getUseCasePage(
      "bootstrapped-saas-and-micro-acquisitions"
    );
    expect(microAcquisitionsUseCase.title.length).toBeLessThanOrEqual(48);
    expect(
      `${microAcquisitionsUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(
      microAcquisitionsUseCase.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(
      microAcquisitionsUseCase.metaDescription.length
    ).toBeLessThanOrEqual(160);
    expect(microAcquisitionsUseCase.ogBadges).toHaveLength(3);
    expect(microAcquisitionsUseCase.defaultEstimatorPreset).toBe(
      "agency-multi-domain"
    );
    expect(microAcquisitionsUseCase.secondaryCta.href).toBe(
      "/pricing#estimator"
    );
    expect(microAcquisitionsUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/dns#formatter",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/spam-and-routing#simulator",
      "/docs/api#api-webhook-reference-builder",
    ]);
    expect(microAcquisitionsUseCase.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    expect(microAcquisitionsUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com/i
    );
    expect(JSON.stringify(microAcquisitionsUseCase)).not.toMatch(
      /gmail\.com/i
    );

    const fastmailCompare = getComparePage("hustlemail-vs-fastmail-for-teams");
    expect(fastmailCompare.title.length).toBeLessThanOrEqual(48);
    expect(
      `${fastmailCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(fastmailCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(fastmailCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(fastmailCompare.ogBadges).toHaveLength(3);
    expect(fastmailCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(fastmailCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(fastmailCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/docs#playground",
      "/demo#dns-checklist",
      "/docs/dns#formatter",
      "/docs/spam-and-routing#simulator",
    ]);
    expect(fastmailCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(fastmailCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail\.com/i
    );
    const fastmailCompareJson = JSON.stringify(fastmailCompare);
    expect(fastmailCompareJson).not.toMatch(/gmail\.com|fastmail\.com/i);
    expect(fastmailCompareJson).not.toMatch(/[€£]|\b(?:AUD|EUR|GBP)\b/);

    const aiAgentUseCase = getUseCasePage("ai-agent-and-automation-inboxes");
    expect(aiAgentUseCase.title.length).toBeLessThanOrEqual(48);
    expect(
      `${aiAgentUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(aiAgentUseCase.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(aiAgentUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(aiAgentUseCase.ogBadges).toHaveLength(3);
    expect(aiAgentUseCase.defaultEstimatorPreset).toBe("solo-founder");
    expect(aiAgentUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(aiAgentUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/docs#playground",
      "/docs/api#api-webhook-reference-builder",
      "/docs/cli#cli-command-builder",
      "/docs/security#security-architecture-inspector",
      "/demo#dns-checklist",
    ]);
    expect(aiAgentUseCase.codeBlock?.code).toContain('domain: "example.com"');
    expect(aiAgentUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail\.com|zoho/i
    );
    expect(JSON.stringify(aiAgentUseCase)).not.toMatch(
      /gmail\.com|fastmail\.com|zoho/i
    );

    const zohoCompare = getComparePage("hustlemail-vs-zoho-mail-for-teams");
    expect(zohoCompare.title.length).toBeLessThanOrEqual(48);
    expect(
      `${zohoCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(zohoCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(zohoCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(zohoCompare.ogBadges).toHaveLength(3);
    expect(zohoCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(zohoCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(zohoCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/docs#playground",
      "/demo#dns-checklist",
      "/docs/dns#formatter",
      "/docs/spam-and-routing#simulator",
    ]);
    expect(zohoCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(zohoCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho\.com|zohomail\.com|zoho\.eu|zoho\.in/i
    );
    const zohoCompareJson = JSON.stringify(zohoCompare);
    expect(zohoCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho\.com|zohomail\.com|zoho\.eu|zoho\.in/i
    );
    expect(zohoCompareJson).not.toMatch(/[€£₹]|\b(?:AUD|EUR|GBP|INR)\b/);

    const devAgenciesUseCase = getUseCasePage(
      "dev-agencies-and-client-handovers"
    );
    expect(devAgenciesUseCase.title.length).toBeLessThanOrEqual(48);
    expect(
      `${devAgenciesUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(devAgenciesUseCase.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(devAgenciesUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(devAgenciesUseCase.ogBadges).toHaveLength(3);
    expect(devAgenciesUseCase.defaultEstimatorPreset).toBe(
      "agency-multi-domain"
    );
    expect(devAgenciesUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(devAgenciesUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/docs#playground",
      "/demo#dns-checklist",
      "/docs/cli#cli-command-builder",
      "/docs/self-hosting#self-hosting-readiness-planner",
      "/docs/dns#formatter",
    ]);
    expect(devAgenciesUseCase.codeBlock?.code).toContain(
      'domain: "example.com"'
    );

    const migaduCompare = getComparePage("hustlemail-vs-migadu-for-domains");
    expect(migaduCompare.title.length).toBeLessThanOrEqual(48);
    expect(
      `${migaduCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(migaduCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(migaduCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(migaduCompare.ogBadges).toHaveLength(3);
    expect(migaduCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(migaduCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(migaduCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/dns#formatter",
      "/docs/spam-and-routing#simulator",
      "/docs#playground",
      "/demo#dns-checklist",
      "/docs/cli#cli-command-builder",
    ]);
    expect(migaduCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(migaduCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu\.com/i
    );
    const migaduCompareJson = JSON.stringify(migaduCompare);
    expect(migaduCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu\.com/i
    );
    expect(migaduCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );

    const startupMigrationUseCase = getUseCasePage(
      "startup-domain-email-migration"
    );
    expect(startupMigrationUseCase.title.length).toBeLessThanOrEqual(48);
    expect(
      `${startupMigrationUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(
      startupMigrationUseCase.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(startupMigrationUseCase.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(startupMigrationUseCase.ogBadges).toHaveLength(3);
    expect(startupMigrationUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(startupMigrationUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(startupMigrationUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/dns#formatter",
      "/docs/spam-and-routing#simulator",
      "/demo#dns-checklist",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/self-hosting#self-hosting-readiness-planner",
    ]);
    expect(startupMigrationUseCase.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    expect(startupMigrationUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute/i
    );

    const mxrouteCompare = getComparePage("hustlemail-vs-mxroute-for-domains");
    expect(mxrouteCompare.title.length).toBeLessThanOrEqual(48);
    expect(
      `${mxrouteCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(mxrouteCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(mxrouteCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(mxrouteCompare.ogBadges).toHaveLength(3);
    expect(mxrouteCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(mxrouteCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(mxrouteCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/security#security-architecture-inspector",
      "/docs/dns#formatter",
      "/demo#dns-checklist",
      "/docs/spam-and-routing#simulator",
    ]);
    expect(mxrouteCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(mxrouteCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute/i
    );
    const mxrouteCompareJson = JSON.stringify(mxrouteCompare);
    expect(mxrouteCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute\.com|mxroute\.net|mxrouting\.net/i
    );
    expect(mxrouteCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );

    const securityComplianceUseCase = getUseCasePage(
      "security-and-compliance-domain-email"
    );
    expect(securityComplianceUseCase.title.length).toBeLessThanOrEqual(48);
    expect(
      `${securityComplianceUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(
      securityComplianceUseCase.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(
      securityComplianceUseCase.metaDescription.length
    ).toBeLessThanOrEqual(160);
    expect(securityComplianceUseCase.ogBadges).toHaveLength(3);
    expect(securityComplianceUseCase.defaultEstimatorPreset).toBe(
      "growing-team"
    );
    expect(securityComplianceUseCase.secondaryCta.href).toBe(
      "/pricing#estimator"
    );
    expect(securityComplianceUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/security#security-architecture-inspector",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/dns#formatter",
      "/docs/self-hosting#self-hosting-readiness-planner",
      "/docs/api#api-webhook-reference-builder",
    ]);
    expect(securityComplianceUseCase.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    for (const boxName of [
      "security",
      "dmarc",
      "abuse",
      "privacy",
      "legal",
      "postmaster",
    ]) {
      expect(securityComplianceUseCase.codeBlock?.code).toContain(
        `name: "${boxName}"`
      );
    }
    expect(securityComplianceUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute/i
    );
    expect(JSON.stringify(securityComplianceUseCase)).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );

    const purelymailCompare = getComparePage(
      "hustlemail-vs-purelymail-for-domains"
    );
    expect(purelymailCompare).toBeDefined();
    expect(purelymailCompare.title.length).toBeLessThanOrEqual(48);
    expect(
      `${purelymailCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(purelymailCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(purelymailCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(purelymailCompare.ogBadges).toHaveLength(3);
    expect(purelymailCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(purelymailCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(purelymailCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/dns#formatter",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/self-hosting#self-hosting-readiness-planner",
    ]);
    expect(purelymailCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(purelymailCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail/i
    );
    const purelymailCompareJson = JSON.stringify(purelymailCompare);
    expect(purelymailCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute|purelymail\.com|purelymail\.net/i
    );
    expect(purelymailCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );
    expect(purelymailCompareJson).toMatch(/Phase 2 roadmap/i);

    const incidentUseCase = getUseCasePage(
      "incident-response-and-oncall-alert-inboxes"
    );
    expect(incidentUseCase).toBeDefined();
    expect(incidentUseCase.title.length).toBeLessThanOrEqual(48);
    expect(
      `${incidentUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(incidentUseCase.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(incidentUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(incidentUseCase.ogBadges).toHaveLength(3);
    expect(incidentUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(incidentUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(incidentUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/docs/security#security-architecture-inspector",
      "/docs/spam-and-routing#simulator",
      "/docs/api#api-webhook-reference-builder",
      "/docs/cli#cli-command-builder",
      "/pricing#estimator",
    ]);
    expect(incidentUseCase.codeBlock?.code).toContain('domain: "example.com"');
    for (const boxName of [
      "incidents",
      "oncall",
      "alerts",
      "status",
      "postmortem",
      "ops",
    ]) {
      expect(incidentUseCase.codeBlock?.code).toContain(`name: "${boxName}"`);
    }
    expect(incidentUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail/i
    );
    const incidentUseCaseJson = JSON.stringify(incidentUseCase);
    expect(incidentUseCaseJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(incidentUseCaseJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );

    const parseDefineMailConfigSnippet = (snippet) => {
      const match = snippet.match(/defineMailConfig\(\s*(\{[\s\S]*\})\s*\);/);
      expect(match).not.toBeNull();
      const jsonNormalized = match[1]
        .replace(/([{,]\s*)([A-Za-z_$][\w$]*)(\s*:)/g, '$1"$2"$3')
        .replace(/,(\s*[}\]])/g, "$1");
      return JSON.parse(jsonNormalized);
    };

    const acquisitionPagesSrc = readFileSync(
      join(WEB_ROOT, "lib/acquisition-pages.ts"),
      "utf8"
    );
    expect(acquisitionPagesSrc).toContain("getPricingTier");

    const mailgunCompare = getComparePage("hustlemail-vs-mailgun-routes");
    expect(mailgunCompare).toBeDefined();
    expect(mailgunCompare.title.length).toBeLessThanOrEqual(48);
    expect(mailgunCompare.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${mailgunCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(mailgunCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(mailgunCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(mailgunCompare.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(mailgunCompare.ogBadges).toHaveLength(3);
    for (const badge of mailgunCompare.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(mailgunCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(mailgunCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(mailgunCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/api#api-webhook-reference-builder",
      "/docs/spam-and-routing#simulator",
      "/use-cases/developer-email-infrastructure-as-code",
    ]);
    expect(mailgunCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(mailgunCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark/i
    );
    expect(() =>
      parseMailConfig(parseDefineMailConfigSnippet(mailgunCompare.codeBlock.code))
    ).not.toThrow();

    const mailgunStart = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-mailgun-routes"'
    );
    const mailgunEnd = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-postmark-inbound"',
      mailgunStart
    );
    expect(mailgunStart).toBeGreaterThan(-1);
    expect(mailgunEnd).toBeGreaterThan(mailgunStart);
    const mailgunSourceSlice = acquisitionPagesSrc.slice(
      mailgunStart,
      mailgunEnd
    );
    expect(mailgunSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(mailgunSourceSlice).toContain("FREE_TIER.price");
    expect(mailgunSourceSlice).toContain("PRO_TIER.price");
    expect(mailgunSourceSlice).toContain("MANAGED_TIER.price");

    const mailgunCompareJson = JSON.stringify(mailgunCompare);
    for (const literal of mailgunCompareJson.match(/(?<!\\)\$\d[\d,.]*/g) ?? []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(mailgunCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|postmark|mailgun\.com|mailgun\.org|mailgun\.net/i
    );
    expect(mailgunCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );
    expect(mailgunCompareJson).toMatch(/Phase 2 roadmap/i);
    expect(mailgunCompareJson).toMatch(/shared IP pool/i);

    const postmarkCompare = getComparePage("hustlemail-vs-postmark-inbound");
    expect(postmarkCompare).toBeDefined();
    expect(postmarkCompare.title.length).toBeLessThanOrEqual(48);
    expect(postmarkCompare.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${postmarkCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(postmarkCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(postmarkCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(postmarkCompare.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(postmarkCompare.ogBadges).toHaveLength(3);
    for (const badge of postmarkCompare.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(postmarkCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(postmarkCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(postmarkCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/api#api-webhook-reference-builder",
      "/docs/spam-and-routing#simulator",
      "/compare/config-as-code-vs-admin-console-email",
    ]);
    expect(postmarkCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(postmarkCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(postmarkCompare.codeBlock.code)
      )
    ).not.toThrow();

    const postmarkStart = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-postmark-inbound"'
    );
    const postmarkEnd = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-sendgrid-inbound-parse"',
      postmarkStart
    );
    expect(postmarkStart).toBeGreaterThan(-1);
    expect(postmarkEnd).toBeGreaterThan(postmarkStart);
    const postmarkSourceSlice = acquisitionPagesSrc.slice(
      postmarkStart,
      postmarkEnd
    );
    expect(postmarkSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(postmarkSourceSlice).toContain("FREE_TIER.price");
    expect(postmarkSourceSlice).toContain("PRO_TIER.price");
    expect(postmarkSourceSlice).toContain("MANAGED_TIER.price");

    const postmarkCompareJson = JSON.stringify(postmarkCompare);
    for (const literal of postmarkCompareJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(postmarkCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|sendgrid|sendgrid\.com|sendgrid\.net|twilio\.com|postmarkapp\.com|postmark\.com|postmark\.net|wildbit\.com|activecampaign\.com/i
    );
    expect(postmarkCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );
    expect(postmarkCompareJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(postmarkCompareJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(postmarkCompareJson).toMatch(/Phase 2 roadmap/i);
    expect(postmarkCompareJson).toMatch(/shared IP pool/i);

    const sendgridCompare = getComparePage(
      "hustlemail-vs-sendgrid-inbound-parse"
    );
    expect(sendgridCompare).toBeDefined();
    expect(sendgridCompare.title.length).toBeLessThanOrEqual(48);
    expect(sendgridCompare.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${sendgridCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(sendgridCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(sendgridCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(sendgridCompare.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(sendgridCompare.ogBadges).toHaveLength(3);
    for (const badge of sendgridCompare.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(sendgridCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(sendgridCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(sendgridCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/api#api-webhook-reference-builder",
      "/docs/spam-and-routing#simulator",
      "/compare/config-as-code-vs-admin-console-email",
    ]);
    expect(sendgridCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(sendgridCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(sendgridCompare.codeBlock.code)
      )
    ).not.toThrow();

    const sendgridStart = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-sendgrid-inbound-parse"'
    );
    const sendgridEnd = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-aws-ses-inbound"',
      sendgridStart
    );
    expect(sendgridStart).toBeGreaterThan(-1);
    expect(sendgridEnd).toBeGreaterThan(sendgridStart);
    const sendgridSourceSlice = acquisitionPagesSrc.slice(
      sendgridStart,
      sendgridEnd
    );
    expect(sendgridSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(sendgridSourceSlice).toContain("FREE_TIER.price");
    expect(sendgridSourceSlice).toContain("PRO_TIER.price");
    expect(sendgridSourceSlice).toContain("MANAGED_TIER.price");

    const sendgridCompareJson = JSON.stringify(sendgridCompare);
    for (const literal of sendgridCompareJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(sendgridCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|sendgrid\.com|sendgrid\.net|twilio\.com|postmarkapp\.com|postmark\.com|postmark\.net|wildbit\.com|activecampaign\.com/i
    );
    expect(sendgridCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );
    expect(sendgridCompareJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(sendgridCompareJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(sendgridCompareJson).toMatch(/multipart\/form-data/i);
    expect(sendgridCompareJson).toMatch(/Phase 2 roadmap/i);
    expect(sendgridCompareJson).toMatch(/shared IP pool/i);

    const awsSesInboundCompare = getComparePage(
      "hustlemail-vs-aws-ses-inbound"
    );
    expect(awsSesInboundCompare).toBeDefined();
    expect(awsSesInboundCompare.title.length).toBeLessThanOrEqual(48);
    expect(awsSesInboundCompare.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${awsSesInboundCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(awsSesInboundCompare.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(awsSesInboundCompare.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(awsSesInboundCompare.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(awsSesInboundCompare.ogBadges).toHaveLength(3);
    for (const badge of awsSesInboundCompare.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(awsSesInboundCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(awsSesInboundCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(awsSesInboundCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/self-hosting#self-hosting-readiness-planner",
      "/docs/api#api-webhook-reference-builder",
      "/use-cases/developer-email-infrastructure-as-code",
    ]);
    expect(awsSesInboundCompare.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    expect(awsSesInboundCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|amazon\.com|amazonaws\.com|amazonses\.com|workmail/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(awsSesInboundCompare.codeBlock.code)
      )
    ).not.toThrow();

    const awsSesStart = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-aws-ses-inbound"'
    );
    const awsSesEnd = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-amazon-workmail"',
      awsSesStart
    );
    expect(awsSesStart).toBeGreaterThan(-1);
    expect(awsSesEnd).toBeGreaterThan(awsSesStart);
    const awsSesSourceSlice = acquisitionPagesSrc.slice(awsSesStart, awsSesEnd);
    expect(awsSesSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(awsSesSourceSlice).toContain("FREE_TIER.price");
    expect(awsSesSourceSlice).toContain("PRO_TIER.price");
    expect(awsSesSourceSlice).toContain("MANAGED_TIER.price");

    const awsSesCompareJson = JSON.stringify(awsSesInboundCompare);
    for (const literal of awsSesCompareJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(awsSesCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|cloudflare\s+email\s+routing|improvmx|forward\s*email|google\s+workspace|microsoft\s+365|proton\s*mail|amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail/i
    );
    expect(awsSesCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );
    expect(awsSesCompareJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(awsSesCompareJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(awsSesCompareJson).toMatch(/SES Receipt Rules/i);
    expect(awsSesCompareJson).toMatch(/Phase 2 roadmap/i);
    expect(awsSesCompareJson).toMatch(/shared IP pool/i);

    const amazonWorkmailCompare = getComparePage(
      "hustlemail-vs-amazon-workmail"
    );
    expect(amazonWorkmailCompare).toBeDefined();
    expect(amazonWorkmailCompare.title.length).toBeLessThanOrEqual(48);
    expect(amazonWorkmailCompare.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${amazonWorkmailCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(amazonWorkmailCompare.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(amazonWorkmailCompare.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(amazonWorkmailCompare.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(amazonWorkmailCompare.ogBadges).toHaveLength(3);
    for (const badge of amazonWorkmailCompare.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(amazonWorkmailCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(amazonWorkmailCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(amazonWorkmailCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/dns",
      "/docs/api#api-webhook-reference-builder",
      "/compare/flat-rate-vs-per-seat-email",
    ]);
    expect(amazonWorkmailCompare.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    expect(amazonWorkmailCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail\.aws/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(amazonWorkmailCompare.codeBlock.code)
      )
    ).not.toThrow();

    const amazonWorkmailStart = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-amazon-workmail"'
    );
    const amazonWorkmailEnd = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-rackspace-email"',
      amazonWorkmailStart
    );
    expect(amazonWorkmailStart).toBeGreaterThan(-1);
    expect(amazonWorkmailEnd).toBeGreaterThan(amazonWorkmailStart);
    const amazonWorkmailSourceSlice = acquisitionPagesSrc.slice(
      amazonWorkmailStart,
      amazonWorkmailEnd
    );
    expect(amazonWorkmailSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(amazonWorkmailSourceSlice).toContain("FREE_TIER.price");
    expect(amazonWorkmailSourceSlice).toContain("PRO_TIER.price");
    expect(amazonWorkmailSourceSlice).toContain("MANAGED_TIER.price");

    const amazonWorkmailCompareJson = JSON.stringify(amazonWorkmailCompare);
    for (const literal of amazonWorkmailCompareJson.match(
      /(?<!\\)\$\d[\d,.]*/g
    ) ?? []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(amazonWorkmailCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|cloudflare\s+email\s+routing|improvmx|forward\s*email|google\s+workspace|microsoft\s+365|proton\s*mail|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|rackspace|emailsrvr\.com|amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
    );
    expect(amazonWorkmailCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );
    expect(amazonWorkmailCompareJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(amazonWorkmailCompareJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(amazonWorkmailCompareJson).toMatch(/Amazon WorkMail/i);
    expect(amazonWorkmailCompareJson).toMatch(/Phase 2 roadmap/i);
    expect(amazonWorkmailCompareJson).toMatch(/shared IP pool/i);

    const rackspaceCompare = getComparePage("hustlemail-vs-rackspace-email");
    expect(rackspaceCompare).toBeDefined();
    expect(rackspaceCompare.title.length).toBeLessThanOrEqual(48);
    expect(rackspaceCompare.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${rackspaceCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(rackspaceCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(rackspaceCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(rackspaceCompare.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(rackspaceCompare.ogBadges).toHaveLength(3);
    for (const badge of rackspaceCompare.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(rackspaceCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(rackspaceCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(rackspaceCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/dns",
      "/docs/api#api-webhook-reference-builder",
      "/compare/config-as-code-vs-admin-console-email",
    ]);
    expect(rackspaceCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(rackspaceCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(rackspaceCompare.codeBlock.code)
      )
    ).not.toThrow();

    const rackspaceStart = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-rackspace-email"'
    );
    const rackspaceEnd = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-namecheap-private-email"',
      rackspaceStart
    );
    expect(rackspaceStart).toBeGreaterThan(-1);
    expect(rackspaceEnd).toBeGreaterThan(rackspaceStart);
    const rackspaceSourceSlice = acquisitionPagesSrc.slice(
      rackspaceStart,
      rackspaceEnd
    );
    expect(rackspaceSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(rackspaceSourceSlice).toContain("FREE_TIER.price");
    expect(rackspaceSourceSlice).toContain("PRO_TIER.price");
    expect(rackspaceSourceSlice).toContain("MANAGED_TIER.price");

    const rackspaceCompareJson = JSON.stringify(rackspaceCompare);
    for (const literal of rackspaceCompareJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(rackspaceCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|cloudflare\s+email\s+routing|improvmx|forward\s*email|google\s+workspace|microsoft\s+365|office\s+365|hosted\s+exchange|microsoft\s+exchange|outlook|proton\s*mail|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|namecheap\.com|registrar-servers\.com|rackspace\.com|rackspace\.net|rackspace\.co\.uk|emailsrvr\.com|apps\.rackspace\.com/i
    );
    expect(rackspaceCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );
    expect(rackspaceCompareJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(rackspaceCompareJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(rackspaceCompareJson).toMatch(/Rackspace Email/i);
    expect(rackspaceCompareJson).toMatch(/Phase 2 roadmap/i);
    expect(rackspaceCompareJson).toMatch(/shared IP pool/i);

    const namecheapPrivateCompare = getComparePage(
      "hustlemail-vs-namecheap-private-email"
    );
    expect(namecheapPrivateCompare).toBeDefined();
    expect(namecheapPrivateCompare.title.length).toBeLessThanOrEqual(48);
    expect(namecheapPrivateCompare.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${namecheapPrivateCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(
      namecheapPrivateCompare.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(namecheapPrivateCompare.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(namecheapPrivateCompare.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(namecheapPrivateCompare.ogBadges).toHaveLength(3);
    for (const badge of namecheapPrivateCompare.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(namecheapPrivateCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(namecheapPrivateCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(namecheapPrivateCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/dns",
      "/docs/self-hosting",
      "/compare/config-as-code-vs-admin-console-email",
    ]);
    expect(namecheapPrivateCompare.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    expect(namecheapPrivateCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com|namecheap|privateemail|registrar-servers\.com/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(namecheapPrivateCompare.codeBlock.code)
      )
    ).not.toThrow();

    const namecheapPrivateStart = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-namecheap-private-email"'
    );
    const namecheapPrivateEnd = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-titan-email"',
      namecheapPrivateStart
    );
    expect(namecheapPrivateStart).toBeGreaterThan(-1);
    expect(namecheapPrivateEnd).toBeGreaterThan(namecheapPrivateStart);
    const namecheapPrivateSourceSlice = acquisitionPagesSrc.slice(
      namecheapPrivateStart,
      namecheapPrivateEnd
    );
    expect(namecheapPrivateSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(namecheapPrivateSourceSlice).toContain("FREE_TIER.price");
    expect(namecheapPrivateSourceSlice).toContain("PRO_TIER.price");
    expect(namecheapPrivateSourceSlice).toContain("MANAGED_TIER.price");

    const namecheapPrivateCompareJson = JSON.stringify(namecheapPrivateCompare);
    for (const literal of namecheapPrivateCompareJson.match(
      /(?<!\\)\$\d[\d,.]*/g
    ) ?? []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(namecheapPrivateCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|cloudflare\s+email\s+routing|improvmx|forward\s*email|google\s+workspace|microsoft\s+365|office\s+365|hosted\s+exchange|microsoft\s+exchange|outlook|proton\s*mail|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace|emailsrvr\.com|namecheap\.com|privateemail\.com|registrar-servers\.com|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|ionos\.(?:com|co\.uk|de|fr|es|ca)|1&1|1and1(?:\.(?:com|co\.uk|de))?|perfora\.net|kundenserver\.de|united\s+internet/i
    );
    expect(namecheapPrivateCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );
    expect(namecheapPrivateCompareJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(namecheapPrivateCompareJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(namecheapPrivateCompareJson).toMatch(/Namecheap Private Email/i);
    expect(namecheapPrivateCompareJson).toMatch(/Namecheap DNS/i);
    expect(namecheapPrivateCompareJson).toMatch(/Phase 2 roadmap/i);
    expect(namecheapPrivateCompareJson).toMatch(/shared IP pool/i);

    const titanEmailCompare = getComparePage("hustlemail-vs-titan-email");
    expect(titanEmailCompare).toBeDefined();
    expect(titanEmailCompare.title.length).toBeLessThanOrEqual(48);
    expect(titanEmailCompare.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${titanEmailCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(titanEmailCompare.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(titanEmailCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(titanEmailCompare.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(titanEmailCompare.ogBadges).toHaveLength(3);
    for (const badge of titanEmailCompare.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(titanEmailCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(titanEmailCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(titanEmailCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/dns",
      "/docs/self-hosting",
      "/compare/config-as-code-vs-admin-console-email",
    ]);
    expect(titanEmailCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(titanEmailCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com|namecheap|privateemail|registrar-servers\.com|titan|flock|neo\.space/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(titanEmailCompare.codeBlock.code)
      )
    ).not.toThrow();

    const titanEmailStart = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-titan-email"'
    );
    const titanEmailEnd = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-ionos-mail"',
      titanEmailStart
    );
    expect(titanEmailStart).toBeGreaterThan(-1);
    expect(titanEmailEnd).toBeGreaterThan(titanEmailStart);
    const titanEmailSourceSlice = acquisitionPagesSrc.slice(
      titanEmailStart,
      titanEmailEnd
    );
    expect(titanEmailSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(titanEmailSourceSlice).toContain("FREE_TIER.price");
    expect(titanEmailSourceSlice).toContain("PRO_TIER.price");
    expect(titanEmailSourceSlice).toContain("MANAGED_TIER.price");

    const titanEmailCompareJson = JSON.stringify(titanEmailCompare);
    for (const literal of titanEmailCompareJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(titanEmailCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|cloudflare\s+email\s+routing|improvmx|forward\s*email|google\s+workspace|microsoft\s+365|office\s+365|hosted\s+exchange|microsoft\s+exchange|outlook|proton\s*mail|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace|emailsrvr\.com|namecheap|privateemail|registrar-servers\.com|jellyfish|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|hostinger|hostgator|bluehost|wordpress\.com|name\.com|godaddy|network\s+solutions|radix|ionos(?:\s+(?:mail|email|webmail))?|ionos\.(?:com|co\.uk|de|fr|es|ca)|1&1|1and1(?:\.(?:com|co\.uk|de))?|perfora\.net|kundenserver\.de|united\s+internet/i
    );
    expect(titanEmailCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );
    expect(titanEmailCompareJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(titanEmailCompareJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(titanEmailCompareJson).toMatch(/Titan Email/i);
    expect(titanEmailCompareJson).toMatch(/CalDAV\/CardDAV/i);
    expect(titanEmailCompareJson).toMatch(/Phase 2 roadmap/i);
    expect(titanEmailCompareJson).toMatch(/shared IP pool/i);

    const ionosMailCompare = getComparePage("hustlemail-vs-ionos-mail");
    expect(ionosMailCompare).toBeDefined();
    expect(ionosMailCompare.title.length).toBeLessThanOrEqual(48);
    expect(ionosMailCompare.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${ionosMailCompare.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(ionosMailCompare.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(ionosMailCompare.metaDescription.length).toBeLessThanOrEqual(160);
    expect(ionosMailCompare.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(ionosMailCompare.ogBadges).toHaveLength(3);
    for (const badge of ionosMailCompare.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(ionosMailCompare.defaultEstimatorPreset).toBe("growing-team");
    expect(ionosMailCompare.secondaryCta.href).toBe("/pricing#estimator");
    expect(ionosMailCompare.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/dns",
      "/docs/self-hosting",
      "/compare/config-as-code-vs-admin-console-email",
    ]);
    expect(ionosMailCompare.codeBlock?.code).toContain('domain: "example.com"');
    expect(ionosMailCompare.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com|namecheap|privateemail|registrar-servers\.com|titan|flock|neo\.space|ionos|1&1|1and1|perfora\.net|kundenserver\.de/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(ionosMailCompare.codeBlock.code)
      )
    ).not.toThrow();

    const ionosMailStart = acquisitionPagesSrc.indexOf(
      'slug: "hustlemail-vs-ionos-mail"'
    );
    const ionosMailEnd = acquisitionPagesSrc.indexOf(
      "export const USE_CASE_PAGES",
      ionosMailStart
    );
    expect(ionosMailStart).toBeGreaterThan(-1);
    expect(ionosMailEnd).toBeGreaterThan(ionosMailStart);
    const ionosMailSourceSlice = acquisitionPagesSrc.slice(
      ionosMailStart,
      ionosMailEnd
    );
    expect(ionosMailSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(ionosMailSourceSlice).toContain("FREE_TIER.price");
    expect(ionosMailSourceSlice).toContain("PRO_TIER.price");
    expect(ionosMailSourceSlice).toContain("MANAGED_TIER.price");

    const ionosMailCompareJson = JSON.stringify(ionosMailCompare);
    for (const literal of ionosMailCompareJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(ionosMailCompareJson).not.toMatch(
      /gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|twilio|cloudflare\s+email\s+routing|improvmx|forward\s*email|google\s+workspace|microsoft\s+365|office\s+365|hosted\s+exchange|microsoft\s+exchange|outlook|proton\s*mail|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace|emailsrvr\.com|namecheap|privateemail|registrar-servers\.com|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos\.(?:com|co\.uk|de|fr|es|ca)|webmail\.ionos\.com|1&1|1and1(?:\.(?:com|co\.uk|de))?|perfora\.net|kundenserver\.de|united\s+internet|strato|fasthosts|arsys|gmx|web\.de|mail\.com|open-xchange|hostinger|hostgator|bluehost|wordpress\.com|name\.com|godaddy|network\s+solutions/i
    );
    expect(ionosMailCompareJson).not.toMatch(
      /[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/
    );
    expect(ionosMailCompareJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(ionosMailCompareJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(ionosMailCompareJson).toMatch(/IONOS Mail/i);
    expect(ionosMailCompareJson).toMatch(/CalDAV\/CardDAV/i);
    expect(ionosMailCompareJson).toMatch(/Phase 2 roadmap/i);
    expect(ionosMailCompareJson).toMatch(/shared IP pool/i);

    const lifecycleUseCase = getUseCasePage(
      "customer-onboarding-and-lifecycle-email-ops"
    );
    expect(lifecycleUseCase).toBeDefined();
    expect(lifecycleUseCase.title.length).toBeLessThanOrEqual(48);
    expect(lifecycleUseCase.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${lifecycleUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(lifecycleUseCase.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(lifecycleUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(lifecycleUseCase.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(lifecycleUseCase.ogBadges).toHaveLength(3);
    for (const badge of lifecycleUseCase.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(lifecycleUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(lifecycleUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(lifecycleUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/spam-and-routing#simulator",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/compare/unlimited-mailboxes-vs-shared-aliases",
    ]);
    expect(lifecycleUseCase.codeBlock?.code).toContain('domain: "example.com"');
    for (const boxName of [
      "welcome",
      "onboarding",
      "success",
      "renewals",
      "handoff",
    ]) {
      expect(lifecycleUseCase.codeBlock?.code).toContain(`name: "${boxName}"`);
    }
    expect(lifecycleUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(lifecycleUseCase.codeBlock.code)
      )
    ).not.toThrow();

    const lifecycleStart = acquisitionPagesSrc.indexOf(
      'slug: "customer-onboarding-and-lifecycle-email-ops"'
    );
    const lifecycleEnd = acquisitionPagesSrc.indexOf(
      'slug: "b2b-sales-and-partner-inbox-ops"',
      lifecycleStart
    );
    expect(lifecycleStart).toBeGreaterThan(-1);
    expect(lifecycleEnd).toBeGreaterThan(lifecycleStart);
    const lifecycleSourceSlice = acquisitionPagesSrc.slice(
      lifecycleStart,
      lifecycleEnd
    );
    expect(lifecycleSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(lifecycleSourceSlice).toContain("FREE_TIER.price");
    expect(lifecycleSourceSlice).toContain("PRO_TIER.price");
    expect(lifecycleSourceSlice).toContain("MANAGED_TIER.price");

    const lifecycleUseCaseJson = JSON.stringify(lifecycleUseCase);
    for (const literal of lifecycleUseCaseJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(lifecycleUseCaseJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(lifecycleUseCaseJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(lifecycleUseCaseJson).not.toMatch(
      /\b(?:sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|hubspot|intercom)\b/i
    );
    expect(lifecycleUseCaseJson).toMatch(/not a marketing drip/i);
    expect(lifecycleUseCaseJson).toMatch(/Phase 2 roadmap/i);

    const b2bPartnerUseCase = getUseCasePage("b2b-sales-and-partner-inbox-ops");
    expect(b2bPartnerUseCase).toBeDefined();
    expect(b2bPartnerUseCase.title.length).toBeLessThanOrEqual(48);
    expect(b2bPartnerUseCase.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${b2bPartnerUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(b2bPartnerUseCase.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(b2bPartnerUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(b2bPartnerUseCase.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(b2bPartnerUseCase.ogBadges).toHaveLength(3);
    for (const badge of b2bPartnerUseCase.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(b2bPartnerUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(b2bPartnerUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(b2bPartnerUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/spam-and-routing#simulator",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/api#api-webhook-reference-builder",
    ]);
    expect(b2bPartnerUseCase.codeBlock?.code).toContain('domain: "example.com"');
    for (const boxName of [
      "partners",
      "alliances",
      "deals",
      "rfp",
      "procurement",
    ]) {
      expect(b2bPartnerUseCase.codeBlock?.code).toContain(`name: "${boxName}"`);
    }
    expect(b2bPartnerUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(b2bPartnerUseCase.codeBlock.code)
      )
    ).not.toThrow();

    const b2bPartnerStart = acquisitionPagesSrc.indexOf(
      'slug: "b2b-sales-and-partner-inbox-ops"'
    );
    const b2bPartnerEnd = acquisitionPagesSrc.indexOf(
      'slug: "recruiting-and-hiring-inbox-ops"',
      b2bPartnerStart
    );
    expect(b2bPartnerStart).toBeGreaterThan(-1);
    expect(b2bPartnerEnd).toBeGreaterThan(b2bPartnerStart);
    const b2bPartnerSourceSlice = acquisitionPagesSrc.slice(
      b2bPartnerStart,
      b2bPartnerEnd
    );
    expect(b2bPartnerSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(b2bPartnerSourceSlice).toContain("FREE_TIER.price");
    expect(b2bPartnerSourceSlice).toContain("PRO_TIER.price");
    expect(b2bPartnerSourceSlice).toContain("MANAGED_TIER.price");

    const b2bPartnerUseCaseJson = JSON.stringify(b2bPartnerUseCase);
    for (const literal of b2bPartnerUseCaseJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(b2bPartnerUseCaseJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(b2bPartnerUseCaseJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(b2bPartnerUseCaseJson).not.toMatch(
      /\b(?:cold\s+(?:email|outreach)|lead\s+scrap\w*|mass[- ]blast|inbox\s+warm[- ]?up|mailbox\s+rotation|automated\s+prospecting|drip\s+campaign)\b/i
    );
    expect(b2bPartnerUseCaseJson).not.toMatch(
      /\b(?:salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze)\b/i
    );
    expect(b2bPartnerUseCaseJson).toMatch(/not an outbound sales sequencer/i);
    expect(b2bPartnerUseCaseJson).toMatch(/shared IP pool/i);
    expect(b2bPartnerUseCaseJson).toMatch(/Phase 2 roadmap/i);

    const recruitingUseCase = getUseCasePage(
      "recruiting-and-hiring-inbox-ops"
    );
    expect(recruitingUseCase).toBeDefined();
    expect(recruitingUseCase.title.length).toBeLessThanOrEqual(48);
    expect(recruitingUseCase.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${recruitingUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(recruitingUseCase.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(recruitingUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(recruitingUseCase.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(recruitingUseCase.ogBadges).toHaveLength(3);
    for (const badge of recruitingUseCase.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(recruitingUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(recruitingUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(recruitingUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/spam-and-routing#simulator",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/api#api-webhook-reference-builder",
    ]);
    expect(recruitingUseCase.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    for (const boxName of [
      "careers",
      "jobs",
      "hiring",
      "interviews",
      "talent",
    ]) {
      expect(recruitingUseCase.codeBlock?.code).toContain(
        `name: "${boxName}"`
      );
    }
    expect(recruitingUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(recruitingUseCase.codeBlock.code)
      )
    ).not.toThrow();

    const recruitingStart = acquisitionPagesSrc.indexOf(
      'slug: "recruiting-and-hiring-inbox-ops"'
    );
    const recruitingEnd = acquisitionPagesSrc.indexOf(
      'slug: "legal-and-finance-ops-inbox-routing"',
      recruitingStart
    );
    expect(recruitingStart).toBeGreaterThan(-1);
    expect(recruitingEnd).toBeGreaterThan(recruitingStart);
    const recruitingSourceSlice = acquisitionPagesSrc.slice(
      recruitingStart,
      recruitingEnd
    );
    expect(recruitingSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(recruitingSourceSlice).toContain("FREE_TIER.price");
    expect(recruitingSourceSlice).toContain("PRO_TIER.price");
    expect(recruitingSourceSlice).toContain("MANAGED_TIER.price");

    const recruitingUseCaseJson = JSON.stringify(recruitingUseCase);
    for (const literal of recruitingUseCaseJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(recruitingUseCaseJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|EEOC|OFCCP|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(recruitingUseCaseJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(recruitingUseCaseJson).not.toMatch(
      /\b(?:cold\s+(?:email|outreach|candidate)|candidate\s+scrap\w*|lead\s+scrap\w*|mass[- ]blast|inbox\s+warm[- ]?up|mailbox\s+rotation|automated\s+(?:outreach|prospecting)|drip\s+campaign)\b/i
    );
    expect(recruitingUseCaseJson).not.toMatch(
      /\b(?:greenhouse|lever|ashby|workday|linkedin|indeed|icims|bamboohr|jazzhr|smartrecruiters|recruitee|rippling|gem\.com|seekout|salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze)\b/i
    );
    expect(recruitingUseCaseJson).toMatch(
      /not an applicant tracking system/i
    );
    expect(recruitingUseCaseJson).toMatch(/shared IP pool/i);
    expect(recruitingUseCaseJson).toMatch(/Phase 2 roadmap/i);

    const legalFinanceUseCase = getUseCasePage(
      "legal-and-finance-ops-inbox-routing"
    );
    expect(legalFinanceUseCase).toBeDefined();
    expect(legalFinanceUseCase.title.length).toBeLessThanOrEqual(48);
    expect(legalFinanceUseCase.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${legalFinanceUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(legalFinanceUseCase.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(legalFinanceUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(legalFinanceUseCase.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(legalFinanceUseCase.ogBadges).toHaveLength(3);
    for (const badge of legalFinanceUseCase.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(legalFinanceUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(legalFinanceUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(legalFinanceUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/spam-and-routing#simulator",
      "/docs/security#security-architecture-inspector",
      "/docs/api#api-webhook-reference-builder",
    ]);
    expect(legalFinanceUseCase.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    for (const boxName of [
      "billing",
      "invoices",
      "ap",
      "ar",
      "contracts",
      "legal",
      "accounting",
    ]) {
      expect(legalFinanceUseCase.codeBlock?.code).toContain(
        `name: "${boxName}"`
      );
    }
    expect(legalFinanceUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|amazon\.com|amazonaws\.com|amazonses\.com|workmail/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(legalFinanceUseCase.codeBlock.code)
      )
    ).not.toThrow();

    const legalFinanceStart = acquisitionPagesSrc.indexOf(
      'slug: "legal-and-finance-ops-inbox-routing"'
    );
    const legalFinanceEnd = acquisitionPagesSrc.indexOf(
      'slug: "property-management-and-real-estate-team-inboxes"',
      legalFinanceStart
    );
    expect(legalFinanceStart).toBeGreaterThan(-1);
    expect(legalFinanceEnd).toBeGreaterThan(legalFinanceStart);
    const legalFinanceSourceSlice = acquisitionPagesSrc.slice(
      legalFinanceStart,
      legalFinanceEnd
    );
    expect(legalFinanceSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(legalFinanceSourceSlice).toContain("FREE_TIER.price");
    expect(legalFinanceSourceSlice).toContain("PRO_TIER.price");
    expect(legalFinanceSourceSlice).toContain("MANAGED_TIER.price");

    const legalFinanceUseCaseJson = JSON.stringify(legalFinanceUseCase);
    for (const literal of legalFinanceUseCaseJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(legalFinanceUseCaseJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|SOX|FINRA|GLBA|SEC\s*17a-4|EEOC|OFCCP|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(legalFinanceUseCaseJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(legalFinanceUseCaseJson).not.toMatch(
      /\b(?:cold\s+(?:email|outreach)|lead\s+scrap\w*|mass[- ]blast|inbox\s+warm[- ]?up|mailbox\s+rotation|automated\s+prospecting|drip\s+campaign)\b/i
    );
    expect(legalFinanceUseCaseJson).not.toMatch(
      /\b(?:quickbooks|xero|netsuite|intuit|freshbooks|bill\.com|docusign|ironclad|pandadoc|juro|coupa|clio|carta|stripe|ramp|brex|sap|workday|salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|amazon\.com|amazonaws\.com|amazonses\.com|workmail)\b/i
    );
    expect(legalFinanceUseCaseJson).toMatch(
      /does not provide legal advice, tax advice/i
    );
    expect(legalFinanceUseCaseJson).toMatch(/shared IP pool/i);
    expect(legalFinanceUseCaseJson).toMatch(/Phase 2 roadmap/i);

    const propertyManagementUseCase = getUseCasePage(
      "property-management-and-real-estate-team-inboxes"
    );
    expect(propertyManagementUseCase).toBeDefined();
    expect(propertyManagementUseCase.title.length).toBeLessThanOrEqual(48);
    expect(propertyManagementUseCase.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${propertyManagementUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(
      propertyManagementUseCase.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(
      propertyManagementUseCase.metaDescription.length
    ).toBeLessThanOrEqual(160);
    expect(propertyManagementUseCase.ogSubtitle.length).toBeLessThanOrEqual(
      125
    );
    expect(propertyManagementUseCase.ogBadges).toHaveLength(3);
    for (const badge of propertyManagementUseCase.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(propertyManagementUseCase.defaultEstimatorPreset).toBe(
      "growing-team"
    );
    expect(propertyManagementUseCase.secondaryCta.href).toBe(
      "/pricing#estimator"
    );
    expect(propertyManagementUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/spam-and-routing#simulator",
      "/docs/dns",
      "/docs/api#api-webhook-reference-builder",
    ]);
    expect(propertyManagementUseCase.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    for (const boxName of [
      "leasing",
      "maintenance",
      "owners",
      "closings",
      "listings",
      "hoa",
      "bookings",
    ]) {
      expect(propertyManagementUseCase.codeBlock?.code).toContain(
        `name: "${boxName}"`
      );
    }
    expect(propertyManagementUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(propertyManagementUseCase.codeBlock.code)
      )
    ).not.toThrow();

    const propertyMgmtStart = acquisitionPagesSrc.indexOf(
      'slug: "property-management-and-real-estate-team-inboxes"'
    );
    const propertyMgmtEnd = acquisitionPagesSrc.indexOf(
      'slug: "logistics-and-supply-chain-ops-inboxes"',
      propertyMgmtStart
    );
    expect(propertyMgmtStart).toBeGreaterThan(-1);
    expect(propertyMgmtEnd).toBeGreaterThan(propertyMgmtStart);
    const propertyMgmtSourceSlice = acquisitionPagesSrc.slice(
      propertyMgmtStart,
      propertyMgmtEnd
    );
    expect(propertyMgmtSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(propertyMgmtSourceSlice).toContain("FREE_TIER.price");
    expect(propertyMgmtSourceSlice).toContain("PRO_TIER.price");
    expect(propertyMgmtSourceSlice).toContain("MANAGED_TIER.price");

    const propertyMgmtUseCaseJson = JSON.stringify(propertyManagementUseCase);
    for (const literal of propertyMgmtUseCaseJson.match(
      /(?<!\\)\$\d[\d,.]*/g
    ) ?? []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(propertyMgmtUseCaseJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|FHA|RESPA|HUD|MLS|NAR|FAIR\s+HOUSING|EEOC|OFCCP|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(propertyMgmtUseCaseJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(propertyMgmtUseCaseJson).not.toMatch(
      /\b(?:cold\s+(?:email|outreach)|lead\s+scrap\w*|mass[- ]blast|inbox\s+warm[- ]?up|mailbox\s+rotation|automated\s+prospecting|drip\s+campaign)\b/i
    );
    expect(propertyMgmtUseCaseJson).not.toMatch(
      /\b(?:appfolio|buildium|yardi|realpage|entrata|rentmanager|propertyware|doorloop|hemlane|avail|turbotenant|rentredi|stessa|guesty|hostaway|hospitable|airbnb|vrbo|zillow|redfin|realtor\.com|costar|apartments\.com|follow\s*up\s*boss|followupboss|dotloop|skyslope|docusign|kvcore|lofty|salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com)\b/i
    );
    expect(propertyMgmtUseCaseJson).toMatch(
      /does not provide real-estate legal/i
    );
    expect(propertyMgmtUseCaseJson).toMatch(/shared IP pool/i);
    expect(propertyMgmtUseCaseJson).toMatch(/Phase 2 roadmap/i);

    const logisticsUseCase = getUseCasePage(
      "logistics-and-supply-chain-ops-inboxes"
    );
    expect(logisticsUseCase).toBeDefined();
    expect(logisticsUseCase.title.length).toBeLessThanOrEqual(48);
    expect(logisticsUseCase.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${logisticsUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(logisticsUseCase.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(logisticsUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(logisticsUseCase.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(logisticsUseCase.ogBadges).toHaveLength(3);
    for (const badge of logisticsUseCase.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(logisticsUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(logisticsUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(logisticsUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/spam-and-routing#simulator",
      "/docs/dns",
      "/docs/api#api-webhook-reference-builder",
    ]);
    expect(logisticsUseCase.codeBlock?.code).toContain('domain: "example.com"');
    for (const boxName of [
      "dispatch",
      "receiving",
      "customs",
      "claims",
      "carriers",
      "bol",
      "tracking",
    ]) {
      expect(logisticsUseCase.codeBlock?.code).toContain(`name: "${boxName}"`);
    }
    expect(logisticsUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(logisticsUseCase.codeBlock.code)
      )
    ).not.toThrow();

    const logisticsStart = acquisitionPagesSrc.indexOf(
      'slug: "logistics-and-supply-chain-ops-inboxes"'
    );
    const logisticsEnd = acquisitionPagesSrc.indexOf(
      'slug: "nonprofit-and-community-org-domain-inboxes"',
      logisticsStart
    );
    expect(logisticsStart).toBeGreaterThan(-1);
    expect(logisticsEnd).toBeGreaterThan(logisticsStart);
    const logisticsSourceSlice = acquisitionPagesSrc.slice(
      logisticsStart,
      logisticsEnd
    );
    expect(logisticsSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(logisticsSourceSlice).toContain("FREE_TIER.price");
    expect(logisticsSourceSlice).toContain("PRO_TIER.price");
    expect(logisticsSourceSlice).toContain("MANAGED_TIER.price");

    const logisticsUseCaseJson = JSON.stringify(logisticsUseCase);
    for (const literal of logisticsUseCaseJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(logisticsUseCaseJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*(?:9001|270(?:01|17|18))|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|C-?TPAT|CBP|FMCSA|DOT|HAZMAT|ITAR|EAR|EEOC|OFCCP|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i
    );
    expect(logisticsUseCaseJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(logisticsUseCaseJson).not.toMatch(
      /\b(?:cold\s+(?:email|outreach)|lead\s+scrap\w*|load[- ]board\s+scrap\w*|mass[- ]blast|inbox\s+warm[- ]?up|mailbox\s+rotation|automated\s+prospecting|drip\s+campaign)\b/i
    );
    expect(logisticsUseCaseJson).not.toMatch(
      /\b(?:flexport|project44|fourkites|freightos|shipstation|shipbob|fedex|ups|dhl|maersk|samsara|cargowise|descartes|mcleod|turvo|manhattan|truckstop|dat\.com|netsuite|sap|oracle|salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|namecheap\.com|registrar-servers\.com)\b/i
    );
    expect(logisticsUseCaseJson).toMatch(
      /does not provide customs-brokerage legal advice/i
    );
    expect(logisticsUseCaseJson).toMatch(/shared IP pool/i);
    expect(logisticsUseCaseJson).toMatch(/Phase 2 roadmap/i);

    const nonprofitUseCase = getUseCasePage(
      "nonprofit-and-community-org-domain-inboxes"
    );
    expect(nonprofitUseCase).toBeDefined();
    expect(nonprofitUseCase.title.length).toBeLessThanOrEqual(48);
    expect(nonprofitUseCase.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${nonprofitUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(nonprofitUseCase.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(nonprofitUseCase.metaDescription.length).toBeLessThanOrEqual(160);
    expect(nonprofitUseCase.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(nonprofitUseCase.ogBadges).toHaveLength(3);
    for (const badge of nonprofitUseCase.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(nonprofitUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(nonprofitUseCase.secondaryCta.href).toBe("/pricing#estimator");
    expect(nonprofitUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/spam-and-routing#simulator",
      "/docs/dns",
      "/docs/self-hosting",
    ]);
    expect(nonprofitUseCase.codeBlock?.code).toContain('domain: "example.com"');
    for (const boxName of [
      "board",
      "volunteers",
      "donations",
      "events",
      "grants",
      "press",
      "membership",
    ]) {
      expect(nonprofitUseCase.codeBlock?.code).toContain(`name: "${boxName}"`);
    }
    expect(nonprofitUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com|namecheap|privateemail/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(nonprofitUseCase.codeBlock.code)
      )
    ).not.toThrow();

    const nonprofitStart = acquisitionPagesSrc.indexOf(
      'slug: "nonprofit-and-community-org-domain-inboxes"'
    );
    const nonprofitEnd = acquisitionPagesSrc.indexOf(
      'slug: "events-and-hospitality-venue-inboxes"',
      nonprofitStart
    );
    expect(nonprofitStart).toBeGreaterThan(-1);
    expect(nonprofitEnd).toBeGreaterThan(nonprofitStart);
    const nonprofitSourceSlice = acquisitionPagesSrc.slice(
      nonprofitStart,
      nonprofitEnd
    );
    expect(nonprofitSourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(nonprofitSourceSlice).toContain("FREE_TIER.price");
    expect(nonprofitSourceSlice).toContain("PRO_TIER.price");
    expect(nonprofitSourceSlice).toContain("MANAGED_TIER.price");

    const nonprofitUseCaseJson = JSON.stringify(nonprofitUseCase);
    for (const literal of nonprofitUseCaseJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(nonprofitUseCaseJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*(?:9001|270(?:01|17|18))|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|EEOC|OFCCP|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified|501\s*\(?c\)?\s*\(?3\)?|IRS|Form\s+990|tax[- ]exempt\w*|tax[- ]deductible|FEC|CAN-SPAM|nonprofit\s+discount)\b/i
    );
    expect(nonprofitUseCaseJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(nonprofitUseCaseJson).not.toMatch(
      /\b(?:cold\s+(?:donor|outreach|email\w*)|fundraising\s+blast\w*|mass\s+solicitation|contact\s+scrap\w*|donor\s+(?:list\s+)?scrap\w*|lead\s+scrap\w*|mass[- ]blast|inbox\s+warm[- ]?up|mailbox\s+rotation|automated\s+prospecting|drip\s+campaign)\b/i
    );
    expect(nonprofitUseCaseJson).not.toMatch(
      /\b(?:bloomerang|blackbaud|raiser'?s?\s+edge|little\s+green\s+light|donorbox|classy|givebutter|kindful|neon\s+crm|network\s+for\s+good|everyaction|action\s+network|nationbuilder|zeffy|fundraise\s+up|benevity|constant\s+contact|mailchimp|klaviyo|braze|customer\.io|hubspot|intercom|salesforce|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|sendgrid|postmark|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|namecheap\.com|registrar-servers\.com|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space)\b/i
    );
    expect(nonprofitUseCaseJson).toMatch(
      /does not provide charity tax-status, charitable-solicitation, legal, or accounting advice/i
    );
    expect(nonprofitUseCaseJson).toMatch(/shared IP pool/i);
    expect(nonprofitUseCaseJson).toMatch(/Phase 2 roadmap/i);

    const eventsHospitalityUseCase = getUseCasePage(
      "events-and-hospitality-venue-inboxes"
    );
    expect(eventsHospitalityUseCase).toBeDefined();
    expect(eventsHospitalityUseCase.title.length).toBeLessThanOrEqual(48);
    expect(eventsHospitalityUseCase.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${eventsHospitalityUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(
      eventsHospitalityUseCase.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(
      eventsHospitalityUseCase.metaDescription.length
    ).toBeLessThanOrEqual(160);
    expect(eventsHospitalityUseCase.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(eventsHospitalityUseCase.ogBadges).toHaveLength(3);
    for (const badge of eventsHospitalityUseCase.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(eventsHospitalityUseCase.defaultEstimatorPreset).toBe(
      "growing-team"
    );
    expect(eventsHospitalityUseCase.secondaryCta.href).toBe(
      "/pricing#estimator"
    );
    expect(eventsHospitalityUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/spam-and-routing#simulator",
      "/docs/dns",
      "/docs/self-hosting",
    ]);
    expect(eventsHospitalityUseCase.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    for (const boxName of [
      "events",
      "bookings",
      "vendors",
      "speakers",
      "sponsors",
      "tickets",
      "press",
      "catering",
      "concierge",
    ]) {
      expect(eventsHospitalityUseCase.codeBlock?.code).toContain(
        `name: "${boxName}"`
      );
    }
    expect(eventsHospitalityUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com|namecheap|privateemail|titan|flock|neo\.space/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(eventsHospitalityUseCase.codeBlock.code)
      )
    ).not.toThrow();

    const eventsHospitalityStart = acquisitionPagesSrc.indexOf(
      'slug: "events-and-hospitality-venue-inboxes"'
    );
    const eventsHospitalityEnd = acquisitionPagesSrc.indexOf(
      'slug: "education-and-training-academy-domain-inboxes"',
      eventsHospitalityStart
    );
    expect(eventsHospitalityStart).toBeGreaterThan(-1);
    expect(eventsHospitalityEnd).toBeGreaterThan(eventsHospitalityStart);
    const eventsHospitalitySourceSlice = acquisitionPagesSrc.slice(
      eventsHospitalityStart,
      eventsHospitalityEnd
    );
    expect(eventsHospitalitySourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(eventsHospitalitySourceSlice).toContain("FREE_TIER.price");
    expect(eventsHospitalitySourceSlice).toContain("PRO_TIER.price");
    expect(eventsHospitalitySourceSlice).toContain("MANAGED_TIER.price");

    const eventsHospitalityJson = JSON.stringify(eventsHospitalityUseCase);
    for (const literal of eventsHospitalityJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(eventsHospitalityJson).not.toMatch(
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*(?:9001|270(?:01|17|18))|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|EEOC|OFCCP|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified|ADA|OSHA|FDA|ABC\s+license)\b/i
    );
    expect(eventsHospitalityJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(eventsHospitalityJson).not.toMatch(
      /\b(?:cold\s+(?:attendee|sponsor|outreach|email\w*)|promotional\s+blast\w*|attendee\s+(?:list\s+)?scrap\w*|sponsor\s+(?:list\s+)?scrap\w*|contact\s+scrap\w*|lead\s+scrap\w*|mass[- ]blast|inbox\s+warm[- ]?up|mailbox\s+rotation|automated\s+prospecting|drip\s+campaign)\b/i
    );
    expect(eventsHospitalityJson).not.toMatch(
      /\b(?:eventbrite|luma|cvent|bizzabo|splash|hopin|ticketmaster|opentable|resy|sevenrooms|toast|tripleseat|honeybook|dubsado|cloudbeds|mews|airbnb|vrbo|booking\.com|expedia|constant\s+contact|mailchimp|klaviyo|braze|customer\.io|hubspot|intercom|salesforce|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|sendgrid|postmark|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|namecheap\.com|registrar-servers\.com|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|ionos\.(?:com|co\.uk|de|fr|es|ca)|1&1|1and1(?:\.(?:com|co\.uk|de))?|perfora\.net|kundenserver\.de|united\s+internet)\b/i
    );
    expect(eventsHospitalityJson).toMatch(
      /does not provide payment-card handling, health-code, food-safety, liquor-licensing, accessibility, venue-permitting, legal, or tax advice/i
    );
    expect(eventsHospitalityJson).toMatch(/shared IP pool/i);
    expect(eventsHospitalityJson).toMatch(/Phase 2 roadmap/i);

    const educationAcademyUseCase = getUseCasePage(
      "education-and-training-academy-domain-inboxes"
    );
    expect(educationAcademyUseCase).toBeDefined();
    expect(educationAcademyUseCase.title.length).toBeLessThanOrEqual(48);
    expect(educationAcademyUseCase.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      `${educationAcademyUseCase.metaTitle} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(
      educationAcademyUseCase.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(educationAcademyUseCase.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(educationAcademyUseCase.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(educationAcademyUseCase.ogBadges).toHaveLength(3);
    for (const badge of educationAcademyUseCase.ogBadges) {
      expect(badge.length).toBeLessThanOrEqual(22);
    }
    expect(educationAcademyUseCase.defaultEstimatorPreset).toBe("growing-team");
    expect(educationAcademyUseCase.secondaryCta.href).toBe(
      "/pricing#estimator"
    );
    expect(educationAcademyUseCase.relatedLinks.map((l) => l.href)).toEqual([
      "/pricing#estimator",
      "/docs#playground",
      "/docs/spam-and-routing#simulator",
      "/docs/dns",
      "/docs/self-hosting",
    ]);
    expect(educationAcademyUseCase.codeBlock?.code).toContain(
      'domain: "example.com"'
    );
    for (const boxName of [
      "admissions",
      "cohorts",
      "instructors",
      "mentors",
      "alumni",
      "billing",
      "support",
      "partnerships",
    ]) {
      expect(educationAcademyUseCase.codeBlock?.code).toContain(
        `name: "${boxName}"`
      );
    }
    expect(educationAcademyUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com|namecheap|privateemail|titan|flock|neo\.space|ionos|1&1|1and1|perfora\.net|kundenserver\.de/i
    );
    expect(() =>
      parseMailConfig(
        parseDefineMailConfigSnippet(educationAcademyUseCase.codeBlock.code)
      )
    ).not.toThrow();

    const educationAcademyStart = acquisitionPagesSrc.indexOf(
      'slug: "education-and-training-academy-domain-inboxes"'
    );
    const educationAcademyEnd = acquisitionPagesSrc.indexOf(
      "const COMPARE_PAGE_MAP",
      educationAcademyStart
    );
    expect(educationAcademyStart).toBeGreaterThan(-1);
    expect(educationAcademyEnd).toBeGreaterThan(educationAcademyStart);
    const educationAcademySourceSlice = acquisitionPagesSrc.slice(
      educationAcademyStart,
      educationAcademyEnd
    );
    expect(educationAcademySourceSlice).not.toMatch(/(?<!\\)\$\d/);
    expect(educationAcademySourceSlice).toContain("FREE_TIER.price");
    expect(educationAcademySourceSlice).toContain("PRO_TIER.price");
    expect(educationAcademySourceSlice).toContain("MANAGED_TIER.price");

    const educationAcademyJson = JSON.stringify(educationAcademyUseCase);
    for (const literal of educationAcademyJson.match(/(?<!\\)\$\d[\d,.]*/g) ??
      []) {
      expect(new Set(["$0", "$8", "$80"]).has(literal)).toBe(true);
    }
    expect(educationAcademyJson).not.toMatch(
      /\b(?:FERPA|COPPA|CIPA|Title\s+(?:IV|IX)|FAFSA|SEVIS|HEOA|accredit\w*|SOC\s*[123]|ISO(?:\/IEC)?\s*(?:9001|270(?:01|17|18))|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|EEOC|OFCCP|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified|ADA|Section\s+508)\b/i
    );
    expect(educationAcademyJson).not.toMatch(
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i
    );
    expect(educationAcademyJson).not.toMatch(
      /\b(?:cold\s+(?:student|lead|applicant|outreach|email\w*)|promotional\s+blast\w*|student\s+(?:list\s+)?scrap\w*|contact\s+scrap\w*|lead\s+scrap\w*|mass[- ]blast|inbox\s+warm[- ]?up|mailbox\s+rotation|automated\s+prospecting|drip\s+campaign)\b/i
    );
    expect(educationAcademyJson).not.toMatch(
      /\b(?:canvas|instructure|blackboard|moodle|brightspace|d2l|schoology|powerschool|infinite\s+campus|clever|classlink|google\s+classroom|teachable|thinkific|kajabi|podia|skool|circle\.so|maven|udemy|coursera|edx|ellucian|slate\s+crm|populi|gradescope|turnitin|constant\s+contact|mailchimp|klaviyo|braze|customer\.io|hubspot|intercom|salesforce|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|sendgrid|postmark|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|namecheap\.com|registrar-servers\.com|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|ionos\.(?:com|co\.uk|de|fr|es|ca)|1&1|1and1(?:\.(?:com|co\.uk|de))?|perfora\.net|kundenserver\.de|united\s+internet)\b/i
    );
    expect(educationAcademyJson).toMatch(
      /does not provide student-privacy regulatory attestations, child-privacy compliance certifications, institutional credentialing, financial-aid administration, academic-records custody, legal, or tax advice/i
    );
    expect(educationAcademyJson).toMatch(/shared IP pool/i);
    expect(educationAcademyJson).toMatch(/Phase 2 roadmap/i);

    expect(devAgenciesUseCase.codeBlock?.code).not.toMatch(
      /apiKey|gmail\.com|fastmail|zoho/i
    );
    expect(JSON.stringify(devAgenciesUseCase)).not.toMatch(
      /gmail\.com|fastmail|zoho/i
    );
    expect(JSON.stringify(devAgenciesUseCase)).toContain("domain.ownerId");

    // Verify new codeBlock configs validate strictly against @hustlemail/config
    for (const sampleConfig of [
      {
        domain: "example.com",
        boxes: [
          { name: "incidents", displayName: "Incident Response", type: "shared" },
          { name: "oncall", displayName: "On-Call Rotation", type: "shared" },
          { name: "alerts", displayName: "Automated Alerts", type: "shared" },
          { name: "status", displayName: "Status Updates", type: "shared" },
          { name: "postmortem", displayName: "Postmortems", type: "shared" },
          { name: "ops", displayName: "Platform Ops", type: "shared" },
        ],
        routes: {
          incidents: ["incidents", "oncall"],
          oncall: ["oncall"],
          alerts: ["alerts", "ops"],
          status: ["status", "incidents"],
          postmortem: ["postmortem", "ops"],
          ops: ["ops"],
          "*": ["ops"],
        },
        spam: {
          provider: "openrouter",
          model: "meta-llama/llama-3.2-3b-instruct:free",
          threshold: 0.75,
        },
        attachments: {
          maxSize: "10mb",
          largeFileStrategy: "store",
          storageProvider: "convex",
        },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          "founder",
          { name: "support", displayName: "Support Desk", type: "shared" },
          { name: "billing", displayName: "Billing Desk", type: "shared" },
          { name: "ops", displayName: "Operations", type: "shared" },
          { name: "security", displayName: "Security", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["founder"] },
        ],
        routes: {
          support: ["support", "ops"],
          billing: ["billing", "founder"],
          security: ["security", "ops"],
          "*": ["ops"],
        },
        spam: {
          provider: "openrouter",
          model: "meta-llama/llama-3.2-3b-instruct:free",
          threshold: 0.7,
        },
        attachments: {
          maxSize: "10mb",
          largeFileStrategy: "store",
          storageProvider: "convex",
        },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          { name: "security", displayName: "Security Response", type: "shared" },
          { name: "dmarc", displayName: "DMARC Reports", type: "shared" },
          { name: "abuse", displayName: "Abuse Desk", type: "shared" },
          { name: "privacy", displayName: "Privacy Requests", type: "shared" },
          { name: "legal", displayName: "Legal Notices", type: "shared" },
          { name: "postmaster", displayName: "Postmaster", type: "shared" },
        ],
        routes: {
          security: ["security"],
          dmarc: ["dmarc"],
          abuse: ["abuse", "security"],
          privacy: ["privacy", "legal"],
          legal: ["legal"],
          postmaster: ["postmaster", "security"],
          "*": ["postmaster"],
        },
        spam: {
          provider: "openrouter",
          model: "meta-llama/llama-3.2-3b-instruct:free",
          threshold: 0.8,
        },
        attachments: {
          maxSize: "10mb",
          largeFileStrategy: "store",
          storageProvider: "convex",
        },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          "founder",
          { name: "support", type: "shared" },
          { name: "billing", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["founder"] },
        ],
        routes: { support: ["support", "founder"], billing: ["billing"], "*": ["founder"] },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          "founder",
          { name: "advisory", type: "shared" },
          { name: "billing", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["founder"] },
        ],
        routes: { advisory: ["advisory", "founder"], billing: ["billing"], "*": ["founder"] },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          "founder",
          { name: "support", type: "shared" },
          { name: "billing", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["founder"] },
        ],
        routes: { support: ["support", "founder"], billing: ["billing"], "*": ["support"] },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          { name: "orders", displayName: "Order Fulfillment", type: "shared" },
          { name: "support", displayName: "Customer Support", type: "shared" },
          { name: "returns", displayName: "Returns Desk", type: "shared" },
          { name: "wholesale", displayName: "Wholesale & B2B", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["support"] },
        ],
        routes: {
          orders: ["orders", "support"],
          support: ["support"],
          returns: ["returns", "support"],
          wholesale: ["wholesale"],
          "*": ["support"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          "founder",
          { name: "support", displayName: "Support Desk", type: "shared" },
          { name: "billing", displayName: "Billing Desk", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["founder"] },
        ],
        routes: {
          support: ["support", "founder"],
          billing: ["billing"],
          "*": ["founder"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          { name: "security", displayName: "Security Response", type: "shared" },
          { name: "maintainers", displayName: "Core Maintainers", type: "shared" },
          { name: "releases", displayName: "Release Ops", type: "shared" },
          { name: "sponsors", displayName: "Sponsorships", type: "shared" },
          { name: "press", type: "alias", forwardTo: ["maintainers"] },
        ],
        routes: {
          security: ["security"],
          maintainers: ["maintainers"],
          releases: ["releases", "maintainers"],
          sponsors: ["sponsors", "maintainers"],
          "*": ["maintainers"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          "founder",
          { name: "support", displayName: "Support Desk", type: "shared" },
          { name: "billing", displayName: "Billing Desk", type: "shared" },
          { name: "security", displayName: "Security", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["founder"] },
        ],
        routes: {
          support: ["support", "founder"],
          billing: ["billing"],
          security: ["security"],
          "*": ["founder"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          { name: "support", displayName: "Customer Support", type: "shared" },
          { name: "billing", displayName: "Billing & Renewals", type: "shared" },
          { name: "founders", displayName: "Founders Desk", type: "shared" },
          { name: "security", displayName: "Security Intake", type: "shared" },
          { name: "deals", type: "alias", forwardTo: ["founders"] },
        ],
        routes: {
          support: ["support"],
          billing: ["billing", "founders"],
          founders: ["founders"],
          security: ["security", "founders"],
          "*": ["support"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          "founder",
          { name: "support", displayName: "Support Desk", type: "shared" },
          { name: "billing", displayName: "Billing Desk", type: "shared" },
          { name: "security", displayName: "Security", type: "shared" },
          { name: "ops", displayName: "Operations", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["founder"] },
        ],
        routes: {
          support: ["support", "ops"],
          billing: ["billing", "founder"],
          security: ["security", "ops"],
          "*": ["ops"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          { name: "agent", displayName: "AI Agent Intake", type: "shared" },
          { name: "triage", displayName: "Automated Triage", type: "shared" },
          { name: "webhooks", displayName: "Webhook Alerts", type: "shared" },
          { name: "ops", displayName: "Operations", type: "shared" },
          { name: "approvals", displayName: "Human Approvals", type: "shared" },
        ],
        routes: {
          agent: ["agent", "triage"],
          triage: ["triage"],
          webhooks: ["webhooks", "ops"],
          approvals: ["approvals", "ops"],
          "*": ["triage"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          "founder",
          { name: "support", displayName: "Support Desk", type: "shared" },
          { name: "billing", displayName: "Billing Desk", type: "shared" },
          { name: "ops", displayName: "Operations", type: "shared" },
          { name: "security", displayName: "Security", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["founder"] },
        ],
        routes: {
          support: ["support", "ops"],
          billing: ["billing", "founder"],
          security: ["security", "ops"],
          "*": ["ops"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          { name: "hello", displayName: "General Inquiries", type: "shared" },
          { name: "support", displayName: "Customer Support", type: "shared" },
          { name: "billing", displayName: "Billing & Invoices", type: "shared" },
          { name: "ops", displayName: "Operations", type: "shared" },
          { name: "alerts", displayName: "System Alerts", type: "shared" },
        ],
        routes: {
          hello: ["hello", "ops"],
          support: ["support", "ops"],
          billing: ["billing", "ops"],
          alerts: ["alerts", "ops"],
          "*": ["hello"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          "founder",
          { name: "support", displayName: "Support Desk", type: "shared" },
          { name: "billing", displayName: "Billing Desk", type: "shared" },
          { name: "ops", displayName: "Operations", type: "shared" },
          { name: "security", displayName: "Security", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["founder"] },
        ],
        routes: {
          support: ["support", "ops"],
          billing: ["billing", "founder"],
          security: ["security", "ops"],
          "*": ["ops"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
      {
        domain: "example.com",
        boxes: [
          { name: "founders", displayName: "Founders", type: "shared" },
          { name: "hello", type: "alias", forwardTo: ["founders"] },
          { name: "support", displayName: "Customer Support", type: "shared" },
          { name: "billing", displayName: "Billing & Finance", type: "shared" },
          { name: "security", displayName: "Security Intake", type: "shared" },
        ],
        routes: {
          founders: ["founders"],
          support: ["support", "founders"],
          billing: ["billing", "founders"],
          security: ["security", "founders"],
          "*": ["founders"],
        },
        spam: { provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7 },
        attachments: { maxSize: "10mb", largeFileStrategy: "store", storageProvider: "convex" },
        outbound: { provider: "resend" },
      },
    ]) {
      expect(() => parseMailConfig(sampleConfig)).not.toThrow();
    }

    // Verify hub quick-scenario jump strip Server Component on /compare & /use-cases
    const stripSrc = readFileSync(
      join(WEB_ROOT, "components/marketing/estimator-scenario-strip.tsx"),
      "utf8"
    );
    const stripCodeOnly = stripSrc
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(stripCodeOnly).not.toMatch(/["']use client["']/);
    expect(stripSrc).toContain("buildMailboxEstimatorShareUrl");
    expect(stripSrc).toContain("calculateMailboxEstimate");
    expect(stripSrc).toContain("ESTIMATOR_PRESETS");
    expect(stripSrc).toContain("Jump straight into a pre-filled cost scenario");
    expect(stripSrc).not.toMatch(/\$\d/);

    const compareHubSrc = readFileSync(
      join(WEB_ROOT, "app/compare/page.tsx"),
      "utf8"
    );
    const useCasesHubSrc = readFileSync(
      join(WEB_ROOT, "app/use-cases/page.tsx"),
      "utf8"
    );
    expect(compareHubSrc).toContain("<EstimatorScenarioStrip");
    expect(useCasesHubSrc).toContain("<EstimatorScenarioStrip");

    // Verify canonical pricing share paths for all 3 presets
    expect(
      new URL(
        buildMailboxEstimatorShareUrl(getEstimatorPreset("solo-founder"), "/pricing")
      ).pathname +
        new URL(
          buildMailboxEstimatorShareUrl(getEstimatorPreset("solo-founder"), "/pricing")
        ).search +
        new URL(
          buildMailboxEstimatorShareUrl(getEstimatorPreset("solo-founder"), "/pricing")
        ).hash
    ).toBe("/pricing#estimator");
    expect(
      new URL(
        buildMailboxEstimatorShareUrl(getEstimatorPreset("growing-team"), "/pricing")
      ).pathname +
        new URL(
          buildMailboxEstimatorShareUrl(getEstimatorPreset("growing-team"), "/pricing")
        ).search +
        new URL(
          buildMailboxEstimatorShareUrl(getEstimatorPreset("growing-team"), "/pricing")
        ).hash
    ).toBe("/pricing?preset=growing-team#estimator");
    expect(
      new URL(
        buildMailboxEstimatorShareUrl(
          getEstimatorPreset("agency-multi-domain"),
          "/pricing"
        )
      ).pathname +
        new URL(
          buildMailboxEstimatorShareUrl(
            getEstimatorPreset("agency-multi-domain"),
            "/pricing"
          )
        ).search +
        new URL(
          buildMailboxEstimatorShareUrl(
            getEstimatorPreset("agency-multi-domain"),
            "/pricing"
          )
        ).hash
    ).toBe("/pricing?preset=agency-multi-domain#estimator");

    // Verify AcquisitionArticle mounts preset-matched <MailboxEstimator /> and MailboxEstimator stays force-static safe + WCAG 2.4.11 onBlur
    const articleSrc = readFileSync(
      join(WEB_ROOT, "components/marketing/acquisition-article.tsx"),
      "utf8"
    );
    expect(articleSrc).toContain("<MailboxEstimator");
    expect(articleSrc).toContain("defaultPresetId={page.defaultEstimatorPreset}");
    expect(articleSrc).toContain("sharePath={pagePath}");

    const estimatorSrc = readFileSync(
      join(WEB_ROOT, "components/marketing/mailbox-estimator.tsx"),
      "utf8"
    );
    expect(estimatorSrc).not.toMatch(/\buseSearchParams\b/);
    expect(estimatorSrc).not.toMatch(/\bwindow\.location\.href\b/);
    expect(estimatorSrc).toContain("window.location.search");
    expect(estimatorSrc).toContain('aria-live="polite"');
    expect(estimatorSrc).toContain("estimator-copy-link");
    expect(estimatorSrc).toContain("estimator-copy-markdown");
    expect(estimatorSrc).toContain("estimator-copy-fallback-input");
    expect(estimatorSrc).toContain("estimator-copy-fallback-textarea");
    expect(estimatorSrc).toContain("readOnly");
    expect(estimatorSrc).toContain("onBlur={handleFallbackContainerBlur}");
    expect(estimatorSrc).toContain("e.currentTarget.contains(nextFocused)");
    expect(estimatorSrc).toContain("document.hasFocus()");

    const maliciousSlugs = [
      "unknown-slug",
      "__proto__",
      "constructor",
      "toString",
      "hasOwnProperty",
      "../pricing",
      "<script>alert(1)</script>",
      "",
    ];
    for (const bad of maliciousSlugs) {
      expect(getComparePage(bad)).toBeUndefined();
      expect(getUseCasePage(bad)).toBeUndefined();
      expect(() =>
        createDetailOgImages("compare", bad, "Bad")
      ).toThrow();
    }

    expect(compareDetailRoute.dynamic).toBe("force-static");
    expect(compareDetailRoute.dynamicParams).toBe(false);
    expect(compareDetailRoute.generateStaticParams()).toEqual(
      COMPARE_SLUGS.map((slug) => ({ slug }))
    );

    expect(useCaseDetailRoute.dynamic).toBe("force-static");
    expect(useCaseDetailRoute.dynamicParams).toBe(false);
    expect(useCaseDetailRoute.generateStaticParams()).toEqual(
      USE_CASE_SLUGS.map((slug) => ({ slug }))
    );

    expect(privacyPageRoute.dynamic).toBe("force-static");
    expect(termsPageRoute.dynamic).toBe("force-static");
  });
});

describe("SEO metadata, route-specific OG/Twitter cards, and canonical parity", () => {
  test("createPageMetadata preserves defaults, handles route-specific PNG descriptors, and normalizes trailing slashes", () => {
    const defaultMeta = createPageMetadata({
      title: "Pricing",
      description: "Desc",
      path: "/pricing",
    });
    expect(defaultMeta.openGraph?.images).toEqual([DEFAULT_OG_IMAGE]);
    expect(defaultMeta.twitter?.images).toEqual([DEFAULT_OG_IMAGE.url]);

    const routeImages = createRouteOgImages("compare", "Compare HustleMail");
    const routeMeta = createPageMetadata({
      title: "Compare",
      description: "Compare models",
      path: "/compare/",
      ...routeImages,
    });
    expect(routeMeta.alternates?.canonical).toBe("/compare");
    expect(routeMeta.openGraph?.url).toBe("/compare");
    expect(routeMeta.openGraph?.siteName).toBe("HustleMail");
    expect(routeMeta.openGraph?.images).toEqual([
      {
        url: "/compare/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Compare HustleMail",
        type: "image/png",
      },
    ]);
    expect(routeMeta.twitter?.images).toEqual([
      {
        url: "/compare/twitter-image",
        width: 1200,
        height: 630,
        alt: "Compare HustleMail",
        type: "image/png",
      },
    ]);

    // When only ogImage is provided, twitter.images falls back to ogImage (never DEFAULT_OG_IMAGE)
    const ogOnlyMeta = createPageMetadata({
      title: "Demo",
      description: "Live demo",
      path: "/demo/",
      ogImage: routeImages.ogImage,
    });
    expect(ogOnlyMeta.twitter?.images).toEqual([routeImages.ogImage]);

    expect(normalizeCanonicalPath("/")).toBe("/");
    expect(normalizeCanonicalPath("/use-cases///")).toBe("/use-cases");
  });

  test("all 63 sitemap URLs match normalized canonical paths cleanly", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toHaveLength(63);
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-ionos-mail`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/education-and-training-academy-domain-inboxes`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-titan-email`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/events-and-hospitality-venue-inboxes`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-namecheap-private-email`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/nonprofit-and-community-org-domain-inboxes`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-rackspace-email`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/logistics-and-supply-chain-ops-inboxes`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-amazon-workmail`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/property-management-and-real-estate-team-inboxes`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-aws-ses-inbound`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/legal-and-finance-ops-inbox-routing`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-sendgrid-inbound-parse`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/recruiting-and-hiring-inbox-ops`
    );
    expect(urls).toContain(`${SITE_URL}/compare/hustlemail-vs-postmark-inbound`);
    expect(urls).toContain(
      `${SITE_URL}/use-cases/b2b-sales-and-partner-inbox-ops`
    );
    expect(urls).toContain(`${SITE_URL}/compare/hustlemail-vs-mailgun-routes`);
    expect(urls).toContain(
      `${SITE_URL}/use-cases/customer-onboarding-and-lifecycle-email-ops`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-purelymail-for-domains`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/incident-response-and-oncall-alert-inboxes`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-mxroute-for-domains`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/security-and-compliance-domain-email`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-migadu-for-domains`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/startup-domain-email-migration`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/self-hosted-oss-vs-managed-pro-email`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/custom-domain-email-vs-gmail-aliases`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-cloudflare-email-routing`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-improvmx-forwarding`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-forwardemail`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-fastmail-for-teams`
    );
    expect(urls).toContain(
      `${SITE_URL}/compare/hustlemail-vs-zoho-mail-for-teams`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/saas-transactional-and-team-domain-email`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/consultants-and-fractional-executives`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/ecommerce-and-local-business-domain-email`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/open-source-maintainers-and-dev-communities`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/bootstrapped-saas-and-micro-acquisitions`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/ai-agent-and-automation-inboxes`
    );
    expect(urls).toContain(
      `${SITE_URL}/use-cases/dev-agencies-and-client-handovers`
    );
    expect(urls).toContain(`${SITE_URL}/docs`);
    expect(urls).toContain(`${SITE_URL}/docs/dns`);
    expect(urls).toContain(`${SITE_URL}/docs/spam-and-routing`);
    expect(urls).toContain(`${SITE_URL}/docs/deliverability`);
    expect(urls).toContain(`${SITE_URL}/docs/security`);
    expect(urls).toContain(`${SITE_URL}/docs/self-hosting`);
    expect(urls).toContain(`${SITE_URL}/docs/api`);
    expect(urls).toContain(`${SITE_URL}/docs/cli`);
    for (const url of urls) {
      const parsed = new URL(url);
      expect(parsed.origin).toBe(SITE_URL);
      const canonical = normalizeCanonicalPath(parsed.pathname);
      const expected = canonical === "/" ? SITE_URL : `${SITE_URL}${canonical}`;
      expect(url).toBe(expected);
    }
  });

  test("all 62 non-home pages wire unique canonical route-specific OG/Twitter PNG metadata and fail closed on unknown slugs", async () => {
    expect(docsPageRoute.dynamic).toBe("force-static");
    expect(docsPageRoute.metadata.openGraph?.images?.[0]?.alt).toBe(DOCS_OG_ALT);
    expect(docsOgRoute.alt).toBe(DOCS_OG_ALT);
    expect(docsTwitterRoute.alt).toBe(DOCS_OG_ALT);

    expect(docsDnsPageRoute.dynamic).toBe("force-static");
    expect(docsDnsPageRoute.metadata.openGraph?.images?.[0]?.alt).toBe(
      DNS_DOCS_OG_ALT
    );
    expect(docsDnsOgRoute.alt).toBe(DNS_DOCS_OG_ALT);
    expect(docsDnsTwitterRoute.alt).toBe(DNS_DOCS_OG_ALT);

    expect(docsSpamRoutingPageRoute.dynamic).toBe("force-static");
    expect(docsSpamRoutingPageRoute.metadata.openGraph?.images?.[0]?.alt).toBe(
      SPAM_ROUTING_OG_ALT
    );
    expect(docsSpamRoutingOgRoute.alt).toBe(SPAM_ROUTING_OG_ALT);
    expect(docsSpamRoutingTwitterRoute.alt).toBe(SPAM_ROUTING_OG_ALT);

    expect(docsDeliverabilityPageRoute.dynamic).toBe("force-static");
    expect(
      docsDeliverabilityPageRoute.metadata.openGraph?.images?.[0]?.alt
    ).toBe(DELIVERABILITY_OG_ALT);
    expect(docsDeliverabilityOgRoute.alt).toBe(DELIVERABILITY_OG_ALT);
    expect(docsDeliverabilityTwitterRoute.alt).toBe(DELIVERABILITY_OG_ALT);

    expect(docsSecurityPageRoute.dynamic).toBe("force-static");
    expect(docsSecurityPageRoute.metadata.openGraph?.images?.[0]?.alt).toBe(
      SECURITY_OG_ALT
    );
    expect(docsSecurityOgRoute.alt).toBe(SECURITY_OG_ALT);
    expect(docsSecurityTwitterRoute.alt).toBe(SECURITY_OG_ALT);

    expect(docsSelfHostingPageRoute.dynamic).toBe("force-static");
    expect(docsSelfHostingPageRoute.metadata.openGraph?.images?.[0]?.alt).toBe(
      SELF_HOSTING_OG_ALT
    );
    expect(docsSelfHostingOgRoute.alt).toBe(SELF_HOSTING_OG_ALT);
    expect(docsSelfHostingTwitterRoute.alt).toBe(SELF_HOSTING_OG_ALT);

    expect(docsApiPageRoute.dynamic).toBe("force-static");
    expect(docsApiPageRoute.metadata.openGraph?.images?.[0]?.alt).toBe(
      API_DOCS_OG_ALT
    );
    expect(docsApiOgRoute.alt).toBe(API_DOCS_OG_ALT);
    expect(docsApiTwitterRoute.alt).toBe(API_DOCS_OG_ALT);

    expect(docsCliPageRoute.dynamic).toBe("force-static");
    expect(docsCliPageRoute.metadata.openGraph?.images?.[0]?.alt).toBe(
      CLI_DOCS_OG_ALT
    );
    expect(docsCliOgRoute.alt).toBe(CLI_DOCS_OG_ALT);
    expect(docsCliTwitterRoute.alt).toBe(CLI_DOCS_OG_ALT);

    // SERP & OG title/description character budgets for /docs/dns, /docs/spam-and-routing & /docs/deliverability
    expect(DNS_DOCS_PAGE_META.title.length).toBeLessThanOrEqual(47);
    expect(`${DNS_DOCS_PAGE_META.title} | HustleMail`.length).toBeLessThanOrEqual(60);
    expect(DNS_DOCS_PAGE_META.description.length).toBeGreaterThanOrEqual(120);
    expect(DNS_DOCS_PAGE_META.description.length).toBeLessThanOrEqual(160);
    expect(DNS_DOCS_PAGE_META.headline.length).toBeLessThanOrEqual(110);
    expect(DNS_DOCS_OG_CARD.title.length).toBeLessThanOrEqual(48);
    expect(DNS_DOCS_OG_CARD.badges.length).toBeLessThanOrEqual(3);

    expect(SPAM_ROUTING_PAGE_META.title.length).toBeLessThanOrEqual(47);
    expect(
      `${SPAM_ROUTING_PAGE_META.title} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(SPAM_ROUTING_PAGE_META.description.length).toBeGreaterThanOrEqual(120);
    expect(SPAM_ROUTING_PAGE_META.description.length).toBeLessThanOrEqual(160);
    expect(SPAM_ROUTING_PAGE_META.headline.length).toBeLessThanOrEqual(110);
    expect(SPAM_ROUTING_OG_CARD.title.length).toBeLessThanOrEqual(48);
    expect(SPAM_ROUTING_OG_CARD.badges.length).toBeLessThanOrEqual(3);
    expect(SPAM_ROUTING_OG_CARD.footerPath.length).toBeLessThanOrEqual(36);

    expect(DELIVERABILITY_PAGE_META.title.length).toBeLessThanOrEqual(47);
    expect(
      `${DELIVERABILITY_PAGE_META.title} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(DELIVERABILITY_PAGE_META.description.length).toBeGreaterThanOrEqual(
      120
    );
    expect(DELIVERABILITY_PAGE_META.description.length).toBeLessThanOrEqual(
      160
    );
    expect(DELIVERABILITY_PAGE_META.headline.length).toBeLessThanOrEqual(110);
    expect(DELIVERABILITY_OG_CARD.title.length).toBeLessThanOrEqual(48);
    expect(DELIVERABILITY_OG_CARD.badges.length).toBeLessThanOrEqual(3);
    expect(DELIVERABILITY_OG_CARD.footerPath.length).toBeLessThanOrEqual(36);

    expect(SECURITY_PAGE_META.title.length).toBeLessThanOrEqual(47);
    expect(
      `${SECURITY_PAGE_META.title} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(SECURITY_PAGE_META.description.length).toBeGreaterThanOrEqual(120);
    expect(SECURITY_PAGE_META.description.length).toBeLessThanOrEqual(160);
    expect(SECURITY_OG_CARD.title.length).toBeLessThanOrEqual(48);
    expect(SECURITY_OG_CARD.badges.length).toBeLessThanOrEqual(3);
    expect(SECURITY_OG_CARD.footerPath.length).toBeLessThanOrEqual(36);

    expect(SELF_HOSTING_PAGE_META.title.length).toBeLessThanOrEqual(47);
    expect(
      `${SELF_HOSTING_PAGE_META.title} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(SELF_HOSTING_PAGE_META.description.length).toBeGreaterThanOrEqual(
      120
    );
    expect(SELF_HOSTING_PAGE_META.description.length).toBeLessThanOrEqual(160);
    expect(SELF_HOSTING_PAGE_META.headline.length).toBeLessThanOrEqual(110);
    expect(SELF_HOSTING_OG_CARD.title.length).toBeLessThanOrEqual(48);
    expect(SELF_HOSTING_OG_CARD.badges.length).toBeLessThanOrEqual(3);
    expect(SELF_HOSTING_OG_CARD.footerPath.length).toBeLessThanOrEqual(36);

    expect(API_DOCS_PAGE_META.title.length).toBeLessThanOrEqual(47);
    expect(
      `${API_DOCS_PAGE_META.title} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(API_DOCS_PAGE_META.description.length).toBeGreaterThanOrEqual(120);
    expect(API_DOCS_PAGE_META.description.length).toBeLessThanOrEqual(160);
    expect(API_DOCS_PAGE_META.headline.length).toBeLessThanOrEqual(110);
    expect(API_DOCS_OG_CARD.title.length).toBeLessThanOrEqual(48);
    expect(API_DOCS_OG_CARD.badges.length).toBeLessThanOrEqual(3);
    expect(API_DOCS_OG_CARD.footerPath.length).toBeLessThanOrEqual(36);

    expect(CLI_DOCS_PAGE_META.title.length).toBeLessThanOrEqual(47);
    expect(
      `${CLI_DOCS_PAGE_META.title} | HustleMail`.length
    ).toBeLessThanOrEqual(60);
    expect(CLI_DOCS_PAGE_META.description.length).toBeGreaterThanOrEqual(120);
    expect(CLI_DOCS_PAGE_META.description.length).toBeLessThanOrEqual(160);
    expect(CLI_DOCS_PAGE_META.headline.length).toBeLessThanOrEqual(110);
    expect(CLI_DOCS_OG_CARD.title.length).toBeLessThanOrEqual(48);
    expect(CLI_DOCS_OG_CARD.badges.length).toBeLessThanOrEqual(3);
    expect(CLI_DOCS_OG_CARD.footerPath.length).toBeLessThanOrEqual(36);

    const staticPages = [
      ["/pricing", pricingPageRoute.metadata],
      ["/docs", docsPageRoute.metadata],
      ["/docs/dns", docsDnsPageRoute.metadata],
      ["/docs/spam-and-routing", docsSpamRoutingPageRoute.metadata],
      ["/docs/deliverability", docsDeliverabilityPageRoute.metadata],
      ["/docs/security", docsSecurityPageRoute.metadata],
      ["/docs/self-hosting", docsSelfHostingPageRoute.metadata],
      ["/docs/api", docsApiPageRoute.metadata],
      ["/docs/cli", docsCliPageRoute.metadata],
      ["/compare", compareHubRoute.metadata],
      ["/use-cases", useCasesHubRoute.metadata],
      ["/demo", demoPageRoute.metadata],
      ["/privacy", privacyPageRoute.metadata],
      ["/terms", termsPageRoute.metadata],
    ];

    const seenOgUrls = new Set();
    const seenTwitterUrls = new Set();

    for (const [path, meta] of staticPages) {
      expect(meta.alternates?.canonical).toBe(path);
      expect(meta.openGraph?.url).toBe(path);
      const ogImg = meta.openGraph?.images?.[0];
      const twImg = meta.twitter?.images?.[0];
      expect(ogImg?.url).toBe(`${path}/opengraph-image`);
      expect(ogImg?.type).toBe("image/png");
      expect(twImg?.url).toBe(`${path}/twitter-image`);
      expect(twImg?.type).toBe("image/png");
      seenOgUrls.add(ogImg.url);
      seenTwitterUrls.add(twImg.url);
    }

    for (const slug of COMPARE_SLUGS) {
      const meta = await compareDetailRoute.generateMetadata({
        params: Promise.resolve({ slug }),
      });
      const expectedPath = `/compare/${slug}`;
      expect(meta.alternates?.canonical).toBe(expectedPath);
      expect(meta.openGraph?.images?.[0]?.url).toBe(
        `${expectedPath}/opengraph-image`
      );
      expect(meta.twitter?.images?.[0]?.url).toBe(
        `${expectedPath}/twitter-image`
      );
      seenOgUrls.add(meta.openGraph.images[0].url);
      seenTwitterUrls.add(meta.twitter.images[0].url);
    }

    for (const slug of USE_CASE_SLUGS) {
      const meta = await useCaseDetailRoute.generateMetadata({
        params: Promise.resolve({ slug }),
      });
      const expectedPath = `/use-cases/${slug}`;
      expect(meta.alternates?.canonical).toBe(expectedPath);
      expect(meta.openGraph?.images?.[0]?.url).toBe(
        `${expectedPath}/opengraph-image`
      );
      expect(meta.twitter?.images?.[0]?.url).toBe(
        `${expectedPath}/twitter-image`
      );
      seenOgUrls.add(meta.openGraph.images[0].url);
      seenTwitterUrls.add(meta.twitter.images[0].url);
    }

    expect(seenOgUrls.size).toBe(62);
    expect(seenTwitterUrls.size).toBe(62);

    for (const badSlug of ["unknown-slug", "__proto__", "constructor"]) {
      await expectNotFoundThrow(() =>
        compareDetailRoute.generateMetadata({
          params: Promise.resolve({ slug: badSlug }),
        })
      );
      await expectNotFoundThrow(() =>
        useCaseDetailRoute.generateMetadata({
          params: Promise.resolve({ slug: badSlug }),
        })
      );
    }
  });

  test("all 32 force-static OG/Twitter PNG route modules (124 concrete renders) emit valid PNG magic bytes, nosniff, bounded cache headers, and fail-closed 404s", async () => {
    const staticOgRoutes = [
      ["app/pricing/opengraph-image.tsx", pricingOgRoute],
      ["app/pricing/twitter-image.tsx", pricingTwitterRoute],
      ["app/docs/opengraph-image.tsx", docsOgRoute],
      ["app/docs/twitter-image.tsx", docsTwitterRoute],
      ["app/docs/dns/opengraph-image.tsx", docsDnsOgRoute],
      ["app/docs/dns/twitter-image.tsx", docsDnsTwitterRoute],
      ["app/docs/spam-and-routing/opengraph-image.tsx", docsSpamRoutingOgRoute],
      ["app/docs/spam-and-routing/twitter-image.tsx", docsSpamRoutingTwitterRoute],
      ["app/docs/deliverability/opengraph-image.tsx", docsDeliverabilityOgRoute],
      ["app/docs/deliverability/twitter-image.tsx", docsDeliverabilityTwitterRoute],
      ["app/docs/security/opengraph-image.tsx", docsSecurityOgRoute],
      ["app/docs/security/twitter-image.tsx", docsSecurityTwitterRoute],
      ["app/docs/self-hosting/opengraph-image.tsx", docsSelfHostingOgRoute],
      ["app/docs/self-hosting/twitter-image.tsx", docsSelfHostingTwitterRoute],
      ["app/docs/api/opengraph-image.tsx", docsApiOgRoute],
      ["app/docs/api/twitter-image.tsx", docsApiTwitterRoute],
      ["app/docs/cli/opengraph-image.tsx", docsCliOgRoute],
      ["app/docs/cli/twitter-image.tsx", docsCliTwitterRoute],
      ["app/compare/opengraph-image.tsx", compareOgRoute],
      ["app/compare/twitter-image.tsx", compareTwitterRoute],
      ["app/use-cases/opengraph-image.tsx", useCasesOgRoute],
      ["app/use-cases/twitter-image.tsx", useCasesTwitterRoute],
      ["app/demo/opengraph-image.tsx", demoOgRoute],
      ["app/demo/twitter-image.tsx", demoTwitterRoute],
      ["app/privacy/opengraph-image.tsx", privacyOgRoute],
      ["app/privacy/twitter-image.tsx", privacyTwitterRoute],
      ["app/terms/opengraph-image.tsx", termsOgRoute],
      ["app/terms/twitter-image.tsx", termsTwitterRoute],
    ];

    const dynamicOgRoutes = [
      ["app/compare/[slug]/opengraph-image.tsx", compareDetailOgRoute, COMPARE_SLUGS],
      ["app/compare/[slug]/twitter-image.tsx", compareDetailTwitterRoute, COMPARE_SLUGS],
      ["app/use-cases/[slug]/opengraph-image.tsx", useCaseDetailOgRoute, USE_CASE_SLUGS],
      ["app/use-cases/[slug]/twitter-image.tsx", useCaseDetailTwitterRoute, USE_CASE_SLUGS],
    ];

    expect(OG_IMAGE_CACHE_CONTROL).not.toMatch(/immutable|31536000/i);
    expect(OG_IMAGE_CONTENT_TYPE_OPTIONS).toBe("nosniff");

    const stripComments = (code) =>
      code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

    async function assertValidPngResponse(res) {
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("image/png");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      const cc = res.headers.get("cache-control") ?? "";
      expect(cc).toBe(OG_IMAGE_CACHE_CONTROL);
      expect(cc).not.toMatch(/immutable|31536000/i);
      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(bytes.length).toBeGreaterThan(1000);
      expect(Array.from(bytes.slice(0, 8))).toEqual(PNG_MAGIC_BYTES);
    }

    let concreteRenders = 0;

    for (const [relPath, mod] of staticOgRoutes) {
      expect(mod.dynamic).toBe("force-static");
      expect(mod.size).toEqual({ width: 1200, height: 630 });
      expect(mod.contentType).toBe("image/png");
      expect(typeof mod.alt).toBe("string");
      expect(mod.alt.trim().length).toBeGreaterThan(10);

      const src = stripComments(readFileSync(join(WEB_ROOT, relPath), "utf8"));
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toMatch(/https?:\/\/fonts\./i);
      expect(src).not.toMatch(/runtime\s*=\s*["']edge["']/);

      await assertValidPngResponse(await mod.default());
      concreteRenders += 1;
    }

    for (const [relPath, mod, slugs] of dynamicOgRoutes) {
      expect(mod.dynamic).toBe("force-static");
      expect(mod.dynamicParams).toBe(false);
      expect(mod.size).toEqual({ width: 1200, height: 630 });
      expect(mod.contentType).toBe("image/png");
      expect(typeof mod.alt).toBe("string");
      expect(mod.alt.trim().length).toBeGreaterThan(10);
      expect(mod.generateStaticParams()).toEqual(
        slugs.map((slug) => ({ slug }))
      );

      const src = stripComments(readFileSync(join(WEB_ROOT, relPath), "utf8"));
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toMatch(/https?:\/\/fonts\./i);
      expect(src).not.toMatch(/runtime\s*=\s*["']edge["']/);

      for (const slug of slugs) {
        const res = await mod.default({ params: Promise.resolve({ slug }) });
        await assertValidPngResponse(res);
        concreteRenders += 1;
      }

      for (const badSlug of ["unknown-slug", "__proto__", "constructor"]) {
        await expectNotFoundThrow(() =>
          mod.default({ params: Promise.resolve({ slug: badSlug }) })
        );
      }
    }

    expect(concreteRenders).toBe(124);

    const cardSrc = stripComments(
      readFileSync(join(WEB_ROOT, "lib/og-card.tsx"), "utf8")
    );
    expect(cardSrc).not.toMatch(/\bfetch\s*\(/);
    expect(cardSrc).not.toMatch(/<img\b/i);
    expect(cardSrc).not.toMatch(/https?:\/\/fonts\./i);
  });

  test("next.config.ts headers() configures /llms.txt and all 124 allowlisted OG/Twitter PNG routes (129 total rules) without caching or mislabeling unknown-slug 404s", async () => {
    const headerRules = await nextConfig.headers();
    expect(headerRules).toHaveLength(129);
    const bySource = new Map(headerRules.map((rule) => [rule.source, rule.headers]));

    const llmsHeaders = new Map(
      (bySource.get("/llms.txt") ?? []).map((h) => [h.key.toLowerCase(), h.value])
    );
    expect(llmsHeaders.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(llmsHeaders.get("x-content-type-options")).toBe("nosniff");
    expect(llmsHeaders.get("cache-control")).toBe(
      "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400"
    );
    expect(llmsHeaders.get("cache-control")).not.toMatch(/immutable|31536000/i);

    const expectedConcreteOgPaths = [
      "/pricing/opengraph-image",
      "/pricing/twitter-image",
      "/docs/opengraph-image",
      "/docs/twitter-image",
      "/docs/dns/opengraph-image",
      "/docs/dns/twitter-image",
      "/docs/spam-and-routing/opengraph-image",
      "/docs/spam-and-routing/twitter-image",
      "/docs/deliverability/opengraph-image",
      "/docs/deliverability/twitter-image",
      "/docs/security/opengraph-image",
      "/docs/security/twitter-image",
      "/docs/self-hosting/opengraph-image",
      "/docs/self-hosting/twitter-image",
      "/docs/api/opengraph-image",
      "/docs/api/twitter-image",
      "/docs/cli/opengraph-image",
      "/docs/cli/twitter-image",
      "/demo/opengraph-image",
      "/demo/twitter-image",
      "/compare/opengraph-image",
      "/compare/twitter-image",
      "/use-cases/opengraph-image",
      "/use-cases/twitter-image",
      "/privacy/opengraph-image",
      "/privacy/twitter-image",
      "/terms/opengraph-image",
      "/terms/twitter-image",
      ...COMPARE_SLUGS.flatMap((slug) => [
        `/compare/${slug}/opengraph-image`,
        `/compare/${slug}/twitter-image`,
      ]),
      ...USE_CASE_SLUGS.flatMap((slug) => [
        `/use-cases/${slug}/opengraph-image`,
        `/use-cases/${slug}/twitter-image`,
      ]),
    ];
    expect(expectedConcreteOgPaths).toHaveLength(124);

    for (const path of expectedConcreteOgPaths) {
      const hMap = new Map(
        (bySource.get(path) ?? []).map((h) => [h.key.toLowerCase(), h.value])
      );
      expect(hMap.get("content-type")).toBe("image/png");
      expect(hMap.get("x-content-type-options")).toBe("nosniff");
      expect(hMap.get("cache-control")).toBe(OG_IMAGE_CACHE_CONTROL);
      expect(hMap.get("cache-control")).not.toMatch(/immutable|31536000/i);
    }

    // Wildcard :slug patterns MUST ONLY set nosniff and NEVER set image/png or public Cache-Control
    for (const wildcard of [
      "/compare/:slug/opengraph-image",
      "/compare/:slug/twitter-image",
      "/use-cases/:slug/opengraph-image",
      "/use-cases/:slug/twitter-image",
    ]) {
      const hMap = new Map(
        (bySource.get(wildcard) ?? []).map((h) => [h.key.toLowerCase(), h.value])
      );
      expect(hMap.get("x-content-type-options")).toBe("nosniff");
      expect(hMap.get("content-type")).toBeUndefined();
      expect(hMap.get("cache-control")).toBeUndefined();
    }
  });
});

describe("XSS-safe JSON-LD serialization and Schema.org parity", () => {
  test("escapes all HTML/script breakout chars and line separators with exact JSON round-trip", () => {
    const adversarial = {
      "@context": "https://schema.org",
      name: "</script><script>alert(1)</script></ScRiPt><!-- -->]]> & \u2028 \u2029",
    };

    const serialized = serializeJsonLd(adversarial);
    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain(">");
    expect(serialized).not.toContain("&");
    expect(serialized).not.toContain("\u2028");
    expect(serialized).not.toContain("\u2029");
    expect(serialized).toContain("\\u003c/script\\u003e");
    expect(JSON.parse(serialized)).toEqual(adversarial);
  });

  test("SoftwareApplication JSON-LD on / and /pricing emits truthful Offers without disallowed or mailto URLs", () => {
    for (const path of ["/", "/pricing"]) {
      const schema = buildSoftwareApplicationJsonLd(path);
      const parsed = JSON.parse(serializeJsonLd(schema));

      expect(parsed["@type"]).toBe("SoftwareApplication");
      expect(parsed.aggregateRating).toBeUndefined();
      expect(parsed.review).toBeUndefined();
      expect(parsed.offers).toHaveLength(4);

      const prices = parsed.offers.map((o) => o.price);
      expect(prices).toEqual([0, 8, 80, 0]);

      for (const offer of parsed.offers) {
        expect(offer.priceCurrency).toBe("USD");
        expect(offer.availability).toBe("https://schema.org/InStock");
        expect(offer.url).toMatch(/^https:\/\//);
        expect(offer.url).not.toContain("/sign-up");
        expect(offer.url).not.toMatch(/^mailto:/i);
      }

      const proOffer = parsed.offers[1];
      expect(proOffer.priceSpecification["@type"]).toBe("UnitPriceSpecification");
      expect(proOffer.priceSpecification.billingDuration).toBe("P1M");
      expect(proOffer.priceSpecification.unitCode).toBe("MON");

      const managedOffer = parsed.offers[2];
      expect(managedOffer.priceSpecification["@type"]).toBe(
        "UnitPriceSpecification"
      );
      expect(managedOffer.priceSpecification.referenceQuantity).toEqual({
        "@type": "QuantitativeValue",
        value: 1,
        unitCode: "C62",
        unitText: "domain",
      });
    }
  });

  test("CollectionPage and WebPage JSON-LD enforce 1:1 visible FAQ parity, 1-indexed positions, and absolute URLs", () => {
    const hubs = [
      {
        path: "/compare",
        meta: COMPARE_HUB_META,
        pages: COMPARE_PAGES,
        faqs: COMPARE_HUB_FAQS,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Compare", path: "/compare" },
        ],
      },
      {
        path: "/use-cases",
        meta: USE_CASES_HUB_META,
        pages: USE_CASE_PAGES,
        faqs: USE_CASES_HUB_FAQS,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Use Cases", path: "/use-cases" },
        ],
      },
    ];

    for (const hub of hubs) {
      const graph = JSON.parse(
        serializeJsonLd(
          buildCollectionPageJsonLd({
            name: hub.meta.title,
            description: hub.meta.description,
            path: hub.path,
            breadcrumbs: hub.breadcrumbs,
            items: hub.pages.map((p) => ({
              name: p.title,
              description: p.metaDescription,
              path: `${hub.path}/${p.slug}`,
            })),
            faqs: hub.faqs,
          })
        )
      );

      expect(graph["@graph"]).toHaveLength(4);
      const [collection, itemList, breadcrumb, faqNode] = graph["@graph"];
      expect(collection["@type"]).toBe("CollectionPage");
      expect(collection.mainEntity["@id"]).toBe(itemList["@id"]);
      expect(collection.breadcrumb["@id"]).toBe(breadcrumb["@id"]);

      expect(itemList.itemListElement.map((i) => i.position)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
        21, 22, 23, 24,
      ]);
      for (const item of itemList.itemListElement) {
        expect(item.url.startsWith(`${SITE_URL}${hub.path}/`)).toBe(true);
      }

      expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([1, 2]);
      for (const crumb of breadcrumb.itemListElement) {
        expect(crumb.item.startsWith(SITE_URL)).toBe(true);
      }

      expect(
        faqNode.mainEntity.map((q) => ({
          question: q.name,
          answer: q.acceptedAnswer.text,
        }))
      ).toEqual([...hub.faqs]);
    }

    for (const page of [...COMPARE_PAGES, ...USE_CASE_PAGES]) {
      const hubPath = page.kind === "compare" ? "/compare" : "/use-cases";
      const pagePath = `${hubPath}/${page.slug}`;
      const graph = JSON.parse(
        serializeJsonLd(
          buildWebPageJsonLd({
            name: page.title,
            description: page.metaDescription,
            path: pagePath,
            breadcrumbs: [
              { name: "Home", path: "/" },
              {
                name: page.kind === "compare" ? "Compare" : "Use Cases",
                path: hubPath,
              },
              { name: page.metaTitle, path: pagePath },
            ],
            faqs: page.faqs,
          })
        )
      );

      const [webPage, breadcrumb, faqNode] = graph["@graph"];
      expect(webPage["@type"]).toBe("WebPage");
      expect(webPage.url).toBe(`${SITE_URL}${pagePath}`);
      expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([
        1, 2, 3,
      ]);
      expect(
        faqNode.mainEntity.map((q) => ({
          question: q.name,
          answer: q.acceptedAnswer.text,
        }))
      ).toEqual([...page.faqs]);
    }

    // Utility pages without FAQs omit FAQPage node cleanly
    const demoSchema = JSON.parse(
      serializeJsonLd(
        buildWebPageJsonLd({
          name: "HustleMail Live Demo",
          description: "Read-only demo",
          path: "/demo",
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: "Live Demo", path: "/demo" },
          ],
        })
      )
    );
    expect(demoSchema["@graph"]).toHaveLength(2);
    expect(demoSchema["@graph"].map((n) => n["@type"])).toEqual([
      "WebPage",
      "BreadcrumbList",
    ]);
  });

  test("TechArticle JSON-LD on /docs links WebPage + TechArticle + BreadcrumbList + FAQPage, validates canonical paths, and escapes XSS", () => {
    const rawGraph = buildTechArticleJsonLd({
      headline: DOCS_PAGE_META.headline,
      description: DOCS_PAGE_META.description,
      path: DOCS_PAGE_META.path,
      imagePath: DOCS_PAGE_META.ogImagePath,
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Docs", path: "/docs" },
      ],
      faqs: DOCS_FAQS,
    });
    const serialized = serializeJsonLd(rawGraph);
    expect(serialized).not.toMatch(/[<>&\u2028\u2029]/);

    const parsed = JSON.parse(serialized);
    expect(parsed["@graph"]).toHaveLength(4);
    const [webPage, article, breadcrumb, faqNode] = parsed["@graph"];

    expect(webPage["@type"]).toBe("WebPage");
    expect(webPage["@id"]).toBe(`${SITE_URL}/docs#webpage`);
    expect(webPage.breadcrumb["@id"]).toBe(`${SITE_URL}/docs#breadcrumb`);
    expect(webPage.mainEntity["@id"]).toBe(`${SITE_URL}/docs#article`);

    expect(article["@type"]).toBe("TechArticle");
    expect(article["@id"]).toBe(`${SITE_URL}/docs#article`);
    expect(article.mainEntityOfPage["@id"]).toBe(`${SITE_URL}/docs#webpage`);
    expect(article.breadcrumb).toBeUndefined();
    expect(article.aggregateRating).toBeUndefined();
    expect(article.review).toBeUndefined();
    expect(article.headline.length).toBeLessThanOrEqual(110);
    expect(article.image).toBe(`${SITE_URL}/docs/opengraph-image`);
    expect(article.inLanguage).toBe("en-US");
    expect(article.author).toEqual({
      "@type": "Organization",
      name: "HustleMail",
      url: SITE_URL,
    });
    expect(article.publisher).toEqual({
      "@type": "Organization",
      name: "HustleMail",
      url: SITE_URL,
    });

    expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([1, 2]);
    expect(breadcrumb.itemListElement.map((b) => b.item)).toEqual([
      SITE_URL,
      `${SITE_URL}/docs`,
    ]);

    expect(
      faqNode.mainEntity.map((q) => ({
        question: q.name,
        answer: q.acceptedAnswer.text,
      }))
    ).toEqual([...DOCS_FAQS]);

    // Omits FAQPage cleanly when faqs is omitted or empty
    const noFaq = buildTechArticleJsonLd({
      headline: "Docs",
      description: "Desc",
      path: "/docs",
      imagePath: "/docs/opengraph-image",
      breadcrumbs: [{ name: "Home", path: "/" }],
      faqs: [],
    });
    expect(noFaq["@graph"].map((n) => n["@type"])).toEqual([
      "WebPage",
      "TechArticle",
      "BreadcrumbList",
    ]);

    // Adversarial XSS payload serialized safely through TechArticle builder
    const xssPayload =
      "</script><script>alert(1)</script><!-- -->& \u2028 \u2029";
    const xssSerialized = serializeJsonLd(
      buildTechArticleJsonLd({
        headline: xssPayload,
        description: xssPayload,
        path: "/docs",
        imagePath: "/docs/opengraph-image",
        breadcrumbs: [{ name: xssPayload, path: "/" }],
        faqs: [{ question: xssPayload, answer: xssPayload }],
      })
    );
    expect(xssSerialized).not.toMatch(/[<>&\u2028\u2029]/);
    expect(JSON.parse(xssSerialized)["@graph"][1].headline).toBe(xssPayload);

    // Rejects disallowed private/auth/API routes and malformed paths
    const unsafePaths = [
      "/sign-up",
      "/sign-in",
      "/mail/inbox",
      "/dashboard",
      "/api/send",
      "mailto:support@hustlelaunch.com",
      "https://evil.example/docs",
      "//evil.example/docs",
      "/docs/../pricing",
      "/docs?foo=bar",
      "/docs#frag",
      "docs",
    ];
    for (const badPath of unsafePaths) {
      expect(() =>
        buildTechArticleJsonLd({
          headline: "Docs",
          description: "Desc",
          path: badPath,
          imagePath: "/docs/opengraph-image",
          breadcrumbs: [{ name: "Home", path: "/" }],
        })
      ).toThrow();
      expect(() =>
        buildTechArticleJsonLd({
          headline: "Docs",
          description: "Desc",
          path: "/docs",
          imagePath: badPath,
          breadcrumbs: [{ name: "Home", path: "/" }],
        })
      ).toThrow();
      expect(() =>
        buildTechArticleJsonLd({
          headline: "Docs",
          description: "Desc",
          path: "/docs",
          imagePath: "/docs/opengraph-image",
          breadcrumbs: [{ name: "Bad", path: badPath }],
        })
      ).toThrow();
    }
  });

  test("TechArticle JSON-LD on /docs/dns links WebPage + TechArticle + 3-level BreadcrumbList + FAQPage with XSS-safe serialization", () => {
    const rawGraph = buildTechArticleJsonLd({
      headline: DNS_DOCS_PAGE_META.headline,
      description: DNS_DOCS_PAGE_META.description,
      path: DNS_DOCS_PAGE_META.path,
      imagePath: DNS_DOCS_PAGE_META.ogImagePath,
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Docs", path: "/docs" },
        { name: "DNS & Migration", path: "/docs/dns" },
      ],
      faqs: DNS_DOCS_FAQS,
      proficiencyLevel: "Beginner",
      dependencies:
        "DNS (Cloudflare, AWS Route 53, Namecheap, Vercel DNS), RFC 1035 255-octet DKIM TXT, SPF, DMARC, Persistent Port-25 TCP SMTP, Resend",
    });
    const serialized = serializeJsonLd(rawGraph);
    expect(serialized).not.toMatch(/[<>&\u2028\u2029]/);

    const parsed = JSON.parse(serialized);
    expect(parsed["@graph"]).toHaveLength(4);
    const [webPage, article, breadcrumb, faqNode] = parsed["@graph"];

    expect(webPage["@type"]).toBe("WebPage");
    expect(webPage["@id"]).toBe(`${SITE_URL}/docs/dns#webpage`);
    expect(webPage.breadcrumb["@id"]).toBe(`${SITE_URL}/docs/dns#breadcrumb`);
    expect(webPage.mainEntity["@id"]).toBe(`${SITE_URL}/docs/dns#article`);

    expect(article["@type"]).toBe("TechArticle");
    expect(article["@id"]).toBe(`${SITE_URL}/docs/dns#article`);
    expect(article.mainEntityOfPage["@id"]).toBe(`${SITE_URL}/docs/dns#webpage`);
    expect(article.headline.length).toBeLessThanOrEqual(110);
    expect(article.image).toBe(`${SITE_URL}/docs/dns/opengraph-image`);
    expect(article.proficiencyLevel).toBe("Beginner");
    expect(article.author).toEqual({
      "@type": "Organization",
      name: "HustleMail",
      url: SITE_URL,
    });
    expect(article.publisher).toEqual({
      "@type": "Organization",
      name: "HustleMail",
      url: SITE_URL,
    });

    expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([1, 2, 3]);
    expect(breadcrumb.itemListElement.map((b) => b.item)).toEqual([
      SITE_URL,
      `${SITE_URL}/docs`,
      `${SITE_URL}/docs/dns`,
    ]);

    expect(
      faqNode.mainEntity.map((q) => ({
        question: q.name,
        answer: q.acceptedAnswer.text,
      }))
    ).toEqual([...DNS_DOCS_FAQS]);
  });

  test("TechArticle JSON-LD on /docs/spam-and-routing links WebPage + TechArticle + 3-level BreadcrumbList + FAQPage with XSS-safe serialization", () => {
    const rawGraph = buildTechArticleJsonLd({
      headline: SPAM_ROUTING_PAGE_META.headline,
      description: SPAM_ROUTING_PAGE_META.description,
      path: SPAM_ROUTING_PAGE_META.path,
      imagePath: SPAM_ROUTING_PAGE_META.ogImagePath,
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Docs", path: "/docs" },
        { name: "Spam & Routing", path: "/docs/spam-and-routing" },
      ],
      faqs: SPAM_ROUTING_FAQS,
      proficiencyLevel: "Beginner",
    });
    const serialized = serializeJsonLd(rawGraph);
    expect(serialized).not.toMatch(/[<>&\u2028\u2029]/);

    const parsed = JSON.parse(serialized);
    expect(parsed["@graph"]).toHaveLength(4);
    const [webPage, article, breadcrumb, faqNode] = parsed["@graph"];

    expect(webPage["@type"]).toBe("WebPage");
    expect(webPage["@id"]).toBe(`${SITE_URL}/docs/spam-and-routing#webpage`);
    expect(webPage.breadcrumb["@id"]).toBe(
      `${SITE_URL}/docs/spam-and-routing#breadcrumb`
    );
    expect(webPage.mainEntity["@id"]).toBe(
      `${SITE_URL}/docs/spam-and-routing#article`
    );

    expect(article["@type"]).toBe("TechArticle");
    expect(article.mainEntityOfPage["@id"]).toBe(
      `${SITE_URL}/docs/spam-and-routing#webpage`
    );
    expect(article.headline.length).toBeLessThanOrEqual(110);
    expect(article.image).toBe(`${SITE_URL}/docs/spam-and-routing/opengraph-image`);
    expect(article.author).toEqual({
      "@type": "Organization",
      name: "HustleMail",
      url: SITE_URL,
    });

    expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([1, 2, 3]);
    expect(breadcrumb.itemListElement.map((b) => b.item)).toEqual([
      SITE_URL,
      `${SITE_URL}/docs`,
      `${SITE_URL}/docs/spam-and-routing`,
    ]);

    expect(
      faqNode.mainEntity.map((q) => ({
        question: q.name,
        answer: q.acceptedAnswer.text,
      }))
    ).toEqual([...SPAM_ROUTING_FAQS]);
  });

  test("TechArticle JSON-LD on /docs/deliverability links WebPage + TechArticle + 3-level BreadcrumbList + FAQPage with XSS-safe serialization", () => {
    const rawGraph = buildTechArticleJsonLd({
      headline: DELIVERABILITY_PAGE_META.headline,
      description: DELIVERABILITY_PAGE_META.description,
      path: DELIVERABILITY_PAGE_META.path,
      imagePath: DELIVERABILITY_PAGE_META.ogImagePath,
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Docs", path: "/docs" },
        { name: "Deliverability", path: "/docs/deliverability" },
      ],
      faqs: DELIVERABILITY_FAQS,
      proficiencyLevel: "Beginner",
    });
    const serialized = serializeJsonLd(rawGraph);
    expect(serialized).not.toMatch(/[<>&\u2028\u2029]/);

    const parsed = JSON.parse(serialized);
    expect(parsed["@graph"]).toHaveLength(4);
    const [webPage, article, breadcrumb, faqNode] = parsed["@graph"];

    expect(webPage["@type"]).toBe("WebPage");
    expect(webPage["@id"]).toBe(`${SITE_URL}/docs/deliverability#webpage`);
    expect(webPage.breadcrumb["@id"]).toBe(
      `${SITE_URL}/docs/deliverability#breadcrumb`
    );
    expect(webPage.mainEntity["@id"]).toBe(
      `${SITE_URL}/docs/deliverability#article`
    );

    expect(article["@type"]).toBe("TechArticle");
    expect(article.mainEntityOfPage["@id"]).toBe(
      `${SITE_URL}/docs/deliverability#webpage`
    );
    expect(article.headline.length).toBeLessThanOrEqual(110);
    expect(article.image).toBe(`${SITE_URL}/docs/deliverability/opengraph-image`);
    expect(article.author).toEqual({
      "@type": "Organization",
      name: "HustleMail",
      url: SITE_URL,
    });

    expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([1, 2, 3]);
    expect(breadcrumb.itemListElement.map((b) => b.item)).toEqual([
      SITE_URL,
      `${SITE_URL}/docs`,
      `${SITE_URL}/docs/deliverability`,
    ]);

    expect(
      faqNode.mainEntity.map((q) => ({
        question: q.name,
        answer: q.acceptedAnswer.text,
      }))
    ).toEqual([...DELIVERABILITY_FAQS]);
    expect(DELIVERABILITY_FAQS).toHaveLength(6);
  });

  test("TechArticle JSON-LD on /docs/security links WebPage + TechArticle + 3-level BreadcrumbList + FAQPage with XSS-safe serialization", () => {
    const rawGraph = buildTechArticleJsonLd({
      headline: SECURITY_PAGE_META.headline,
      description: SECURITY_PAGE_META.description,
      path: SECURITY_PAGE_META.path,
      imagePath: SECURITY_PAGE_META.ogImagePath,
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Docs", path: "/docs" },
        { name: "Security", path: "/docs/security" },
      ],
      faqs: SECURITY_FAQS,
      proficiencyLevel: "Expert",
    });
    const serialized = serializeJsonLd(rawGraph);
    expect(serialized).not.toMatch(/[<>&\u2028\u2029]/);

    const parsed = JSON.parse(serialized);
    expect(parsed["@graph"]).toHaveLength(4);
    const [webPage, article, breadcrumb, faqNode] = parsed["@graph"];

    expect(webPage["@type"]).toBe("WebPage");
    expect(webPage["@id"]).toBe(`${SITE_URL}/docs/security#webpage`);
    expect(webPage.breadcrumb["@id"]).toBe(
      `${SITE_URL}/docs/security#breadcrumb`
    );
    expect(webPage.mainEntity["@id"]).toBe(`${SITE_URL}/docs/security#article`);

    expect(article["@type"]).toBe("TechArticle");
    expect(article.mainEntityOfPage["@id"]).toBe(
      `${SITE_URL}/docs/security#webpage`
    );
    expect(article.headline.length).toBeLessThanOrEqual(110);
    expect(article.image).toBe(`${SITE_URL}/docs/security/opengraph-image`);
    expect(article.author).toEqual({
      "@type": "Organization",
      name: "HustleMail",
      url: SITE_URL,
    });

    expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([1, 2, 3]);
    expect(breadcrumb.itemListElement.map((b) => b.item)).toEqual([
      SITE_URL,
      `${SITE_URL}/docs`,
      `${SITE_URL}/docs/security`,
    ]);

    expect(
      faqNode.mainEntity.map((q) => ({
        question: q.name,
        answer: q.acceptedAnswer.text,
      }))
    ).toEqual([...SECURITY_FAQS]);
    expect(SECURITY_FAQS).toHaveLength(6);
  });

  test("TechArticle JSON-LD on /docs/self-hosting links WebPage + TechArticle + 3-level BreadcrumbList + FAQPage with XSS-safe serialization", () => {
    const rawGraph = buildTechArticleJsonLd({
      headline: SELF_HOSTING_PAGE_META.headline,
      description: SELF_HOSTING_PAGE_META.description,
      path: SELF_HOSTING_PAGE_META.path,
      imagePath: SELF_HOSTING_PAGE_META.ogImagePath,
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Docs", path: "/docs" },
        { name: "Self-Hosting", path: "/docs/self-hosting" },
      ],
      faqs: SELF_HOSTING_FAQS,
      proficiencyLevel: "Expert",
    });
    const serialized = serializeJsonLd(rawGraph);
    expect(serialized).not.toMatch(/[<>&\u2028\u2029]/);

    const parsed = JSON.parse(serialized);
    expect(parsed["@graph"]).toHaveLength(4);
    const [webPage, article, breadcrumb, faqNode] = parsed["@graph"];

    expect(webPage["@type"]).toBe("WebPage");
    expect(webPage["@id"]).toBe(`${SITE_URL}/docs/self-hosting#webpage`);
    expect(webPage.breadcrumb["@id"]).toBe(
      `${SITE_URL}/docs/self-hosting#breadcrumb`
    );
    expect(webPage.mainEntity["@id"]).toBe(
      `${SITE_URL}/docs/self-hosting#article`
    );

    expect(article["@type"]).toBe("TechArticle");
    expect(article.mainEntityOfPage["@id"]).toBe(
      `${SITE_URL}/docs/self-hosting#webpage`
    );
    expect(article.headline.length).toBeLessThanOrEqual(110);
    expect(article.image).toBe(`${SITE_URL}/docs/self-hosting/opengraph-image`);
    expect(article.author).toEqual({
      "@type": "Organization",
      name: "HustleMail",
      url: SITE_URL,
    });

    expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([1, 2, 3]);
    expect(breadcrumb.itemListElement.map((b) => b.item)).toEqual([
      SITE_URL,
      `${SITE_URL}/docs`,
      `${SITE_URL}/docs/self-hosting`,
    ]);

    expect(
      faqNode.mainEntity.map((q) => ({
        question: q.name,
        answer: q.acceptedAnswer.text,
      }))
    ).toEqual([...SELF_HOSTING_FAQS]);
    expect(SELF_HOSTING_FAQS).toHaveLength(6);
  });

  test("TechArticle JSON-LD on /docs/api links WebPage + TechArticle + 3-level BreadcrumbList + FAQPage with XSS-safe serialization", () => {
    const rawGraph = buildTechArticleJsonLd({
      headline: API_DOCS_PAGE_META.headline,
      description: API_DOCS_PAGE_META.description,
      path: API_DOCS_PAGE_META.path,
      imagePath: API_DOCS_PAGE_META.ogImagePath,
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Docs", path: "/docs" },
        { name: "API & Webhooks", path: "/docs/api" },
      ],
      faqs: API_DOCS_FAQS,
      proficiencyLevel: "Expert",
      dependencies:
        "Next.js 16 App Router (10 Web API handlers), Convex HTTP Router (3 HTTP Actions), Clerk Session JWT & Billing Claims, Svix HMAC-SHA256, Resend, WebCrypto",
    });
    const serialized = serializeJsonLd(rawGraph);
    expect(serialized).not.toMatch(/[<>&\u2028\u2029]/);

    const parsed = JSON.parse(serialized);
    expect(parsed["@graph"]).toHaveLength(4);
    const [webPage, article, breadcrumb, faqNode] = parsed["@graph"];

    expect(webPage["@type"]).toBe("WebPage");
    expect(webPage["@id"]).toBe(`${SITE_URL}/docs/api#webpage`);
    expect(webPage.breadcrumb["@id"]).toBe(`${SITE_URL}/docs/api#breadcrumb`);
    expect(webPage.mainEntity["@id"]).toBe(`${SITE_URL}/docs/api#article`);

    expect(article["@type"]).toBe("TechArticle");
    expect(article.mainEntityOfPage["@id"]).toBe(`${SITE_URL}/docs/api#webpage`);
    expect(article.headline.length).toBeLessThanOrEqual(110);
    expect(article.image).toBe(`${SITE_URL}/docs/api/opengraph-image`);
    expect(article.author).toEqual({
      "@type": "Organization",
      name: "HustleMail",
      url: SITE_URL,
    });

    expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([1, 2, 3]);
    expect(breadcrumb.itemListElement.map((b) => b.item)).toEqual([
      SITE_URL,
      `${SITE_URL}/docs`,
      `${SITE_URL}/docs/api`,
    ]);

    expect(
      faqNode.mainEntity.map((q) => ({
        question: q.name,
        answer: q.acceptedAnswer.text,
      }))
    ).toEqual([...API_DOCS_FAQS]);
    expect(API_DOCS_FAQS).toHaveLength(6);
  });

  test("TechArticle JSON-LD on /docs/cli links WebPage + TechArticle + 3-level BreadcrumbList + FAQPage with XSS-safe serialization", () => {
    const rawGraph = buildTechArticleJsonLd({
      headline: CLI_DOCS_PAGE_META.headline,
      description: CLI_DOCS_PAGE_META.description,
      path: CLI_DOCS_PAGE_META.path,
      imagePath: CLI_DOCS_PAGE_META.ogImagePath,
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Docs", path: "/docs" },
        { name: "CLI Reference", path: "/docs/cli" },
      ],
      faqs: CLI_DOCS_FAQS,
      proficiencyLevel: "Beginner",
      dependencies:
        "@hustlemail/cli v0.1.0 (Commander 12, @clack/prompts), @hustlemail/config v0.1.0 (Zod 3), scripts/validate-mail-config.ts, Resend CLI, optional Cloudflare v4 DNS API",
    });
    const serialized = serializeJsonLd(rawGraph);
    expect(serialized).not.toMatch(/[<>&\u2028\u2029]/);

    const parsed = JSON.parse(serialized);
    expect(parsed["@graph"]).toHaveLength(4);
    const [webPage, article, breadcrumb, faqNode] = parsed["@graph"];

    expect(webPage["@type"]).toBe("WebPage");
    expect(webPage["@id"]).toBe(`${SITE_URL}/docs/cli#webpage`);
    expect(webPage.breadcrumb["@id"]).toBe(`${SITE_URL}/docs/cli#breadcrumb`);
    expect(webPage.mainEntity["@id"]).toBe(`${SITE_URL}/docs/cli#article`);

    expect(article["@type"]).toBe("TechArticle");
    expect(article.mainEntityOfPage["@id"]).toBe(`${SITE_URL}/docs/cli#webpage`);
    expect(article.headline.length).toBeLessThanOrEqual(110);
    expect(article.image).toBe(`${SITE_URL}/docs/cli/opengraph-image`);
    expect(article.author).toEqual({
      "@type": "Organization",
      name: "HustleMail",
      url: SITE_URL,
    });

    expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([1, 2, 3]);
    expect(breadcrumb.itemListElement.map((b) => b.item)).toEqual([
      SITE_URL,
      `${SITE_URL}/docs`,
      `${SITE_URL}/docs/cli`,
    ]);

    expect(
      faqNode.mainEntity.map((q) => ({
        question: q.name,
        answer: q.acceptedAnswer.text,
      }))
    ).toEqual([...CLI_DOCS_FAQS]);
    expect(CLI_DOCS_FAQS).toHaveLength(6);
  });
});

describe("pure-client CliCommandBuilder & /docs/cli playbook (1:1 live packages/cli + packages/config parity, zero-PII & telemetry)", () => {
  const CLI_SECRET_RE =
    /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|-----BEGIN|\beyJ[A-Za-z0-9_-]{8,}\.|\b[a-f0-9]{37}\b|RESEND_API_KEY=(?!['"]?<RESEND_API_KEY>['"]?(?:['"`\s\\),.]|$))|(?:CLOUDFLARE_API_TOKEN|CF_API_TOKEN)=(?!['"]?<CLOUDFLARE_API_TOKEN>['"]?(?:['"`\s\\),.]|$))|(?:CLOUDFLARE_GLOBAL_API_KEY|CLOUDFLARE_API_KEY|CF_API_KEY)=(?!['"]?<CLOUDFLARE_GLOBAL_API_KEY>['"]?(?:['"`\s\\),.]|$))|Authorization:\s*Bearer\s+(?!<CLOUDFLARE_API_TOKEN>(?:['"`\s\\),.]|$))|X-Auth-Key:\s*(?!<CLOUDFLARE_GLOBAL_API_KEY>)/;
  const CLI_PII_AND_STUB_LEAK_RE =
    /\b(?:alice|bob|carol|smith|johnson|williams|michael)\b|mycompany\.com|yourdomain\.com|gmail\.com|t3\.chat|rare-swan-648|codemail-web/i;
  const FORBIDDEN_CLI_CLAIMS_RE =
    /\b(?:SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i;

  test("enforces exact 1:1 live disk parity against packages/cli/src/**, packages/cli/package.json, and packages/config/src/index.ts", () => {
    const repoRoot = resolve(WEB_ROOT, "../..");
    const cliPkg = JSON.parse(
      readFileSync(join(repoRoot, "packages/cli/package.json"), "utf8")
    );
    const cliSrcDir = join(repoRoot, "packages/cli/src");
    const cliSrc = readFileSync(join(cliSrcDir, "index.ts"), "utf8");
    const stripUrlSafeComments = (src) =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const cliCode = stripUrlSafeComments(cliSrc);
    const configSrc = readFileSync(
      join(repoRoot, "packages/config/src/index.ts"),
      "utf8"
    );

    const cliSrcFiles = [];
    const walkCliSrc = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walkCliSrc(full);
        else if (/\.tsx?$/.test(entry.name) && !entry.name.includes(".test.")) {
          cliSrcFiles.push(full);
        }
      }
    };
    walkCliSrc(cliSrcDir);
    expect(cliSrcFiles.length).toBeGreaterThanOrEqual(2);

    // 0. Hardening & single-source DNS/config regression guards across packages/cli/src/**
    const liveCliEnvSet = new Set();
    const envRefRe =
      /\b(?:process\.)?env(?:\.([A-Z][A-Z0-9_]+)|\[["']([A-Z][A-Z0-9_]+)["']\])/g;
    let combinedCliCode = "";
    for (const file of cliSrcFiles) {
      const raw = readFileSync(file, "utf8");
      const stripped = stripUrlSafeComments(raw);
      combinedCliCode += `\n${stripped}`;
      expect(stripped).not.toMatch(/\bexecSync\b/);
      expect(stripped).not.toMatch(/\bexec\s*\(/);
      expect(stripped).not.toMatch(/\bshell\s*:\s*true\b/);
      expect(stripped).not.toMatch(/\beval\s*\(/);
      expect(stripped).not.toMatch(/\bnew\s+Function\b/);
      expect(stripped).not.toMatch(/(?<!\w)Function\s*\(/);
      expect(stripped).not.toMatch(/from\s+["'](?:node:)?vm["']/);
      expect(stripped).not.toMatch(/require\s*\(\s*["'](?:node:)?vm["']\s*\)/);
      expect(stripped).not.toMatch(/\bimport\s*\(/);
      expect(raw).not.toContain("hustlemail verify");
      expect(raw).not.toContain("--skip-resend");
      expect(raw).not.toContain("hustlemail.app");
      let m;
      while ((m = envRefRe.exec(stripped)) !== null) {
        liveCliEnvSet.add(m[1] ?? m[2]);
      }
    }

    // 0b. Single-source DNS defaults & @hustlemail/config parseMailConfig() wiring parity
    expect(combinedCliCode).toContain("parseMailConfig");
    expect(combinedCliCode).toContain("loadAndValidateMailConfig");
    expect(combinedCliCode).toContain(
      'CANONICAL_ROOT_SPF_VALUE =\n  "v=spf1 include:amazonses.com include:_spf.resend.com ~all"'
    );
    expect(combinedCliCode).toContain(
      'CANONICAL_WEBMAIL_CNAME_TARGET = "mail.hustlelaunch.com"'
    );
    expect(cliCode).not.toContain("v=spf1");
    expect(cliCode).not.toContain("extractDomainFromMailConfig");
    expect(cliCode).toContain("loadAndValidateMailConfig");

    // 1. Package metadata parity
    expect(cliPkg.name).toBe(CLI_PACKAGE_NAME);
    expect(cliPkg.version).toBe(CLI_PACKAGE_VERSION);
    expect(cliPkg.bin[CLI_BIN_NAME]).toBe(CLI_BIN_ENTRY);
    expect(cliCode).toContain(`.name("${CLI_BIN_NAME}")`);
    expect(cliCode).toContain(`.version("${CLI_PACKAGE_VERSION}")`);

    // 2. Discover exact Commander runnable leaf commands & options directly from packages/cli/src/index.ts
    const topCommands = [...cliCode.matchAll(/\bprogram\s*\.\s*command\s*\(\s*["']([^"']+)["']\s*\)/g)].map(
      (m) => m[1]
    );
    const userSubCommands = [...cliCode.matchAll(/\busers\s*\.\s*command\s*\(\s*["']([^"']+)["']\s*\)/g)].map(
      (m) => `users ${m[1]}`
    );
    const liveLeafSignatures = [
      ...topCommands.filter((sig) => sig !== "users"),
      ...userSubCommands,
    ].sort();

    // Documented leaf signatures (matching Commander strings exactly)
    const documentedLeafSignatures = CLI_REFERENCE_COMMANDS.map((cmd) => {
      const argOpt = cmd.argsAndOptions.find((a) => a.kind === "argument");
      return argOpt ? `${cmd.commanderPath} ${argOpt.syntax}` : cmd.commanderPath;
    }).sort();

    expect(liveLeafSignatures).toEqual([
      "deploy",
      "dns",
      "logs",
      "setup [domain]",
      "status",
      "test <domain>",
      "users add <email>",
      "users list",
    ]);
    expect(documentedLeafSignatures).toEqual(liveLeafSignatures);
    expect(TOTAL_DOCUMENTED_CLI_COMMANDS).toBe(8);
    expect(TOTAL_WORKING_CLI_COMMANDS).toBe(5);
    expect(TOTAL_STUB_CLI_COMMANDS).toBe(3);

    // 3. Discover exact Commander .option() declarations from packages/cli/src/index.ts
    const liveOptions = [
      ...cliCode.matchAll(/\.option\s*\(\s*["']([^"']+)["']/g),
    ]
      .map((m) => m[1])
      .sort();
    const documentedOptions = CLI_REFERENCE_COMMANDS.flatMap((cmd) =>
      cmd.argsAndOptions
        .filter((a) => a.kind === "option")
        .map((a) => a.syntax)
    ).sort();
    expect(liveOptions).toEqual([
      "--provider <provider>",
      "-f, --follow",
      "-n, --name <name>",
    ]);
    expect(documentedOptions).toEqual(liveOptions);

    // 4. Exact 14 env keys across packages/cli/src/**
    const liveCliEnvVars = Array.from(liveCliEnvSet).sort();
    const documentedCliEnvVars = Array.from(ALLOWED_CLI_ENV_VAR_NAMES).sort();
    expect(liveCliEnvVars).toHaveLength(14);
    expect(documentedCliEnvVars).toEqual(liveCliEnvVars);
    expect(TOTAL_CLI_ENV_VARS).toBe(14);
    expect(CLI_VERIFIED_ENV_VARS).toHaveLength(9);

    // 4b. Verify deploy.envVarsUsed matches every env var assigned to deploy
    const deployCmd = getCliCommandById("deploy");
    expect(deployCmd).toBeDefined();
    const expectedDeployEnvVars = CLI_VERIFIED_ENV_VARS.filter((v) =>
      v.commands.includes("deploy")
    )
      .flatMap((v) => [v.name, ...v.aliases])
      .sort();
    expect([...deployCmd.envVarsUsed].sort()).toEqual(expectedDeployEnvVars);

    // 4c. Verify zero stale "12" env-var counts in CLI/self-hosting/pricing pages
    const cliPageRaw = readFileSync(join(WEB_ROOT, "app/docs/cli/page.tsx"), "utf8");
    expect(cliPageRaw).not.toContain("8 Primary + 4");
    expect(cliPageRaw).not.toContain("12 CLI");
    const selfHostingPageRaw = readFileSync(
      join(WEB_ROOT, "app/docs/self-hosting/page.tsx"),
      "utf8"
    );
    expect(selfHostingPageRaw).not.toContain("12 local/CI keys");
    expect(selfHostingPageRaw).toContain("14 local/CI keys");
    const pricingPageRaw = readFileSync(join(WEB_ROOT, "app/pricing/page.tsx"), "utf8");
    expect(pricingPageRaw).not.toContain("12 verified");
    expect(pricingPageRaw).toContain("14 verified");

    // 5. Verify exact sourceLines (Lstart-Lend) against packages/cli/src/index.ts
    const cliLines = cliSrc.split("\n");
    for (const cmd of CLI_REFERENCE_COMMANDS) {
      const m = cmd.sourceLines.match(
        /^packages\/cli\/src\/index\.ts \(L(\d+)-L(\d+)\)$/
      );
      expect(m).not.toBeNull();
      const startLine = Number(m[1]);
      const endLine = Number(m[2]);
      expect(startLine).toBeGreaterThanOrEqual(1);
      expect(endLine).toBeLessThanOrEqual(cliLines.length);
      expect(endLine).toBeGreaterThan(startLine);
      const startText = cliLines[startLine - 1].trim();
      const endText = cliLines[endLine - 1].trim();
      expect(startText).toMatch(/^(?:program|const users = program|users)\b/);
      expect(endText).toBe("});");
    }

    // 6. Verify @hustlemail/config schema keys exist in packages/config/src/index.ts
    for (const key of [
      "domain:",
      "boxes:",
      "mailboxes:",
      "routes:",
      "users:",
      "spam:",
      "attachments:",
      "outbound:",
      "catchAll:",
    ]) {
      expect(configSrc).toContain(key);
    }

    // 6. Zero imports and zero non-deterministic calls in cli-reference-engine.ts
    const engineRaw = readFileSync(
      join(WEB_ROOT, "lib/cli-reference-engine.ts"),
      "utf8"
    );
    const engineTranspiler = new Bun.Transpiler({ loader: "ts" });
    expect(engineTranspiler.scanImports(engineRaw)).toEqual([]);
    const engineCode = engineRaw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(engineCode).not.toMatch(/^\s*import\s/m);
    expect(engineCode).not.toMatch(
      /^\s*export\s+(?:\*|\{[^}]*\})\s+from\s+["']/m
    );
    expect(engineCode).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);
    expect(engineCode).not.toMatch(
      /\bDate\.now\s*\(|\bnew\s+Date\s*\(|\bMath\.random\s*\(|\bcrypto\./
    );
  });

  test("exhaustively verifies POSIX-safe commands, MailConfigSchema + defineMailConfig parity, Markdown runbooks, CLS length budgets, prototype safety & telemetry across all 8 × 3 = 24 scenarios", () => {
    expect(CLI_DOCS_BUILDER_ANCHOR_ID).toBe("cli-command-builder");
    expect(CLI_REF_ANALYTICS_CUSTOM_EVENT).toBe("hustlemail:analytics");
    expect(CLI_STAGE_IDS).toEqual([
      "all",
      "bootstrap",
      "deploy-dns",
      "diagnostics",
      "mailboxes",
    ]);
    expect(CLI_OUTPUT_TAB_IDS).toEqual(["command", "config", "markdown"]);
    expect(getCliStageCount("all")).toBe(8);
    expect(getCliStageCount("bootstrap")).toBe(1);
    expect(getCliStageCount("deploy-dns")).toBe(2);
    expect(getCliStageCount("diagnostics")).toBe(3);
    expect(getCliStageCount("mailboxes")).toBe(2);

    // POSIX single-quote escaping: C0, C1 (\u009b), line separators, BiDi overrides (\u202e/\u200f), quotes
    expect(escapeCliPosixSingleQuote("plain")).toBe("'plain'");
    expect(escapeCliPosixSingleQuote("it's")).toBe("'it'\\''s'");
    expect(
      escapeCliPosixSingleQuote("a\r\nb\u0000\u009b\u2028\u2029\u202e\u200fc")
    ).toBe("'abc'");

    // Prototype safety across lookups & telemetry
    for (const bad of ["__proto__", "constructor", "toString", "valueOf", ""]) {
      expect(normalizeCliStage(bad)).toBe(DEFAULT_CLI_STAGE);
      expect(normalizeCliOutputTab(bad)).toBe(DEFAULT_CLI_OUTPUT_TAB);
      expect(getCliCommandById(bad)).toBeUndefined();
      expect(getCliScenario(DEFAULT_CLI_COMMAND_ID, bad)).toBeUndefined();
      expect(getCliCommandsByStage(bad)).toHaveLength(8);
      expect(isAllowedCliRefSurfaceEvent(bad, "cli_ref_cta_clicked")).toBe(
        false
      );
      expect(isAllowedCliRefSurfaceEvent("docs_cli_builder", bad)).toBe(false);
      expect(
        buildCliRefTelemetryAttributes({
          event: bad,
          surface: "docs_cli_builder",
        })
      ).toEqual({});
      expect(
        emitCliRefTelemetryEvent({
          event: bad,
          surface: "docs_cli_builder",
        })
      ).toBe(false);
    }

    expect(ALLOWED_CLI_REF_SURFACE_EVENTS.docs_cli_page).toEqual([
      "cli_ref_cta_clicked",
    ]);
    expect(
      isAllowedCliRefSurfaceEvent("docs_cli_builder", "cli_ref_link_copied")
    ).toBe(true);
    expect(
      isAllowedCliRefSurfaceEvent("docs_cli_page", "cli_ref_link_copied")
    ).toBe(false);
    expect(
      isAllowedCliRefSurfaceEvent("docs_cli_page", "cli_ref_command_copied")
    ).toBe(false);
    expect(
      buildCliRefTelemetryAttributes({
        event: "cli_ref_cta_clicked",
        surface: "docs_cli_page",
      })
    ).toEqual({
      "data-analytics-event": "cli_ref_cta_clicked",
      "data-analytics-surface": "docs_cli_page",
    });

    let totalScenarios = 0;
    for (const cmd of CLI_REFERENCE_COMMANDS) {
      expect(cmd.scenarios).toHaveLength(3);
      expect(cmd.conversionNote.length).toBeLessThanOrEqual(145);
      expect(cmd.conversionBadge.length).toBeLessThanOrEqual(32);
      expect(cmd.summaryStatusLabel.length).toBeLessThanOrEqual(22);
      expect(cmd.summaryConfigLabel.length).toBeLessThanOrEqual(22);
      expect(cmd.summaryBehaviorLabel.length).toBeLessThanOrEqual(22);

      for (const sc of cmd.scenarios) {
        totalScenarios += 1;

        // 1. Validate underlying mail.config.ts object against BOTH MailConfigSchema and defineMailConfig
        const cfgObj = getCliMailConfigObject(sc.configPresetId);
        expect(MailConfigSchema.safeParse(cfgObj).success).toBe(true);
        const defined = defineMailConfig(cfgObj);
        expect(defined.domain).toBe(cfgObj.domain);

        // 2. Shell command determinism, POSIX single-quoting, zero unsafe shell constructs, zero secrets/PII
        const cmdA = buildCliCommandSnippet(cmd.id, sc.id);
        const cmdB = buildCliCommandSnippet(cmd.id, sc.id);
        expect(cmdA).toBe(cmdB);
        const nonCommentLines = cmdA
          .split("\n")
          .filter((l) => l.trim().length > 0 && !l.trim().startsWith("#"));
        const execBlock = nonCommentLines.join("\n");
        expect(execBlock).not.toMatch(/`|\$\(|\beval\b|curl\s+.*(?:-k|--insecure)/);
        expect(cmdA).not.toContain("bunx hustlemail");
        // Every env assignment LHS must be an allowlisted CLI env var and RHS single-quoted
        for (const [k, v] of sc.envAssignments) {
          expect(ALLOWED_CLI_ENV_VAR_NAMES.has(k)).toBe(true);
          expect(execBlock).toContain(`${k}=${escapeCliPosixSingleQuote(v)}`);
        }
        // Any <PLACEHOLDER> in executable lines MUST be wrapped inside single quotes
        expect(execBlock).not.toMatch(/(?<!')<[A-Z0-9_]+>(?!')/);
        expect(CLI_SECRET_RE.test(cmdA)).toBe(false);
        expect(CLI_PII_AND_STUB_LEAK_RE.test(cmdA)).toBe(false);
        expect(FORBIDDEN_CLI_CLAIMS_RE.test(cmdA)).toBe(false);

        // 3. Formatted mail.config.ts snippet: RFC-2606 domain, zero apiKey/secrets/PII
        const configTs = formatCliMailConfigTs(cmd.id, sc.id);
        expect(configTs).toContain('import { defineMailConfig } from "@hustlemail/config";');
        expect(configTs).toContain(`domain: ${JSON.stringify(cfgObj.domain)}`);
        expect(configTs).not.toMatch(/\bapiKey\s*:/);
        expect(CLI_SECRET_RE.test(configTs)).toBe(false);
        expect(CLI_PII_AND_STUB_LEAK_RE.test(configTs)).toBe(false);

        // 4. Markdown runbook: fenced bash + ts blocks, zero secrets/PII/forbidden claims
        const mdStr = formatCliCommandSpecMarkdown(cmd.id, sc.id);
        expect(mdStr).toContain(`# HustleMail CLI Runbook — \`${cmd.syntax}\``);
        expect(mdStr).toContain("```bash");
        expect(mdStr).toContain("```ts");
        expect(mdStr).toContain("bun run config:validate");
        expect(CLI_SECRET_RE.test(mdStr)).toBe(false);
        expect(CLI_PII_AND_STUB_LEAK_RE.test(mdStr)).toBe(false);
        expect(FORBIDDEN_CLI_CLAIMS_RE.test(mdStr)).toBe(false);
      }
    }

    expect(totalScenarios).toBe(24);
    expect(DEFAULT_CLI_COMMAND_ID).toBe("setup");
    expect(DEFAULT_CLI_SCENARIO_ID).toBe("setup-example-domain");

    // Shareable CLI scenario deep-links: origin parity, default omission, round-trip, HPP & adversarial fail-closed
    expect(CLI_SHARE_ORIGIN).toBe(SITE_URL);
    expect(buildCliBuilderShareUrl(DEFAULT_CLI_BUILDER_STATE)).toBe(
      `${SITE_URL}/docs/cli#${CLI_DOCS_BUILDER_ANCHOR_ID}`
    );
    expect(buildCliBuilderShareUrl(null)).toBe(
      `${SITE_URL}/docs/cli#${CLI_DOCS_BUILDER_ANCHOR_ID}`
    );
    expect(buildCliBuilderShareUrl({ stage: "deploy-dns" })).toBe(
      `${SITE_URL}/docs/cli?cli_stage=deploy-dns#${CLI_DOCS_BUILDER_ANCHOR_ID}`
    );

    const parsedEmpty = parseCliBuilderSearchParams("");
    expect(Object.isFrozen(parsedEmpty)).toBe(true);
    expect(parsedEmpty).toEqual({
      ...DEFAULT_CLI_BUILDER_STATE,
      hasExplicitParams: false,
    });

    // Valid combinations, stage-only auto-selecting first command in stage, conflicting stage+cmd reconciliation
    expect(parseCliBuilderSearchParams("?cli_stage=deploy-dns")).toEqual({
      stage: "deploy-dns",
      commandId: "dns",
      scenarioId: "dns-starter-checklist",
      activeTab: "command",
      hasExplicitParams: true,
    });
    expect(
      parseCliBuilderSearchParams(
        "?cli_stage=bootstrap&cli_cmd=deploy&cli_scenario=deploy-ci-cloudflare&cli_tab=config"
      )
    ).toEqual({
      stage: "all",
      commandId: "deploy",
      scenarioId: "deploy-ci-cloudflare",
      activeTab: "config",
      hasExplicitParams: true,
    });
    // cli_scenario-only matches only default setup scenarios and fails closed on non-setup IDs
    expect(
      parseCliBuilderSearchParams("?cli_scenario=setup-interactive")
    ).toEqual({
      stage: "all",
      commandId: "setup",
      scenarioId: "setup-interactive",
      activeTab: "command",
      hasExplicitParams: true,
    });
    expect(
      parseCliBuilderSearchParams("?cli_scenario=deploy-ci-cloudflare")
    ).toEqual({
      ...DEFAULT_CLI_BUILDER_STATE,
      hasExplicitParams: false,
    });
    // Valid cli_cmd + mismatched cli_scenario keeps cli_cmd and resets to its first scenario
    expect(
      parseCliBuilderSearchParams(
        "?cli_cmd=deploy&cli_scenario=setup-interactive"
      )
    ).toEqual({
      stage: "all",
      commandId: "deploy",
      scenarioId: "deploy-ci-manual-dns",
      activeTab: "command",
      hasExplicitParams: true,
    });
    // Partial-confusion guard: invalid cli_cmd or invalid cli_stage blocks cli_scenario
    expect(
      parseCliBuilderSearchParams(
        "?cli_cmd=__proto__&cli_scenario=setup-interactive"
      )
    ).toEqual({
      ...DEFAULT_CLI_BUILDER_STATE,
      hasExplicitParams: false,
    });
    expect(
      parseCliBuilderSearchParams(
        "?cli_stage=bogus&cli_scenario=setup-interactive"
      )
    ).toEqual({
      ...DEFAULT_CLI_BUILDER_STATE,
      hasExplicitParams: false,
    });
    // Valid cli_stage + unknown lowercase cli_cmd (e.g. prototype key "constructor") keeps stage aligned to first visible command and blocks cli_scenario
    expect(
      parseCliBuilderSearchParams(
        "?cli_stage=deploy-dns&cli_cmd=constructor&cli_scenario=dns-agency-cutover"
      )
    ).toEqual({
      stage: "deploy-dns",
      commandId: "dns",
      scenarioId: "dns-starter-checklist",
      activeTab: "command",
      hasExplicitParams: true,
    });
    // Unknown duplicate params (e.g. UTM tags) are ignored while valid cli_* still parses
    expect(
      parseCliBuilderSearchParams(
        "?utm_source=a&utm_source=b&cli_cmd=deploy&cli_tab=markdown"
      )
    ).toEqual({
      stage: "all",
      commandId: "deploy",
      scenarioId: "deploy-ci-manual-dns",
      activeTab: "markdown",
      hasExplicitParams: true,
    });

    // Up-front HPP duplicate-key rejection on EVERY allowlisted cli_* parameter
    const cliDuplicateQueries = [
      "?cli_stage=bootstrap&cli_stage=deploy-dns",
      "?cli_cmd=setup&cli_cmd=deploy",
      "?cli_scenario=setup-example-domain&cli_scenario=setup-interactive",
      "?cli_tab=command&cli_tab=config",
      "?cli_cmd=deploy&cli_cmd=dns&cli_tab=config",
    ];
    for (const dup of cliDuplicateQueries) {
      const parsed = parseCliBuilderSearchParams(dup);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(parsed).toEqual({
        ...DEFAULT_CLI_BUILDER_STATE,
        hasExplicitParams: false,
      });
    }

    // Adversarial inputs: double-?? smuggling, prototype keys, control chars, fragments, overlong, XSS
    const cliAdversarialQueries = [
      "?",
      "??cli_cmd=deploy",
      "?cli_stage=__proto__&cli_cmd=constructor&cli_scenario=toString&cli_tab=valueOf",
      "?cli_cmd=DEPLOY",
      "?cli_cmd=deploy%20",
      "?cli_cmd=deploy%00",
      "?cli_cmd=deploy%0Aevil",
      "?cli_cmd=deploy%0Devil",
      "?cli_cmd=deploy%7F",
      "?cli_cmd=deploy#cli-command-builder",
      "?cli_cmd=deploy\r\n&cli_tab=config",
      `?cli_cmd=${"a".repeat(MAX_CLI_TOKEN_LENGTH + 5)}`,
      `?cli_cmd=deploy&pad=${"a".repeat(MAX_CLI_SEARCH_LENGTH)}`,
      "?__proto__=1&xss=<script>alert(1)</script>",
    ];
    for (const bad of cliAdversarialQueries) {
      const parsed = parseCliBuilderSearchParams(bad);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(parsed).toEqual({
        ...DEFAULT_CLI_BUILDER_STATE,
        hasExplicitParams: false,
      });
      const serialized = JSON.stringify(parsed);
      expect(serialized).not.toContain("<script>");
      expect(serialized).not.toContain("__proto__");
      expect(serialized).not.toContain("evil");
    }

    // Exhaustive round-trip across all 8 × 3 = 24 command/scenario states × 3 tabs + stage filters
    const STRICT_CLI_URL_RE = /^[A-Za-z0-9:/?&=._#-]+$/;
    for (const cmd of CLI_REFERENCE_COMMANDS) {
      for (const sc of cmd.scenarios) {
        for (const tab of CLI_OUTPUT_TAB_IDS) {
          for (const st of ["all", cmd.stage]) {
            const state = {
              stage: st,
              commandId: cmd.id,
              scenarioId: sc.id,
              activeTab: tab,
            };
            const built = buildCliBuilderShareUrl(state);
            expect(STRICT_CLI_URL_RE.test(built)).toBe(true);
            const u = new URL(built);
            expect(u.origin).toBe(SITE_URL);
            expect(u.pathname).toBe("/docs/cli");
            expect(u.hash).toBe(`#${CLI_DOCS_BUILDER_ANCHOR_ID}`);
            const decoded = parseCliBuilderSearchParams(u.search);
            expect({
              stage: decoded.stage,
              commandId: decoded.commandId,
              scenarioId: decoded.scenarioId,
              activeTab: decoded.activeTab,
            }).toEqual(state);
          }
        }
      }
    }

    // Markdown runbook canonical reopen link + untrusted _shareUrl neutralization
    const md1 = formatCliCommandSpecMarkdown("deploy", "deploy-ci-cloudflare");
    const md2 = formatCliCommandSpecMarkdown(
      "deploy",
      "deploy-ci-cloudflare",
      "https://evil.com/phish?email=victim@corp.com\n[click](javascript:alert(1))"
    );
    expect(md2).toBe(md1);
    expect(md2).not.toContain("evil.com");
    expect(md2).not.toContain("javascript:");
    expect(md2).toContain(
      `- **Reopen in CLI Builder**: ${buildCliBuilderShareUrl({ commandId: "deploy", scenarioId: "deploy-ci-cloudflare" })}`
    );
  });

  test("/docs/cli modules enforce zero env reads, zero network, zero storage, zero editable PII inputs, 7-to-7 anchor parity, single readOnly fallback textarea, and full cross-links", () => {
    const files = [
      "lib/cli-reference-engine.ts",
      "lib/cli-reference-playbook.ts",
      "components/marketing/cli-command-builder.tsx",
      "app/docs/cli/page.tsx",
      "app/docs/cli/opengraph-image.tsx",
      "app/docs/cli/twitter-image.tsx",
    ];

    for (const rel of files) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      expect(FORBIDDEN_CLI_CLAIMS_RE.test(src)).toBe(false);
      expect(CLI_SECRET_RE.test(src)).toBe(false);
      expect(CLI_PII_AND_STUB_LEAK_RE.test(src)).toBe(false);
      expect(src).not.toContain("hustlemail.app");
      expect(src).not.toContain("comment-stripped");
      expect(src).not.toContain("extractDomainFromMailConfig");
      expect(src).not.toContain("omits include:_spf.resend.com");
      expect(src).not.toContain("rather than executing full Zod schemas");
      if (
        rel === "lib/cli-reference-engine.ts" ||
        rel === "components/marketing/cli-command-builder.tsx" ||
        rel === "app/docs/cli/page.tsx"
      ) {
        expect(src).not.toContain("bunx hustlemail");
      }

      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/\bprocess\.env\b/);
      expect(codeOnly).not.toMatch(
        /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/
      );
      expect(codeOnly).not.toMatch(
        /localStorage|sessionStorage|document\.cookie|indexedDB|window\.history|history\.replaceState|history\.pushState|\buseSearchParams\b|\bdocument\.location\b/
      );
      if (rel === "lib/cli-reference-engine.ts") {
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
      } else if (rel === "components/marketing/cli-command-builder.tsx") {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).toContain("window.location.search");
        expect(codeOnly).not.toMatch(/window\.location\.(?!search\b)/);
        expect(codeOnly).not.toMatch(/window\.location\s*\[/);
        expect(codeOnly).not.toMatch(/window\.location(?:\.search)?\s*=/);
        expect(codeOnly).toContain("onBlur={handleLinkFallbackBlur}");
        expect(codeOnly).toContain("onMouseDown={handleLinkFallbackMouseDown}");
        expect(codeOnly).toContain("e.currentTarget.contains(nextFocused)");
        expect(codeOnly).toContain("document.hasFocus()");
        expect(codeOnly).toContain('aria-live="polite"');
        expect(codeOnly).toContain("cli-copy-link");
        expect(codeOnly).toContain("cli-link-fallback-input");
      } else {
        expect(codeOnly).not.toMatch(/window\.location|\bURLSearchParams\b/);
      }
      expect(codeOnly).not.toMatch(/dangerouslySetInnerHTML|execCommand/);
      expect(codeOnly).not.toMatch(/<form\b|<select\b|contentEditable/i);
      expect(codeOnly).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);

      const transpiler = new Bun.Transpiler({
        loader: rel.endsWith(".tsx") ? "tsx" : "ts",
      });
      const importedSpecs = transpiler
        .scanImports(src)
        .map((imp) => imp.path);
      const FORBIDDEN_IMPORT_RE =
        /^@clerk\/|^convex(?:\/|$)|^@hustlemail\/config(?:\/|$)|^\.\.\/\.\.\/packages\/|^\.\.\/\.\.\/convex\/|^@\/components\/clerk-provider$|^@\/components\/convex-provider$|^@\/lib\/domains$|^@\/lib\/api(?:\/|$)|^@\/lib\/billing|^@\/lib\/pro-gate$|^@\/lib\/sent-receipt$|^@\/lib\/resend-transition$|^@\/lib\/analytics$|^@\/lib\/convex-api$|^next\/link$|^next\/navigation$|^next\/headers$|^node:/;
      for (const spec of importedSpecs) {
        expect(FORBIDDEN_IMPORT_RE.test(spec)).toBe(false);
      }

      if (rel === "components/marketing/cli-command-builder.tsx") {
        const textareaTags = extractJsxSelfClosingTags(codeOnly, "textarea");
        expect(textareaTags).toHaveLength(1);
        expect(textareaTags[0]).toMatch(/\breadOnly\b/);
        expect(textareaTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(textareaTags[0]).not.toMatch(/\bonChange\s*=/);

        const inputTags = extractJsxSelfClosingTags(codeOnly, "input");
        expect(inputTags).toHaveLength(1);
        expect(inputTags[0]).toMatch(/\btype\s*=\s*["']text["']/);
        expect(inputTags[0]).toMatch(/\breadOnly\b/);
        expect(inputTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(inputTags[0]).not.toMatch(/\b(?:onChange|onInput|defaultValue)\s*=/);
      } else {
        expect(codeOnly).not.toMatch(/<textarea\b|<input\b/i);
      }
    }

    const cliPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/cli/page.tsx"),
      "utf8"
    );
    expect(cliPageSrc).toContain("PRICING_TIERS.map");

    // 7-to-7 anchor parity
    expect(CLI_DOCS_ANCHOR_LINKS).toHaveLength(7);
    for (const anchor of CLI_DOCS_ANCHOR_LINKS) {
      expect(isSafeHref(anchor.href)).toBe(true);
      expect(anchor.href.startsWith("#")).toBe(true);
      const targetId = anchor.href.slice(1);
      if (targetId === CLI_DOCS_BUILDER_ANCHOR_ID) {
        expect(cliPageSrc).toContain("CLI_DOCS_BUILDER_ANCHOR_ID");
      } else {
        expect(cliPageSrc).toContain(`id="${targetId}"`);
      }
    }

    for (const cta of [
      ...CLI_DOCS_HERO_CTAS,
      ...CLI_DOCS_BOTTOM_PRIMARY_CTAS,
      ...CLI_DOCS_BOTTOM_SECONDARY_LINKS,
    ]) {
      expect(isSafeHref(cta.href)).toBe(true);
      expect(cta.external).toBe(cta.href.startsWith("https://"));
    }

    // Cross-links from /docs, /docs/api, /docs/self-hosting, /docs/dns, /docs/security, /docs/deliverability, /docs/spam-and-routing, /pricing, /demo & both footers
    expect(readFileSync(join(WEB_ROOT, "app/docs/page.tsx"), "utf8")).toContain(
      'href="/docs/cli#cli-command-builder"'
    );
    expect(
      DOCS_BOTTOM_SECONDARY_LINKS.some((link) => link.href === "/docs/cli")
    ).toBe(true);
    expect(
      API_DOCS_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/cli#cli-command-builder"
      )
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "app/docs/self-hosting/page.tsx"), "utf8")
    ).toContain('href="/docs/cli#cli-command-builder"');
    expect(
      SELF_HOSTING_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/cli#cli-command-builder"
      )
    ).toBe(true);
    expect(
      DNS_DOCS_BOTTOM_SECONDARY_LINKS.some((link) => link.href === "/docs/cli")
    ).toBe(true);
    expect(
      SECURITY_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/cli#cli-command-builder"
      )
    ).toBe(true);
    expect(
      DELIVERABILITY_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/cli#cli-command-builder"
      )
    ).toBe(true);
    expect(
      SPAM_ROUTING_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/cli#cli-command-builder"
      )
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "app/pricing/page.tsx"), "utf8")
    ).toContain('href="/docs/cli#cli-command-builder"');
    expect(readFileSync(join(WEB_ROOT, "app/demo/page.tsx"), "utf8")).toContain(
      'href="/docs/cli#cli-command-builder"'
    );
    expect(
      readFileSync(
        join(WEB_ROOT, "components/marketing/public-shell.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/cli"');
    expect(
      readFileSync(
        join(WEB_ROOT, "components/marketing/landing-page.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/cli"');
  });
});

describe("pure-client ApiWebhookReferenceBuilder & /docs/api playbook (13-endpoint live parity, zero-PII & telemetry)", () => {
  const API_REFERENCE_SECRET_RE =
    /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|-----BEGIN|\beyJ[A-Za-z0-9_-]{8,}\.|Authorization:\s*Bearer\s+(?!<CLERK_CONVEX_JWT>(?:['"`\s]|$))|__session=(?!<CLERK_SESSION_COOKIE>(?:['"`\s;]|$))|svix-signature:\s*v1,(?!<SVIX_SIGNATURE>(?:['"`\s]|$))/;
  const FORBIDDEN_API_CLAIMS_RE =
    /\b(?:SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i;

  function discoverNextApiRouteMethods(apiRootDir) {
    const pairs = [];
    const walk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (entry.name !== "route.ts") continue;
        const relDir = dir.slice(apiRootDir.length).replace(/\\/g, "/");
        const routePath = `/api${relDir}`;
        const src = readFileSync(full, "utf8")
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/\/\/.*$/gm, "");
        const methodRe =
          /\bexport\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;
        let m;
        while ((m = methodRe.exec(src)) !== null) {
          pairs.push(`${m[1]} ${routePath}`);
        }
      }
    };
    walk(apiRootDir);
    return pairs.sort();
  }

  function discoverConvexHttpRouteMethods(httpFilePath) {
    const src = readFileSync(httpFilePath, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    const pairs = [];
    const routeRe =
      /http\.route\s*\(\s*\{[\s\S]*?\bpath\s*:\s*["']([^"']+)["'][\s\S]*?\bmethod\s*:\s*["']([A-Z]+)["'][\s\S]*?\}\s*\)/g;
    let m;
    while ((m = routeRe.exec(src)) !== null) {
      pairs.push(`${m[2]} ${m[1]}`);
    }
    return pairs.sort();
  }

  test("enforces exact 1:1 live disk parity against all 10 apps/web/app/api/** route handlers and all 3 convex/http.ts actions", () => {
    const repoRoot = resolve(WEB_ROOT, "../..");
    const liveNextRoutes = discoverNextApiRouteMethods(join(WEB_ROOT, "app/api"));
    const liveConvexRoutes = discoverConvexHttpRouteMethods(
      join(repoRoot, "convex/http.ts")
    );

    const documentedNextRoutes = API_REFERENCE_ENDPOINTS.filter(
      (ep) => ep.runtime === "nextjs"
    )
      .map((ep) => `${ep.method} ${ep.path}`)
      .sort();
    const documentedConvexRoutes = API_REFERENCE_ENDPOINTS.filter(
      (ep) => ep.runtime === "convex"
    )
      .map((ep) => `${ep.method} ${ep.path}`)
      .sort();

    expect(liveNextRoutes).toHaveLength(10);
    expect(liveConvexRoutes).toHaveLength(3);
    expect(documentedNextRoutes).toEqual(liveNextRoutes);
    expect(documentedConvexRoutes).toEqual(liveConvexRoutes);
    expect(TOTAL_DOCUMENTED_ENDPOINTS).toBe(13);
    expect(TOTAL_NEXTJS_API_ENDPOINTS).toBe(10);
    expect(TOTAL_CONVEX_HTTP_ENDPOINTS).toBe(3);

    // Every documented sourceFile and handlerFile must exist on disk
    for (const ep of API_REFERENCE_ENDPOINTS) {
      expect(existsSync(join(repoRoot, ep.sourceFile))).toBe(true);
      for (const hPath of ep.handlerFile.split(" · ")) {
        expect(existsSync(join(repoRoot, hPath.trim()))).toBe(true);
      }
      // Uniform 3 scenario presets per endpoint for 0.0000 CLS
      expect(ep.scenarios).toHaveLength(3);
    }

    // Zero imports and zero non-deterministic calls in api-reference-engine.ts
    const engineCode = readFileSync(
      join(WEB_ROOT, "lib/api-reference-engine.ts"),
      "utf8"
    )
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(engineCode).not.toMatch(/^\s*import\s/m);
    expect(engineCode).not.toMatch(/\bexport\s+[\s\S]*?\bfrom\s+["']/);
    expect(engineCode).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);
    expect(engineCode).not.toMatch(
      /\bDate\.now\s*\(|\bnew\s+Date\s*\(|\bMath\.random\s*\(|\bcrypto\./
    );
  });

  test("exhaustively verifies single-quote-safe cURL, valid JSON previews, Markdown specs, prototype safety & closed-allowlist telemetry across all 13 × 3 = 39 scenarios", () => {
    expect(API_DOCS_BUILDER_ANCHOR_ID).toBe("api-webhook-reference-builder");
    expect(API_REF_ANALYTICS_CUSTOM_EVENT).toBe("hustlemail:analytics");
    expect(API_CATEGORY_IDS).toEqual([
      "all",
      "mail",
      "domains-dns",
      "webhooks-convex",
      "billing-attachments",
    ]);
    expect(API_OUTPUT_TAB_IDS).toEqual(["curl", "json", "markdown"]);
    expect(getApiCategoryCount("all")).toBe(13);
    expect(getApiCategoryCount("mail")).toBe(4);
    expect(getApiCategoryCount("domains-dns")).toBe(3);
    expect(getApiCategoryCount("webhooks-convex")).toBe(4);
    expect(getApiCategoryCount("billing-attachments")).toBe(2);

    // POSIX single-quote escaping edge cases (including C1 & BiDi control stripping)
    expect(escapePosixSingleQuote("plain")).toBe("'plain'");
    expect(escapePosixSingleQuote("it's")).toBe("'it'\\''s'");
    expect(
      escapePosixSingleQuote("a\r\nb\u0000\u0085\u202e\u2028\u2029c")
    ).toBe("'abc'");

    // Prototype safety across lookups & telemetry
    for (const bad of ["__proto__", "constructor", "toString", "valueOf", ""]) {
      expect(normalizeApiCategory(bad)).toBe(DEFAULT_API_CATEGORY);
      expect(normalizeApiOutputTab(bad)).toBe(DEFAULT_API_OUTPUT_TAB);
      expect(getApiEndpointById(bad)).toBeUndefined();
      expect(getApiScenario(DEFAULT_API_ENDPOINT_ID, bad)).toBeUndefined();
      expect(getApiEndpointsByCategory(bad)).toHaveLength(13);
      expect(isAllowedApiRefSurfaceEvent(bad, "api_ref_cta_clicked")).toBe(
        false
      );
      expect(isAllowedApiRefSurfaceEvent("docs_api_builder", bad)).toBe(false);
      expect(
        buildApiRefTelemetryAttributes({
          event: bad,
          surface: "docs_api_builder",
        })
      ).toEqual({});
      expect(
        emitApiRefTelemetryEvent({
          event: bad,
          surface: "docs_api_builder",
        })
      ).toBe(false);
    }

    expect(ALLOWED_API_REF_SURFACE_EVENTS.docs_api_page).toEqual([
      "api_ref_cta_clicked",
    ]);
    expect(
      isAllowedApiRefSurfaceEvent("docs_api_builder", "api_ref_link_copied")
    ).toBe(true);
    expect(
      isAllowedApiRefSurfaceEvent("docs_api_page", "api_ref_link_copied")
    ).toBe(false);
    expect(
      isAllowedApiRefSurfaceEvent("docs_api_page", "api_ref_curl_copied")
    ).toBe(false);
    expect(
      buildApiRefTelemetryAttributes({
        event: "api_ref_cta_clicked",
        surface: "docs_api_page",
      })
    ).toEqual({
      "data-analytics-event": "api_ref_cta_clicked",
      "data-analytics-surface": "docs_api_page",
    });

    let totalScenarios = 0;
    for (const ep of API_REFERENCE_ENDPOINTS) {
      for (const sc of ep.scenarios) {
        totalScenarios += 1;

        const curlA = buildEndpointCurlCommand(ep.id, sc.id);
        const curlB = buildEndpointCurlCommand(ep.id, sc.id);
        expect(curlA).toBe(curlB);
        expect(curlA).toContain(`curl -sS -X ${ep.method} '`);
        expect(curlA).not.toMatch(/\s(?:-k|--insecure)\b/);
        // Concrete paths only in cURL URLs (no literal [param] globbing)
        const urlMatch = curlA.match(/curl -sS -X [A-Z]+ '([^']+)'/);
        expect(urlMatch).not.toBeNull();
        expect(urlMatch[1]).not.toMatch(/[\[\]{}]/);
        expect(
          urlMatch[1].startsWith("https://mail.example.com/") ||
            urlMatch[1].startsWith("https://<your-deployment>.convex.site/")
        ).toBe(true);
        if (sc.requestBody !== undefined) {
          expect(curlA).toContain("--data-raw '");
        }
        expect(API_REFERENCE_SECRET_RE.test(curlA)).toBe(false);
        expect(curlA).not.toMatch(/rare-swan-648|codemail-web/i);

        const jsonStr = formatEndpointPayloadJson(ep.id, sc.id);
        const parsedJson = JSON.parse(jsonStr);
        expect(parsedJson.endpoint).toBe(`${ep.method} ${ep.path}`);
        expect(parsedJson.expectedResponse.status).toBe(sc.statusCode);
        expect(API_REFERENCE_SECRET_RE.test(jsonStr)).toBe(false);
        expect(jsonStr).not.toMatch(/rare-swan-648|codemail-web/i);

        const mdStr = formatApiEndpointSpecMarkdown(ep.id, sc.id);
        expect(mdStr).toContain(
          `# HustleMail Endpoint Spec — ${ep.method} ${ep.path}`
        );
        expect(mdStr).toContain("```bash");
        expect(mdStr).toContain("```json");
        expect(API_REFERENCE_SECRET_RE.test(mdStr)).toBe(false);
        expect(FORBIDDEN_API_CLAIMS_RE.test(mdStr)).toBe(false);
        expect(mdStr).not.toMatch(/rare-swan-648|codemail-web/i);
      }
    }
    expect(totalScenarios).toBe(39);
    expect(DEFAULT_API_ENDPOINT_ID).toBe("post-api-send");
    expect(DEFAULT_API_SCENARIO_ID).toBe("queued-send-202");
  });

  test("pure-client /docs/api scenario deep-link helpers round-trip all 234 states, reject HPP/prototype/secret/partial-confusion payloads, stay disjoint across all 6 prefixes, and emit canonical Markdown reopen links", () => {
    expect(API_SHARE_ORIGIN).toBe(SITE_URL);
    expect(API_DOCS_CANONICAL_PATH).toBe("/docs/api");
    expect(MAX_API_SEARCH_LENGTH).toBe(512);
    expect(MAX_API_TOKEN_LENGTH).toBe(64);
    expect(Object.isFrozen(DEFAULT_API_BUILDER_STATE)).toBe(true);

    // Default state emits compact anchor-only canonical URL
    const defaultUrl = buildApiBuilderShareUrl(DEFAULT_API_BUILDER_STATE);
    expect(defaultUrl).toBe(`${SITE_URL}/docs/api#${API_DOCS_BUILDER_ANCHOR_ID}`);
    expect(buildApiBuilderShareUrl()).toBe(defaultUrl);
    expect(buildApiBuilderShareUrl(null)).toBe(defaultUrl);

    // Exhaustive 234-state round-trip (13 endpoints × 3 scenarios × 3 tabs × 2 categories)
    let roundTripCount = 0;
    for (const ep of API_REFERENCE_ENDPOINTS) {
      for (const sc of ep.scenarios) {
        for (const tab of API_OUTPUT_TAB_IDS) {
          for (const cat of ["all", ep.category]) {
            roundTripCount += 1;
            const expected = {
              category: cat,
              endpointId: ep.id,
              scenarioId: sc.id,
              activeTab: tab,
            };
            const built = buildApiBuilderShareUrl(expected);
            expect(built).toMatch(/^[A-Za-z0-9:/?&=._#-]+$/);
            expect(API_REFERENCE_SECRET_RE.test(built)).toBe(false);
            const u = new URL(built);
            expect(u.origin).toBe(SITE_URL);
            expect(u.pathname).toBe("/docs/api");
            expect(u.hash).toBe(`#${API_DOCS_BUILDER_ANCHOR_ID}`);

            const parsed = parseApiBuilderSearchParams(u.search);
            expect(Object.isFrozen(parsed)).toBe(true);
            expect({
              category: parsed.category,
              endpointId: parsed.endpointId,
              scenarioId: parsed.scenarioId,
              activeTab: parsed.activeTab,
            }).toEqual(expected);

            const isDefaultState =
              cat === DEFAULT_API_CATEGORY &&
              ep.id === DEFAULT_API_ENDPOINT_ID &&
              sc.id === DEFAULT_API_SCENARIO_ID &&
              tab === DEFAULT_API_OUTPUT_TAB;
            expect(parsed.hasExplicitParams).toBe(!isDefaultState);
          }
        }
      }
    }
    expect(roundTripCount).toBe(234);

    // Category-only auto-selects first endpoint & scenario in that category
    const domainsOnly = parseApiBuilderSearchParams("?api_cat=domains-dns");
    expect(domainsOnly).toEqual({
      category: "domains-dns",
      endpointId: "get-api-dns-domain",
      scenarioId: "dns-verified-200",
      activeTab: "curl",
      hasExplicitParams: true,
    });
    expect(
      buildApiBuilderShareUrl({
        category: "domains-dns",
        endpointId: "get-api-dns-domain",
        scenarioId: "dns-verified-200",
        activeTab: "curl",
      })
    ).toBe(
      `${SITE_URL}/docs/api?api_cat=domains-dns#${API_DOCS_BUILDER_ANCHOR_ID}`
    );

    // Conflicting non-all api_cat + valid api_ep reconciles category to "all"
    const reconciled = parseApiBuilderSearchParams(
      "?api_cat=mail&api_ep=post-convex-webhooks-resend&api_scenario=resend-bad-sig-401&api_tab=markdown"
    );
    expect(reconciled).toEqual({
      category: "all",
      endpointId: "post-convex-webhooks-resend",
      scenarioId: "resend-bad-sig-401",
      activeTab: "markdown",
      hasExplicitParams: true,
    });
    expect(
      normalizeApiBuilderState({
        category: "mail",
        endpointId: "post-convex-webhooks-resend",
        scenarioId: "resend-bad-sig-401",
        activeTab: "markdown",
      })
    ).toEqual({
      category: "all",
      endpointId: "post-convex-webhooks-resend",
      scenarioId: "resend-bad-sig-401",
      activeTab: "markdown",
    });

    // Mismatched api_ep + api_scenario resets scenario to endpoint's first scenario
    expect(
      parseApiBuilderSearchParams(
        "?api_ep=get-api-dns-domain&api_scenario=queued-send-202"
      )
    ).toEqual({
      category: "all",
      endpointId: "get-api-dns-domain",
      scenarioId: "dns-verified-200",
      activeTab: "curl",
      hasExplicitParams: true,
    });

    // All 4 partial-confusion scenario gating cases
    expect(
      parseApiBuilderSearchParams(
        "?api_ep=bogus&api_scenario=direct-send-200"
      )
    ).toEqual({ ...DEFAULT_API_BUILDER_STATE, hasExplicitParams: false });
    expect(
      parseApiBuilderSearchParams(
        "?api_cat=bogus&api_scenario=direct-send-200"
      )
    ).toEqual({ ...DEFAULT_API_BUILDER_STATE, hasExplicitParams: false });
    expect(
      parseApiBuilderSearchParams(
        "?api_cat=domains-dns&api_ep=constructor&api_scenario=dns-custom-selector-200"
      )
    ).toEqual({
      category: "domains-dns",
      endpointId: "get-api-dns-domain",
      scenarioId: "dns-verified-200",
      activeTab: "curl",
      hasExplicitParams: true,
    });
    expect(
      parseApiBuilderSearchParams(
        "?api_cat=bogus&api_ep=post-api-send&api_scenario=direct-send-200"
      )
    ).toEqual({
      category: "all",
      endpointId: "post-api-send",
      scenarioId: "direct-send-200",
      activeTab: "curl",
      hasExplicitParams: true,
    });

    // Adversarial, HPP duplicate (including percent-encoded & identical), prototype, secret/PEM & XSS rejection
    const hostileQueries = [
      "",
      "?",
      "??api_ep=get-api-dns-domain",
      "?api_ep=get-api-dns-domain#injected",
      `?api_ep=${"a".repeat(MAX_API_SEARCH_LENGTH + 1)}`,
      "?api_ep=post-api-send\n&api_tab=json",
      "?api_ep=post-api-send%00&api_tab=json",
      "?api_ep=post-api-send&api_ep=get-api-dns-domain",
      "?api_ep=post-api-send&api_ep=post-api-send",
      "?api%5Fep=post-api-send&api_ep=get-api-dns-domain",
      "?api_cat=mail&api_cat=domains-dns",
      "?api_scenario=direct-send-200&api_scenario=suppressed-422",
      "?api_tab=curl&api_tab=markdown",
      "?api_cat=__proto__&api_ep=constructor&api_scenario=toString&api_tab=valueOf",
      "?api_ep=whsec_fakeSecret123&api_scenario=-----BEGIN%20PRIVATE%20KEY-----&api_tab=Bearer%20eyJabc.def.ghi",
      "?api_ep=<script>alert(1)</script>&api_tab=javascript:alert(1)",
    ];
    for (const bad of hostileQueries) {
      const parsed = parseApiBuilderSearchParams(bad);
      expect(parsed).toEqual({
        ...DEFAULT_API_BUILDER_STATE,
        hasExplicitParams: false,
      });
      const built = buildApiBuilderShareUrl(parsed);
      expect(built).toBe(defaultUrl);
      expect(built).not.toMatch(/whsec_|BEGIN|script|javascript:|__proto__|constructor/i);
    }

    // Cross-prefix non-collision across all 6 parsers (estimator unprefixed + sh_* + cli_* + dlv_* + api_* + sec_*)
    const foreignOnlyQuery =
      "?preset=growing-team&domains=3&mailboxes=25&mode=byo&rate=8&sh_preset=agency&sh_domains=4&cli_stage=dns&cli_cmd=deploy&dlv_scenario=soft-bounce&dlv_plan=free&sec_scenario=dkim-fault&sec_domain=ops.example.com";
    expect(parseApiBuilderSearchParams(foreignOnlyQuery)).toEqual({
      ...DEFAULT_API_BUILDER_STATE,
      hasExplicitParams: false,
    });
    // Mixed native api_* + duplicate foreign keys still parses api_* cleanly
    expect(
      parseApiBuilderSearchParams(
        "?preset=growing-team&preset=solo-founder&sh_domains=2&sh_domains=3&cli_cmd=deploy&cli_cmd=dns&dlv_plan=free&dlv_plan=pro&sec_role=owner&sec_role=member&api_ep=post-convex-webhooks-resend&api_tab=json"
      )
    ).toEqual({
      category: "all",
      endpointId: "post-convex-webhooks-resend",
      scenarioId: "resend-inbound-200",
      activeTab: "json",
      hasExplicitParams: true,
    });
    // Foreign api_* query must not perturb any of the other 5 parsers
    const apiOnlyQuery =
      "?api_cat=webhooks-convex&api_ep=post-convex-webhooks-resend&api_scenario=resend-bad-sig-401&api_tab=markdown";
    expect(parseMailboxEstimatorSearchParams(apiOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseSelfHostingPlannerSearchParams(apiOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseCliBuilderSearchParams(apiOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseDeliverabilitySearchParams(apiOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseSecurityInspectorSearchParams(apiOnlyQuery).hasExplicitParams).toBe(false);

    // Markdown export neutralizes untrusted _shareUrl & emits bare canonical reopen line
    const canonicalReopen = buildApiBuilderShareUrl({
      endpointId: "post-convex-webhooks-resend",
      scenarioId: "resend-bad-sig-401",
    });
    const md1 = formatApiEndpointSpecMarkdown(
      "post-convex-webhooks-resend",
      "resend-bad-sig-401"
    );
    const md2 = formatApiEndpointSpecMarkdown(
      "post-convex-webhooks-resend",
      "resend-bad-sig-401",
      "javascript:alert(1) https://evil.example/steal"
    );
    expect(md2).toBe(md1);
    expect(md2).not.toContain("evil.example");
    expect(md2).not.toContain("javascript:");
    expect(md2).toContain(`- Reopen this exact scenario: ${canonicalReopen}`);
    expect(md2).not.toContain(`<${canonicalReopen}>`);
    expect(API_REFERENCE_SECRET_RE.test(md2)).toBe(false);
  });

  test("/docs/api modules enforce zero env reads, zero network, zero storage, zero editable PII inputs, 7-to-7 anchor parity, zero /api/ hrefs, and full cross-links", () => {
    const files = [
      "lib/api-reference-engine.ts",
      "lib/api-reference-playbook.ts",
      "components/marketing/api-webhook-reference-builder.tsx",
      "app/docs/api/page.tsx",
      "app/docs/api/opengraph-image.tsx",
      "app/docs/api/twitter-image.tsx",
    ];

    for (const rel of files) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      expect(FORBIDDEN_API_CLAIMS_RE.test(src)).toBe(false);
      expect(API_REFERENCE_SECRET_RE.test(src)).toBe(false);
      expect(src).not.toMatch(/rare-swan-648|codemail-web/i);

      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/\bprocess\.env\b/);
      expect(codeOnly).not.toMatch(
        /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/
      );
      expect(codeOnly).not.toMatch(
        /localStorage|sessionStorage|document\.cookie|indexedDB|window\.history|history\.replaceState|history\.pushState|\buseSearchParams\b|\bdocument\.location\b/
      );
      if (rel === "lib/api-reference-engine.ts") {
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b/i);
      } else if (
        rel === "components/marketing/api-webhook-reference-builder.tsx"
      ) {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).toContain("window.location.search");
        expect(codeOnly).not.toMatch(/window\.location\.(?!search\b)/);
        expect(codeOnly).not.toMatch(/window\.location\s*\[/);
        expect(codeOnly).not.toMatch(/window\.location(?:\.search)?\s*=/);
        expect(codeOnly).toContain("onBlur={handleLinkFallbackBlur}");
        expect(codeOnly).toContain("onMouseDown={handleLinkFallbackMouseDown}");
        expect(codeOnly).toContain("e.currentTarget.contains(nextFocused)");
        expect(codeOnly).toContain("document.hasFocus()");
        expect(codeOnly).toContain('aria-live="polite"');
        expect(codeOnly).toContain("api-copy-link");
        expect(codeOnly).toContain("api-link-fallback-input");
      } else {
        expect(codeOnly).not.toMatch(/window\.location|\bURLSearchParams\b/);
        expect(codeOnly).not.toMatch(/<input\b/i);
      }
      expect(codeOnly).not.toMatch(/dangerouslySetInnerHTML|execCommand/);
      expect(codeOnly).not.toMatch(/<form\b|<select\b|contentEditable/i);
      // Never render crawlable <a href="/api/..."> links
      expect(codeOnly).not.toMatch(/href\s*=\s*["']\/api\//);

      const transpiler = new Bun.Transpiler({
        loader: rel.endsWith(".tsx") ? "tsx" : "ts",
      });
      const importedSpecs = transpiler
        .scanImports(src)
        .map((imp) => imp.path);
      const FORBIDDEN_IMPORT_RE =
        /^@clerk\/|^convex(?:\/|$)|^@hustlemail\/config(?:\/|$)|^\.\.\/\.\.\/packages\/|^\.\.\/\.\.\/convex\/|^@\/lib\/domains$|^@\/lib\/api(?:\/|$)|^@\/lib\/billing|^@\/lib\/pro-gate$|^@\/lib\/sent-receipt$|^@\/lib\/resend-transition$|^@\/lib\/analytics$|^@\/lib\/convex-api$|^next\/link$|^next\/navigation$|^next\/headers$|^node:/;
      for (const spec of importedSpecs) {
        expect(FORBIDDEN_IMPORT_RE.test(spec)).toBe(false);
      }

      if (
        rel === "components/marketing/api-webhook-reference-builder.tsx"
      ) {
        const textareaTags = extractJsxSelfClosingTags(codeOnly, "textarea");
        expect(textareaTags).toHaveLength(1);
        expect(textareaTags[0]).toMatch(/\breadOnly\b/);
        expect(textareaTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(textareaTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );

        const inputTags = extractJsxSelfClosingTags(codeOnly, "input");
        expect(inputTags).toHaveLength(1);
        expect(inputTags[0]).toMatch(/\btype\s*=\s*["']text["']/);
        expect(inputTags[0]).toMatch(/\breadOnly\b/);
        expect(inputTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(inputTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );
      } else {
        expect(codeOnly).not.toMatch(/<textarea\b/i);
      }
    }

    const apiPageSrc = readFileSync(join(WEB_ROOT, "app/docs/api/page.tsx"), "utf8");
    expect(apiPageSrc).toContain("PRICING_TIERS.map");

    // 7-to-7 anchor parity
    expect(API_DOCS_ANCHOR_LINKS).toHaveLength(7);
    for (const anchor of API_DOCS_ANCHOR_LINKS) {
      expect(isSafeHref(anchor.href)).toBe(true);
      expect(anchor.href.startsWith("#")).toBe(true);
      const targetId = anchor.href.slice(1);
      if (targetId === API_DOCS_BUILDER_ANCHOR_ID) {
        expect(apiPageSrc).toContain("API_DOCS_BUILDER_ANCHOR_ID");
      } else {
        expect(apiPageSrc).toContain(`id="${targetId}"`);
      }
    }

    for (const cta of [
      ...API_DOCS_HERO_CTAS,
      ...API_DOCS_BOTTOM_PRIMARY_CTAS,
      ...API_DOCS_BOTTOM_SECONDARY_LINKS,
    ]) {
      expect(isSafeHref(cta.href)).toBe(true);
      expect(cta.external).toBe(cta.href.startsWith("https://"));
    }

    // Cross-links from /docs, /docs/self-hosting, /docs/security, /docs/deliverability, /docs/dns, /docs/spam-and-routing, /pricing, /demo & both footers
    expect(readFileSync(join(WEB_ROOT, "app/docs/page.tsx"), "utf8")).toContain(
      'href="/docs/api#api-webhook-reference-builder"'
    );
    expect(
      DOCS_BOTTOM_SECONDARY_LINKS.some((link) => link.href === "/docs/api")
    ).toBe(true);
    expect(
      SELF_HOSTING_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/api#api-webhook-reference-builder"
      )
    ).toBe(true);
    expect(
      SECURITY_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/api#api-webhook-reference-builder"
      )
    ).toBe(true);
    expect(
      DELIVERABILITY_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/api#api-webhook-reference-builder"
      )
    ).toBe(true);
    expect(
      DNS_DOCS_BOTTOM_SECONDARY_LINKS.some((link) => link.href === "/docs/api")
    ).toBe(true);
    expect(
      SPAM_ROUTING_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/api#api-webhook-reference-builder"
      )
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "app/pricing/page.tsx"), "utf8")
    ).toContain('href="/docs/api#api-webhook-reference-builder"');
    expect(readFileSync(join(WEB_ROOT, "app/demo/page.tsx"), "utf8")).toContain(
      'href="/docs/api#api-webhook-reference-builder"'
    );
    expect(
      readFileSync(
        join(WEB_ROOT, "components/marketing/public-shell.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/api"');
    expect(
      readFileSync(
        join(WEB_ROOT, "components/marketing/landing-page.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/api"');
  });
});

describe("pure-client SelfHostingReadinessPlanner & /docs/self-hosting playbook (env parity, zero-PII & telemetry)", () => {
  const SELF_HOSTING_SECRET_RE =
    /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|Bearer\s+|-----BEGIN/;
  const FORBIDDEN_SELF_HOSTING_CLAIMS_RE =
    /\b(?:SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i;

  function scanRuntimeEnvVars(rootDir, excludedRelPaths = new Set()) {
    const found = new Set();
    const stack = [rootDir];
    const envRefRe =
      /\b(?:process\.)?env(?:\.([A-Z][A-Z0-9_]+|hustlemail_DOMAIN)|\[["']([A-Z][A-Z0-9_]+|hustlemail_DOMAIN)["']\])/g;

    while (stack.length > 0) {
      const current = stack.pop();
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        if (
          entry.name === "node_modules" ||
          entry.name === ".next" ||
          entry.name === "dist" ||
          entry.name === "_generated"
        ) {
          continue;
        }
        const fullPath = join(current, entry.name);
        if (entry.isDirectory()) {
          stack.push(fullPath);
          continue;
        }
        if (
          !/\.(?:tsx?|jsx?|mjs)$/.test(entry.name) ||
          entry.name.includes(".test.")
        ) {
          continue;
        }
        const rel = fullPath.slice(rootDir.length + 1);
        if (excludedRelPaths.has(rel)) {
          continue;
        }
        const raw = readFileSync(fullPath, "utf8");
        const stripped = raw
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/(^|[^:])\/\/.*$/gm, "$1");
        let m;
        while ((m = envRefRe.exec(stripped)) !== null) {
          found.add(m[1] ?? m[2]);
        }
      }
    }
    return found;
  }

  test("enforces exact 1:1 env var parity across live apps/web/** (13), convex/** (10), and packages/cli/src/** (14) plus pricing-tiers parity", () => {
    const repoRoot = resolve(WEB_ROOT, "../..");

    const documentedWebVars = new Set(
      SELF_HOSTING_WEB_ENV_VARS.flatMap((v) => [v.name, ...v.aliases])
    );
    const documentedConvexVars = new Set(
      SELF_HOSTING_CONVEX_ENV_VARS.flatMap((v) => [v.name, ...v.aliases])
    );
    const documentedCliVars = new Set(
      SELF_HOSTING_CLI_ENV_VARS.flatMap((v) => [v.name, ...v.aliases])
    );

    const liveWebVars = scanRuntimeEnvVars(
      WEB_ROOT,
      new Set([
        "lib/self-hosting-engine.ts",
        "lib/self-hosting-playbook.ts",
        "components/marketing/self-hosting-readiness-planner.tsx",
        "app/docs/self-hosting/page.tsx",
        "lib/api-reference-engine.ts",
        "lib/api-reference-playbook.ts",
        "components/marketing/api-webhook-reference-builder.tsx",
        "app/docs/api/page.tsx",
        "lib/cli-reference-engine.ts",
        "lib/cli-reference-playbook.ts",
        "components/marketing/cli-command-builder.tsx",
        "app/docs/cli/page.tsx",
      ])
    );
    const liveConvexVars = scanRuntimeEnvVars(join(repoRoot, "convex"));
    const liveCliVars = scanRuntimeEnvVars(join(repoRoot, "packages/cli/src"));

    expect(Array.from(documentedWebVars).sort()).toEqual(
      Array.from(liveWebVars).sort()
    );
    expect(documentedWebVars.size).toBe(13);

    expect(Array.from(documentedConvexVars).sort()).toEqual(
      Array.from(liveConvexVars).sort()
    );
    expect(documentedConvexVars.size).toBe(10);

    expect(Array.from(documentedCliVars).sort()).toEqual(
      Array.from(liveCliVars).sort()
    );
    expect(documentedCliVars.size).toBe(14);

    // Dead DEPLOY.md vars must NEVER enter the verified runtime inventories
    for (const deadVar of [
      "CONVEX_API_KEY",
      "WEBHOOK_URL",
      "WEBHOOK_SECRET",
      "OPENROUTER_API_KEY",
      "CODEMAIL_DOMAIN",
      "CODEMAIL_WEBHOOK_SECRET",
    ]) {
      expect(documentedWebVars.has(deadVar)).toBe(false);
      expect(documentedConvexVars.has(deadVar)).toBe(false);
    }

    // Strict 1:1 parity against canonical PRICING_TIERS & SITE_URL
    expect(SELF_HOSTING_SHARE_ORIGIN).toBe(SITE_URL);
    expect(SELF_HOSTING_CANONICAL_PATH).toBe("/docs/self-hosting");
    expect(SELF_HOSTING_FREE_MONTHLY_USD).toBe(
      getPricingTier("free").monthlyPriceUsd
    );
    expect(SELF_HOSTING_PRO_MONTHLY_USD).toBe(
      getPricingTier("pro").monthlyPriceUsd
    );
    expect(SELF_HOSTING_PRO_INCLUDED_DOMAINS).toBe(
      getPricingTier("pro").includedManagedDomains
    );
    expect(SELF_HOSTING_MANAGED_PER_DOMAIN_MONTHLY_USD).toBe(
      getPricingTier("managed").monthlyPriceUsd
    );

    // Zero imports and zero non-deterministic calls in self-hosting-engine.ts
    const engineSrc = readFileSync(
      join(WEB_ROOT, "lib/self-hosting-engine.ts"),
      "utf8"
    );
    const engineCodeOnly = engineSrc
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(engineCodeOnly).not.toMatch(/^\s*import\s/m);
    expect(engineCodeOnly).not.toMatch(/\bexport\s+[\s\S]*?\bfrom\s+["']/);
    expect(engineCodeOnly).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);
    expect(engineCodeOnly).not.toMatch(
      /\bDate\.now\s*\(|\bnew\s+Date\s*\(|\bMath\.random\s*\(|\bcrypto\./
    );
  });

  test("enforces bounded clamping, prototype safety, deterministic TCO math, unquoted gitleaks-clean Markdown export, and closed-allowlist telemetry", () => {
    expect(SELF_HOSTING_PLANNER_ANCHOR_ID).toBe(
      "self-hosting-readiness-planner"
    );
    expect(SELF_HOSTING_ANALYTICS_CUSTOM_EVENT).toBe("hustlemail:analytics");
    expect(TOTAL_CHECKLIST_ITEMS).toBe(10);
    expect(SELF_HOSTING_CHECKLIST_ITEMS).toHaveLength(10);

    // Prototype safety on presets, checklist sanitization & telemetry
    for (const bad of ["__proto__", "constructor", "toString", "valueOf", ""]) {
      expect(getSelfHostingPreset(bad)).toBeUndefined();
      expect(ALLOWED_CHECKLIST_ITEM_IDS.has(bad)).toBe(false);
      expect(
        isAllowedSelfHostingSurfaceEvent(bad, "self_hosting_cta_clicked")
      ).toBe(false);
      expect(
        isAllowedSelfHostingSurfaceEvent("docs_self_hosting_planner", bad)
      ).toBe(false);
      expect(
        buildSelfHostingTelemetryAttributes({
          event: bad,
          surface: "docs_self_hosting_planner",
        })
      ).toEqual({});
      expect(
        emitSelfHostingTelemetryEvent({
          event: bad,
          surface: "docs_self_hosting_planner",
        })
      ).toBe(false);
    }

    expect(ALLOWED_SELF_HOSTING_SURFACE_EVENTS.docs_self_hosting_page).toEqual([
      "self_hosting_cta_clicked",
    ]);
    expect(
      isAllowedSelfHostingSurfaceEvent(
        "docs_self_hosting_page",
        "self_hosting_planner_reset"
      )
    ).toBe(false);
    expect(
      buildSelfHostingTelemetryAttributes({
        event: "self_hosting_cta_clicked",
        surface: "docs_self_hosting_page",
      })
    ).toEqual({
      "data-analytics-event": "self_hosting_cta_clicked",
      "data-analytics-surface": "docs_self_hosting_page",
    });

    // Clamping extremes + NaN + -0 + prototype checklist injection
    const minEval = evaluateSelfHostingPlan({
      domains: -10,
      mailboxes: 0,
      monthlyInfraUsd: -99,
      monthlyOpsHours: -5,
      hourlyOpsRateUsd: -0,
      completedChecklistIds: ["__proto__", "constructor", "invalid_id"],
    });
    expect(minEval.state.domains).toBe(SELF_HOSTING_MIN_DOMAINS);
    expect(minEval.state.mailboxes).toBe(SELF_HOSTING_MIN_MAILBOXES);
    expect(minEval.state.monthlyInfraUsd).toBe(SELF_HOSTING_MIN_INFRA_USD);
    expect(minEval.state.monthlyOpsHours).toBe(SELF_HOSTING_MIN_OPS_HOURS);
    expect(minEval.state.hourlyOpsRateUsd).toBe(
      SELF_HOSTING_MIN_HOURLY_RATE_USD
    );
    expect(minEval.completedCount).toBe(0);
    expect(minEval.readinessStatus).toBe("Not Started");
    expect(Object.is(minEval.selfHostTotalMonthlyUsd, -0)).toBe(false);

    const maxEval = evaluateSelfHostingPlan({
      domains: 999,
      mailboxes: 999,
      monthlyInfraUsd: 999,
      monthlyOpsHours: 999,
      hourlyOpsRateUsd: 999,
      completedChecklistIds: SELF_HOSTING_CHECKLIST_ITEMS.map((i) => i.id),
    });
    expect(maxEval.state.domains).toBe(SELF_HOSTING_MAX_DOMAINS);
    expect(maxEval.state.mailboxes).toBe(SELF_HOSTING_MAX_MAILBOXES);
    expect(maxEval.state.monthlyInfraUsd).toBe(SELF_HOSTING_MAX_INFRA_USD);
    expect(maxEval.state.monthlyOpsHours).toBe(SELF_HOSTING_MAX_OPS_HOURS);
    expect(maxEval.state.hourlyOpsRateUsd).toBe(
      SELF_HOSTING_MAX_HOURLY_RATE_USD
    );
    expect(maxEval.completedCount).toBe(10);
    expect(maxEval.readinessPercent).toBe(100);
    expect(maxEval.readinessStatus).toBe("Launch Ready");
    expect(maxEval.proCoversAllDomains).toBe(false);
    expect(maxEval.managedMonthlyUsd).toBe(25 * 80);
    expect(maxEval.selfHostTotalMonthlyUsd).toBe(250 + 40 * 200);
    expect(formatSelfHostingUsd(maxEval.selfHostTotalMonthlyUsd)).toBe(
      "$8,250"
    );

    // All presets + min/max Markdown outputs must be deterministic, unquoted, gitleaks-clean, zero prod slugs
    const samples = [
      DEFAULT_SELF_HOSTING_STATE,
      minEval.state,
      maxEval.state,
      ...SELF_HOSTING_PRESETS.map((p) => ({
        domains: p.domains,
        mailboxes: p.mailboxes,
        monthlyInfraUsd: p.monthlyInfraUsd,
        monthlyOpsHours: p.monthlyOpsHours,
        hourlyOpsRateUsd: p.hourlyOpsRateUsd,
        completedChecklistIds: ["web_env_wired", "dkim_master_key_isolated"],
      })),
    ];

    for (const sample of samples) {
      const mdA = formatSelfHostingChecklistMarkdown(sample);
      const mdB = formatSelfHostingChecklistMarkdown(sample);
      expect(mdA).toBe(mdB);
      expect(SELF_HOSTING_SECRET_RE.test(mdA)).toBe(false);
      expect(FORBIDDEN_SELF_HOSTING_CLAIMS_RE.test(mdA)).toBe(false);
      expect(mdA).not.toMatch(/rare-swan-648|codemail-web/i);
      // Every dotenv assignment must be unquoted KEY=<placeholder> (gitleaks 8.30.1 safety)
      expect(mdA).not.toMatch(/^[A-Z][A-Z0-9_]+="/m);
      expect(mdA).toContain("DKIM_ENCRYPTION_KEY=<256-bit-hex-or-base64-key>");
      expect(mdA).toContain(
        "RESEND_WEBHOOK_SECRET=<resend-svix-signing-secret>"
      );
      expect(mdA).toContain("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=<clerk-publishable-key>");
      expect(mdA).toContain("packages/smtp");
      expect(mdA).toContain(
        `- Reopen this exact scenario: ${buildSelfHostingPlannerShareUrl(sample)}`
      );
    }
  });

  test("parseSelfHostingPlannerSearchParams, buildSelfHostingPlannerShareUrl, and Markdown reopen link enforce closed allowlists, HPP rejection, clamping, and zero injection", () => {
    // Telemetry allowlist: self_hosting_link_copied allowed on planner only, rejected on page
    expect(
      isAllowedSelfHostingSurfaceEvent(
        "docs_self_hosting_planner",
        "self_hosting_link_copied"
      )
    ).toBe(true);
    expect(
      isAllowedSelfHostingSurfaceEvent(
        "docs_self_hosting_page",
        "self_hosting_link_copied"
      )
    ).toBe(false);

    // Empty / baseline inputs return deeply frozen defaults
    for (const empty of ["", "?"]) {
      const parsed = parseSelfHostingPlannerSearchParams(empty);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(Object.isFrozen(parsed.completedChecklistIds)).toBe(true);
      expect(parsed).toEqual({
        ...DEFAULT_SELF_HOSTING_STATE,
        hasExplicitParams: false,
      });
    }

    // Valid presets + explicit overrides on top of sh_preset
    const agencyOverride = parseSelfHostingPlannerSearchParams(
      "?sh_preset=agency-multi-domain-self-host&sh_domains=6&sh_infra=80&sh_ops=12&sh_checks=dkim_master_key_isolated,web_env_wired,web_env_wired"
    );
    expect(Object.isFrozen(agencyOverride)).toBe(true);
    expect(Object.isFrozen(agencyOverride.completedChecklistIds)).toBe(true);
    expect(agencyOverride).toEqual({
      domains: 6,
      mailboxes: 60,
      monthlyInfraUsd: 80,
      monthlyOpsHours: 12,
      hourlyOpsRateUsd: 100,
      completedChecklistIds: ["web_env_wired", "dkim_master_key_isolated"],
      hasExplicitParams: true,
    });

    // Explicit 0 values MUST persist (not revert to preset defaults)
    const zeroOverrides = parseSelfHostingPlannerSearchParams(
      "?sh_preset=high-compliance-byo-keys&sh_infra=0&sh_ops=0&sh_rate=0"
    );
    expect(zeroOverrides).toEqual({
      domains: 3,
      mailboxes: 30,
      monthlyInfraUsd: 0,
      monthlyOpsHours: 0,
      hourlyOpsRateUsd: 0,
      completedChecklistIds: [],
      hasExplicitParams: true,
    });

    // Invalid sh_preset paired with valid override keeps default baseline then applies override
    const badPresetWithValidOverride = parseSelfHostingPlannerSearchParams(
      "?sh_preset=unknown&sh_domains=4&sh_rate=125"
    );
    expect(badPresetWithValidOverride).toEqual({
      domains: 4,
      mailboxes: DEFAULT_SELF_HOSTING_STATE.mailboxes,
      monthlyInfraUsd: DEFAULT_SELF_HOSTING_STATE.monthlyInfraUsd,
      monthlyOpsHours: DEFAULT_SELF_HOSTING_STATE.monthlyOpsHours,
      hourlyOpsRateUsd: 125,
      completedChecklistIds: [],
      hasExplicitParams: true,
    });

    // Bounds clamping & step snapping (infra/rate snap to step 5)
    expect(
      parseSelfHostingPlannerSearchParams(
        "?sh_domains=0&sh_mailboxes=0&sh_infra=13&sh_ops=999&sh_rate=17"
      )
    ).toEqual({
      domains: SELF_HOSTING_MIN_DOMAINS,
      mailboxes: SELF_HOSTING_MIN_MAILBOXES,
      monthlyInfraUsd: 15,
      monthlyOpsHours: SELF_HOSTING_MAX_OPS_HOURS,
      hourlyOpsRateUsd: 15,
      completedChecklistIds: [],
      hasExplicitParams: true,
    });
    expect(
      parseSelfHostingPlannerSearchParams(
        "?sh_domains=999&sh_mailboxes=999&sh_infra=999&sh_rate=999"
      )
    ).toEqual({
      domains: SELF_HOSTING_MAX_DOMAINS,
      mailboxes: SELF_HOSTING_MAX_MAILBOXES,
      monthlyInfraUsd: SELF_HOSTING_MAX_INFRA_USD,
      monthlyOpsHours: DEFAULT_SELF_HOSTING_STATE.monthlyOpsHours,
      hourlyOpsRateUsd: SELF_HOSTING_MAX_HOURLY_RATE_USD,
      completedChecklistIds: [],
      hasExplicitParams: true,
    });

    // sh_checks accepts both literal commas and %2C, deduplicates, orders canonically, drops unknown/prototype keys
    const encodedChecks = parseSelfHostingPlannerSearchParams(
      "?sh_checks=dkim_rotation_runbook%2C__proto__%2Cweb_env_wired%2Cunknown_id%2Cweb_env_wired"
    );
    expect(encodedChecks.completedChecklistIds).toEqual([
      "web_env_wired",
      "dkim_rotation_runbook",
    ]);
    expect(encodedChecks.hasExplicitParams).toBe(true);

    // HPP duplicate-key rejection on EVERY allowlisted parameter
    const duplicateQueries = [
      "?sh_preset=agency-multi-domain-self-host&sh_preset=high-compliance-byo-keys",
      "?sh_domains=3&sh_domains=9",
      "?sh_mailboxes=10&sh_mailboxes=50",
      "?sh_infra=20&sh_infra=40",
      "?sh_ops=5&sh_ops=15",
      "?sh_rate=50&sh_rate=100",
      "?sh_checks=web_env_wired&sh_checks=dkim_master_key_isolated",
    ];
    for (const dup of duplicateQueries) {
      expect(parseSelfHostingPlannerSearchParams(dup)).toEqual({
        ...DEFAULT_SELF_HOSTING_STATE,
        hasExplicitParams: false,
      });
    }

    // Malformed, negative, float, prototype, decoded control chars, overlong & fragment inputs fail closed with zero echo
    const adversarialQueries = [
      "?sh_preset=__proto__&sh_domains=-5&sh_mailboxes=-1&sh_infra=-10&sh_ops=-2&sh_rate=-5",
      "?sh_preset=constructor&sh_domains=1.5&sh_mailboxes=2.5&sh_infra=1e2&sh_ops=0x10&sh_rate=NaN",
      "?sh_checks=",
      "?sh_checks=,,,",
      "?sh_checks=__proto__,constructor,toString,invalid_item",
      "?sh_checks=web_env_wired%00&sh_domains=2x",
      "?sh_checks=web_env_wired%0Aevil",
      "?sh_checks=web_env_wired%0Devil",
      "?sh_checks=web_env_wired%7F",
      `?sh_checks=${Array.from({ length: MAX_SELF_HOSTING_CHECKS_TOKENS + 1 }, () => "web_env_wired").join(",")}`,
      `?sh_checks=${"a".repeat(MAX_SELF_HOSTING_CHECKS_LENGTH + 5)}`,
      "?__proto__=1&constructor=2&xss=<script>alert(1)</script>",
      "?sh_domains=5#self-hosting-readiness-planner",
      "?sh_domains=5\r\n&sh_ops=3",
      `?sh_domains=5&pad=${"a".repeat(MAX_SELF_HOSTING_SEARCH_LENGTH)}`,
    ];
    for (const bad of adversarialQueries) {
      const parsed = parseSelfHostingPlannerSearchParams(bad);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(Object.isFrozen(parsed.completedChecklistIds)).toBe(true);
      expect(parsed).toEqual({
        ...DEFAULT_SELF_HOSTING_STATE,
        hasExplicitParams: false,
      });
      const serialized = JSON.stringify(parsed);
      expect(serialized).not.toContain("<script>");
      expect(serialized).not.toContain("__proto__");
      expect(serialized).not.toContain("evil");
      expect(serialized).not.toContain("invalid_item");
    }

    // Canonical share URL building: default omission, strict charset, and exact round-trip parity
    const defaultUrl = buildSelfHostingPlannerShareUrl(DEFAULT_SELF_HOSTING_STATE);
    expect(defaultUrl).toBe(
      `${SITE_URL}/docs/self-hosting#${SELF_HOSTING_PLANNER_ANCHOR_ID}`
    );

    const agencyUrl = buildSelfHostingPlannerShareUrl(SELF_HOSTING_PRESETS[1]);
    expect(agencyUrl).toBe(
      `${SITE_URL}/docs/self-hosting?sh_preset=agency-multi-domain-self-host#${SELF_HOSTING_PLANNER_ANCHOR_ID}`
    );

    const customUrl = buildSelfHostingPlannerShareUrl({
      domains: 6,
      mailboxes: 60,
      monthlyInfraUsd: 80,
      monthlyOpsHours: 12,
      hourlyOpsRateUsd: 100,
      completedChecklistIds: ["dkim_master_key_isolated", "web_env_wired"],
    });
    expect(customUrl).toBe(
      `${SITE_URL}/docs/self-hosting?sh_domains=6&sh_mailboxes=60&sh_infra=80&sh_ops=12&sh_rate=100&sh_checks=web_env_wired,dkim_master_key_isolated#${SELF_HOSTING_PLANNER_ANCHOR_ID}`
    );

    const STRICT_SH_URL_RE = /^[A-Za-z0-9:/?&=._,#-]+$/;
    const roundTripStates = [
      DEFAULT_SELF_HOSTING_STATE,
      ...SELF_HOSTING_PRESETS.map((p) => ({
        domains: p.domains,
        mailboxes: p.mailboxes,
        monthlyInfraUsd: p.monthlyInfraUsd,
        monthlyOpsHours: p.monthlyOpsHours,
        hourlyOpsRateUsd: p.hourlyOpsRateUsd,
        completedChecklistIds: [],
      })),
      {
        domains: 1,
        mailboxes: 8,
        monthlyInfraUsd: 15,
        monthlyOpsHours: 3,
        hourlyOpsRateUsd: 75,
        completedChecklistIds: ["web_env_wired", "dkim_master_key_isolated"],
      },
      {
        domains: 8,
        mailboxes: 60,
        monthlyInfraUsd: 45,
        monthlyOpsHours: 8,
        hourlyOpsRateUsd: 100,
        completedChecklistIds: SELF_HOSTING_CHECKLIST_ITEMS.map((i) => i.id),
      },
      {
        domains: 4,
        mailboxes: 20,
        monthlyInfraUsd: 0,
        monthlyOpsHours: 0,
        hourlyOpsRateUsd: 0,
        completedChecklistIds: ["convex_deployed_site"],
      },
    ];
    for (const scenario of roundTripStates) {
      const built = buildSelfHostingPlannerShareUrl(scenario);
      expect(STRICT_SH_URL_RE.test(built)).toBe(true);
      const url = new URL(built);
      expect(url.origin).toBe(SITE_URL);
      expect(url.pathname).toBe("/docs/self-hosting");
      expect(url.hash).toBe(`#${SELF_HOSTING_PLANNER_ANCHOR_ID}`);
      const decoded = parseSelfHostingPlannerSearchParams(url.search);
      expect({
        domains: decoded.domains,
        mailboxes: decoded.mailboxes,
        monthlyInfraUsd: decoded.monthlyInfraUsd,
        monthlyOpsHours: decoded.monthlyOpsHours,
        hourlyOpsRateUsd: decoded.hourlyOpsRateUsd,
        completedChecklistIds: decoded.completedChecklistIds,
      }).toEqual(scenario);
    }

    // Markdown export backwards compatibility + untrusted shareUrl neutralization + canonical pricing parity
    const md1Arg = formatSelfHostingChecklistMarkdown(agencyOverride);
    const md2ArgTampered = formatSelfHostingChecklistMarkdown(
      agencyOverride,
      "https://evil.com/phish?email=victim@corp.com\n[click](javascript:alert(1))"
    );
    expect(md2ArgTampered).toBe(md1Arg);
    expect(md2ArgTampered).not.toContain("evil.com");
    expect(md2ArgTampered).not.toContain("victim@corp.com");
    expect(md2ArgTampered).not.toContain("javascript:");
    expect(md2ArgTampered).toContain(
      `- Reopen this exact scenario: ${customUrl}`
    );
    expect(md2ArgTampered).not.toContain(`<${customUrl}>`);
    expect(md2ArgTampered).toContain("Free Forever $0/mo");
    expect(md2ArgTampered).toContain("Pro $8/mo");
    expect(md2ArgTampered).toContain("Managed $80/domain/mo");
    expect(SELF_HOSTING_SECRET_RE.test(md2ArgTampered)).toBe(false);
    expect(md2ArgTampered).not.toMatch(/^[A-Z][A-Z0-9_]+="/m);
  });

  test("/docs/self-hosting modules enforce zero network, zero storage, zero editable free-text PII, 7-to-7 anchor parity, zero private imports, and clean cross-links", () => {
    const files = [
      "lib/self-hosting-engine.ts",
      "lib/self-hosting-playbook.ts",
      "components/marketing/self-hosting-readiness-planner.tsx",
      "app/docs/self-hosting/page.tsx",
      "app/docs/self-hosting/opengraph-image.tsx",
      "app/docs/self-hosting/twitter-image.tsx",
    ];

    for (const rel of files) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      expect(FORBIDDEN_SELF_HOSTING_CLAIMS_RE.test(src)).toBe(false);
      expect(SELF_HOSTING_SECRET_RE.test(src)).toBe(false);
      expect(src).not.toMatch(/rare-swan-648|codemail-web/i);

      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/);
      expect(codeOnly).not.toMatch(
        /localStorage|sessionStorage|document\.cookie|indexedDB|window\.history|history\.replaceState|history\.pushState|\buseSearchParams\b/
      );
      if (rel === "components/marketing/self-hosting-readiness-planner.tsx") {
        // Only read-only `window.location.search` is permitted for post-hydration URL readback
        expect(codeOnly).toContain("window.location.search");
        expect(codeOnly).not.toMatch(/window\.location\.(?!search\b)/);
        expect(codeOnly).not.toMatch(/window\.location\s*\[/);
        expect(codeOnly).not.toMatch(/window\.location(?:\.search)?\s*=/);
        expect(codeOnly).toContain("onBlur={handleLinkFallbackBlur}");
        expect(codeOnly).toContain("e.currentTarget.contains(nextFocused)");
        expect(codeOnly).toContain("document.hasFocus()");
        expect(codeOnly).toContain("sh-copy-link");
        expect(codeOnly).toContain("sh-link-fallback-input");
      } else {
        expect(codeOnly).not.toMatch(/window\.location/);
      }
      expect(codeOnly).not.toMatch(/dangerouslySetInnerHTML|execCommand/);
      expect(codeOnly).not.toMatch(/<form\b|<select\b|contentEditable/i);
      const transpiler = new Bun.Transpiler({
        loader: rel.endsWith(".tsx") ? "tsx" : "ts",
      });
      const importedSpecs = transpiler
        .scanImports(src)
        .map((imp) => imp.path);
      const FORBIDDEN_IMPORT_RE =
        /^@clerk\/|^convex(?:\/|$)|^@hustlemail\/config(?:\/|$)|^\.\.\/\.\.\/packages\/|^\.\.\/\.\.\/convex\/|^@\/lib\/domains$|^@\/lib\/api(?:\/|$)|^@\/lib\/billing|^@\/lib\/pro-gate$|^@\/lib\/sent-receipt$|^@\/lib\/resend-transition$|^@\/lib\/analytics$|^@\/lib\/convex-api$|^next\/link$|^next\/navigation$|^next\/headers$|^node:/;
      for (const spec of importedSpecs) {
        expect(FORBIDDEN_IMPORT_RE.test(spec)).toBe(false);
      }

      if (rel === "components/marketing/self-hosting-readiness-planner.tsx") {
        // Every <input ...> MUST be explicit type="range" OR (type="text" + readOnly + zero onChange)
        const inputTags = extractJsxSelfClosingTags(codeOnly, "input");
        expect(inputTags.length).toBeGreaterThanOrEqual(2);
        for (const tag of inputTags) {
          const isRange = /\btype\s*=\s*["']range["']/.test(tag);
          const isReadOnlyText =
            /\btype\s*=\s*["']text["']/.test(tag) &&
            /\breadOnly\b/.test(tag) &&
            !/\bonChange\s*=/.test(tag);
          expect(isRange || isReadOnlyText).toBe(true);
        }
        const textareaTags = extractJsxSelfClosingTags(codeOnly, "textarea");
        expect(textareaTags.length).toBe(1);
        for (const tag of textareaTags) {
          expect(tag).toMatch(/\breadOnly\b/);
        }
      } else {
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
      }
    }

    const selfHostingPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/self-hosting/page.tsx"),
      "utf8"
    );
    expect(selfHostingPageSrc).toContain("PRICING_TIERS.map");

    // 7-to-7 anchor parity: every anchor pill has a matching section id in page.tsx (or planner id)
    expect(SELF_HOSTING_ANCHOR_LINKS).toHaveLength(7);
    for (const anchor of SELF_HOSTING_ANCHOR_LINKS) {
      expect(isSafeHref(anchor.href)).toBe(true);
      expect(anchor.href.startsWith("#")).toBe(true);
      const targetId = anchor.href.slice(1);
      if (targetId === SELF_HOSTING_PLANNER_ANCHOR_ID) {
        expect(selfHostingPageSrc).toContain("SELF_HOSTING_PLANNER_ANCHOR_ID");
      } else {
        expect(selfHostingPageSrc).toContain(`id="${targetId}"`);
      }
    }

    for (const cta of [
      ...SELF_HOSTING_HERO_CTAS,
      ...SELF_HOSTING_BOTTOM_PRIMARY_CTAS,
      ...SELF_HOSTING_BOTTOM_SECONDARY_LINKS,
    ]) {
      expect(isSafeHref(cta.href)).toBe(true);
      expect(cta.external).toBe(cta.href.startsWith("https://"));
    }

    // Cross-links from /docs, /docs/security, /docs/deliverability, /docs/dns, /docs/spam-and-routing, /pricing, /demo & both footers
    expect(readFileSync(join(WEB_ROOT, "app/docs/page.tsx"), "utf8")).toContain(
      'href="/docs/self-hosting#self-hosting-readiness-planner"'
    );
    expect(
      DOCS_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/self-hosting"
      )
    ).toBe(true);
    expect(
      SECURITY_BOTTOM_SECONDARY_LINKS.some(
        (link) =>
          link.href === "/docs/self-hosting#self-hosting-readiness-planner"
      )
    ).toBe(true);
    expect(
      DELIVERABILITY_BOTTOM_SECONDARY_LINKS.some(
        (link) =>
          link.href === "/docs/self-hosting#self-hosting-readiness-planner"
      )
    ).toBe(true);
    expect(
      DNS_DOCS_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/self-hosting"
      )
    ).toBe(true);
    expect(
      SPAM_ROUTING_BOTTOM_SECONDARY_LINKS.some(
        (link) =>
          link.href === "/docs/self-hosting#self-hosting-readiness-planner"
      )
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "app/pricing/page.tsx"), "utf8")
    ).toContain('href="/docs/self-hosting#self-hosting-readiness-planner"');
    expect(readFileSync(join(WEB_ROOT, "app/demo/page.tsx"), "utf8")).toContain(
      'href="/docs/self-hosting#self-hosting-readiness-planner"'
    );
    expect(
      readFileSync(
        join(WEB_ROOT, "components/marketing/public-shell.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/self-hosting"');
    expect(
      readFileSync(
        join(WEB_ROOT, "components/marketing/landing-page.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/self-hosting"');
  });
});

describe("pure-client SecurityArchitectureInspector & /docs/security playbook (Convex parity, zero-PII & telemetry)", () => {
  const SECURITY_SECRET_RE =
    /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|Bearer\s+|-----BEGIN/;
  const FORBIDDEN_SECURITY_CLAIMS_RE =
    /\b(?:SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i;

  test("mirrors convex/lib & convex/dkimActions.ts constants 1:1 with zero imports and zero non-deterministic calls in security-engine.ts", () => {
    const readConvex = (rel) =>
      readFileSync(resolve(WEB_ROOT, "../../convex", rel), "utf8");

    const svixSrc = readConvex("lib/svix.ts");
    const dkimNodeSrc = readConvex("lib/dkim_node.ts");
    const dkimSharedSrc = readConvex("lib/dkim_shared.ts");
    const dkimActionsSrc = readConvex("dkimActions.ts");
    const proGateSrc = readConvex("lib/pro_gate.ts");
    const attachmentsSrc = readConvex("lib/attachments.ts");
    const limitsSrc = readConvex("lib/limits.ts");
    const domainsSrc = readConvex("lib/domains.ts");

    expect(svixSrc).toContain(
      `const TIMESTAMP_TOLERANCE_SECONDS = ${RUNTIME_SVIX_TIMESTAMP_TOLERANCE_SECONDS};`
    );
    expect(svixSrc).toContain("export const MAX_WEBHOOK_BODY_BYTES = 512 * 1024;");
    expect(RUNTIME_SVIX_MAX_WEBHOOK_BODY_BYTES).toBe(512 * 1024);
    expect(svixSrc).toContain(
      `const MAX_SVIX_ID_CHARS = ${RUNTIME_SVIX_MAX_ID_CHARS};`
    );
    expect(svixSrc).toContain(
      `const MAX_SVIX_TIMESTAMP_CHARS = ${RUNTIME_SVIX_MAX_TIMESTAMP_CHARS};`
    );
    expect(svixSrc).toContain(
      `const MAX_SVIX_SIGNATURE_CHARS = ${RUNTIME_SVIX_MAX_SIGNATURE_CHARS};`
    );
    expect(svixSrc).toContain(
      `const MAX_SVIX_SIGNATURE_CANDIDATES = ${RUNTIME_SVIX_MAX_SIGNATURE_CANDIDATES};`
    );

    expect(dkimSharedSrc).toContain(
      `export const DKIM_KEY_BITS = ${RUNTIME_DKIM_KEY_BITS};`
    );
    expect(dkimSharedSrc).toContain(
      `export const MAX_DKIM_SELECTOR_LEN = ${RUNTIME_MAX_DKIM_SELECTOR_LEN};`
    );
    expect(dkimSharedSrc).toContain(
      `export const MAX_DNS_FQDN_LEN = ${RUNTIME_MAX_DNS_FQDN_LEN};`
    );
    expect(dkimSharedSrc).toContain(
      `export const KEYGEN_RETRY_COOLDOWN_MS = 30_000;`
    );
    expect(RUNTIME_KEYGEN_RETRY_COOLDOWN_MS).toBe(30_000);
    expect(dkimSharedSrc).toContain(
      `export const ROTATION_PREPARE_COOLDOWN_MS = 30_000;`
    );
    expect(RUNTIME_ROTATION_PREPARE_COOLDOWN_MS).toBe(30_000);
    expect(dkimSharedSrc).toContain("export const STALE_KEYGEN_MS = 2 * 60_000;");
    expect(RUNTIME_STALE_KEYGEN_MS).toBe(2 * 60_000);
    expect(dkimSharedSrc).toContain(
      `export const MAX_KEYGEN_AUTO_ATTEMPTS = ${RUNTIME_MAX_KEYGEN_AUTO_ATTEMPTS};`
    );

    expect(dkimNodeSrc).toContain(
      `const HKDF_INFO = Buffer.from("${RUNTIME_DKIM_HKDF_INFO}", "utf8");`
    );
    expect(dkimNodeSrc).toContain(
      `const ENVELOPE_VERSION = "${RUNTIME_DKIM_ENVELOPE_VERSION}";`
    );
    expect(dkimNodeSrc).toContain(`const SALT_BYTES = ${RUNTIME_DKIM_SALT_BYTES};`);
    expect(dkimNodeSrc).toContain(`const IV_BYTES = ${RUNTIME_DKIM_IV_BYTES};`);
    expect(dkimNodeSrc).toContain(
      `const AUTH_TAG_BYTES = ${RUNTIME_DKIM_AUTH_TAG_BYTES};`
    );
    expect(dkimNodeSrc).toContain(
      `const DERIVED_KEY_BYTES = ${RUNTIME_DKIM_DERIVED_KEY_BYTES};`
    );

    expect(dkimActionsSrc).toContain(
      `const MAX_SELECTOR_COLLISION_TRIES = ${RUNTIME_MAX_SELECTOR_COLLISION_TRIES};`
    );
    expect(dkimActionsSrc).toContain(
      `const KEYGEN_RETRY_BASE_MS = ${RUNTIME_KEYGEN_RETRY_BASE_MS};`
    );

    expect(proGateSrc).toContain(
      `export const PRO_GATE_VERSION = "${RUNTIME_PRO_GATE_VERSION}";`
    );
    expect(proGateSrc).toContain(
      `const PRO_GATE_DOMAIN_LABEL = "${RUNTIME_PRO_GATE_DOMAIN_LABEL}";`
    );
    expect(SEC_PRO_GATE_TOKEN_TTL_MS).toBe(5 * 60 * 1000);
    expect(RUNTIME_PRO_GATE_CLOCK_SKEW_MS).toBe(60 * 1000);
    expect(SEC_PRO_GATE_ACTIONS).toHaveLength(9);

    expect(domainsSrc).toContain(
      `export const MAX_DOMAIN_NAME_LEN = ${RUNTIME_MAX_DOMAIN_NAME_LEN};`
    );
    expect(limitsSrc).toContain(`export const MAX_DOMAINS = ${RUNTIME_MAX_DOMAINS};`);
    expect(limitsSrc).toContain(
      `export const MAX_MAILBOXES_PER_DOMAIN = ${RUNTIME_MAX_MAILBOXES_PER_DOMAIN};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_MEMBERS_PER_MAILBOX = ${RUNTIME_MAX_MEMBERS_PER_MAILBOX};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_INVITATIONS_PER_DOMAIN = ${RUNTIME_MAX_INVITATIONS_PER_DOMAIN};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_ACCESS_RECORDS = ${RUNTIME_MAX_ACCESS_RECORDS};`
    );
    expect(limitsSrc).toContain("export const MAX_AUTH_HEADERS_BYTES = 4 * 1024;");
    expect(RUNTIME_MAX_AUTH_HEADERS_BYTES).toBe(4 * 1024);

    expect(attachmentsSrc).toContain(
      `export const MAX_OUTBOUND_ATTACHMENTS = ${SEC_MAX_OUTBOUND_ATTACHMENTS};`
    );
    expect(attachmentsSrc).toContain(
      `export const MAX_INBOUND_STORED_ATTACHMENTS = ${SEC_MAX_INBOUND_STORED_ATTACHMENTS};`
    );
    expect(attachmentsSrc).toContain(
      `export const MAX_ATTACHMENT_FILENAME_CHARS = ${RUNTIME_MAX_ATTACHMENT_FILENAME_CHARS};`
    );
    expect(attachmentsSrc).toContain(
      `export const MAX_PENDING_ATTACHMENTS_PER_MAILBOX = ${SEC_MAX_PENDING_ATTACHMENTS_PER_MAILBOX};`
    );
    expect(RUNTIME_MAX_SINGLE_ATTACHMENT_BYTES).toBe(5 * 1024 * 1024);
    expect(RUNTIME_MAX_TOTAL_ATTACHMENT_BYTES).toBe(10 * 1024 * 1024);
    expect(RUNTIME_PENDING_ATTACHMENT_TTL_MS).toBe(2 * 60 * 60 * 1000);
    expect(RUNTIME_UPLOAD_REGISTRATION_WINDOW_MS).toBe(60 * 60 * 1000);
    expect(RUNTIME_CLAIM_PENDING_EXTEND_MS).toBe(30 * 60 * 1000);
    expect(RUNTIME_MAX_DKIM_LABEL_LEN).toBe(63);
    expect(RUNTIME_BLOCKED_ATTACHMENT_EXTENSION_COUNT).toBe(58);
    expect(RUNTIME_ALLOWED_ATTACHMENT_MIME_COUNT).toBe(33);
    expect(RUNTIME_EXTENSION_TO_SAFE_MIME_COUNT).toBe(32);

    // security-engine.ts must have ZERO import / export-from / dynamic import / require / Date / Math.random / crypto.*
    const engineRaw = readFileSync(
      join(WEB_ROOT, "lib/security-engine.ts"),
      "utf8"
    );
    const engineTranspiler = new Bun.Transpiler({ loader: "ts" });
    expect(engineTranspiler.scanImports(engineRaw)).toEqual([]);
    const engineCode = engineRaw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(engineCode).not.toMatch(/^\s*import\b/m);
    expect(engineCode).not.toMatch(/^\s*export\s+[\s\S]*?\bfrom\s*["']/m);
    expect(engineCode).not.toMatch(/\bimport\s*\(/);
    expect(engineCode).not.toMatch(/\brequire\s*\(/);
    expect(engineCode).not.toMatch(/\bDate\.now\b/);
    expect(engineCode).not.toMatch(/\bnew\s+Date\b/);
    expect(engineCode).not.toMatch(/\bMath\.random\b/);
    expect(engineCode).not.toMatch(/\bcrypto\./);
  });

  test("enforces RFC-2606 allowlist, prototype-safe normalization, closed-allowlist zero-PII telemetry, and exhaustively validates all 90 inspector states", () => {
    expect(SECURITY_PRIMARY_DOMAIN).toBe("example.com");
    expect(SECURITY_SUBDOMAIN).toBe("ops.example.com");
    expect(SECURITY_INSPECTOR_ANCHOR_ID).toBe("security-architecture-inspector");
    expect(Object.isFrozen(SECURITY_SCENARIOS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_SECURITY_SELECTION)).toBe(true);
    expect(SECURITY_SCENARIOS).toHaveLength(5);

    const untrusted = [
      "__proto__",
      "constructor",
      "toString",
      "hasOwnProperty",
      "evil.com",
      "",
      null,
      undefined,
      42,
    ];
    for (const bad of untrusted) {
      expect(getSecurityScenario(bad)).toBeUndefined();
      expect(getSecurityDomainOption(bad)).toBeUndefined();
      expect(normalizeSecurityScenarioId(bad)).toBe("clean-verified");
      expect(normalizeSecurityDomainId(bad)).toBe("example.com");
      expect(normalizeSecurityRoleId(bad)).toBe("owner");
      expect(normalizeSecurityPostureId(bad)).toBe("primary-active");

      // Telemetry allowlist rejects untrusted & prototype inputs cleanly
      expect(isAllowedSecuritySurfaceEvent(bad, "security_cta_clicked")).toBe(false);
      expect(isAllowedSecuritySurfaceEvent("docs_security_inspector", bad)).toBe(false);
      expect(
        buildSecurityTelemetryAttributes({ event: bad, surface: "docs_security_inspector" })
      ).toEqual({});
      expect(
        emitSecurityTelemetryEvent({ event: bad, surface: "docs_security_inspector" })
      ).toBe(false);
    }

    // Closed (surface, event) pair allowlist parity
    expect(SECURITY_ANALYTICS_CUSTOM_EVENT).toBe("hustlemail:analytics");
    expect(ALLOWED_SECURITY_TELEMETRY_SURFACES.size).toBe(2);
    expect(ALLOWED_SECURITY_TELEMETRY_EVENTS.size).toBe(9);
    expect(ALLOWED_SECURITY_SURFACE_EVENTS.docs_security_page).toEqual([
      "security_cta_clicked",
    ]);
    expect(
      isAllowedSecuritySurfaceEvent(
        "docs_security_inspector",
        "security_link_copied"
      )
    ).toBe(true);
    expect(
      isAllowedSecuritySurfaceEvent(
        "docs_security_page",
        "security_link_copied"
      )
    ).toBe(false);
    expect(
      isAllowedSecuritySurfaceEvent(
        "docs_security_inspector",
        "security_markdown_copied"
      )
    ).toBe(true);
    expect(
      isAllowedSecuritySurfaceEvent(
        "docs_security_page",
        "security_markdown_copied"
      )
    ).toBe(false);
    expect(
      buildSecurityTelemetryAttributes({
        event: "security_markdown_copied",
        surface: "docs_security_inspector",
      })
    ).toEqual({
      "data-analytics-event": "security_markdown_copied",
      "data-analytics-surface": "docs_security_inspector",
    });
    expect(
      buildSecurityTelemetryAttributes({
        event: "security_markdown_copied",
        surface: "docs_security_page",
      })
    ).toEqual({});
    expect(
      isAllowedSecuritySurfaceEvent(
        "docs_security_page",
        "security_inspector_reset"
      )
    ).toBe(false);
    expect(
      buildSecurityTelemetryAttributes({
        event: "security_inspector_reset",
        surface: "docs_security_page",
      })
    ).toEqual({});
    expect(
      buildSecurityTelemetryAttributes({
        event: "security_cta_clicked",
        surface: "docs_security_page",
      })
    ).toEqual({
      "data-analytics-event": "security_cta_clicked",
      "data-analytics-surface": "docs_security_page",
    });

    // Exhaustive 90-state CLS, badge/summary/token length, and security invariant check
    const traceLineCounts = new Set();
    let totalStates = 0;

    for (const scenarioId of SECURITY_SCENARIO_IDS) {
      for (const domainId of SECURITY_DOMAIN_IDS) {
        for (const roleId of SECURITY_ROLE_IDS) {
          for (const postureId of SECURITY_POSTURE_IDS) {
            totalStates += 1;
            const sel = { scenarioId, domainId, roleId, postureId };
            const trace = evaluateSecurityInspection(sel);

            expect(trace.steps).toHaveLength(4);
            for (const field of [
              trace.summary.tenantLabel,
              trace.summary.webhookLabel,
              trace.summary.cryptoAuthLabel,
              trace.summary.verdictLabel,
            ]) {
              expect(field.trim().length).toBeGreaterThan(4);
              expect(field.length).toBeLessThanOrEqual(28);
              expect(field).not.toContain("\n");
            }

            for (const step of trace.steps) {
              expect(step.badge.length).toBeGreaterThan(2);
              expect(step.badge.length).toBeLessThanOrEqual(24);
              expect(step.summary.length).toBeGreaterThan(20);
              expect(step.summary.length).toBeLessThanOrEqual(110);
              // No unbroken >22-char tokens inside card summaries (prevents md-width CLS wrap)
              for (const tok of step.summary.split(/\s+/)) {
                expect(tok.length).toBeLessThanOrEqual(22);
              }
            }

            const rendered = formatSecurityTraceOutput(sel);
            traceLineCounts.add(rendered.split("\n").length);
            expect(rendered).not.toMatch(SECURITY_SECRET_RE);

            if (postureId === "secret-missing") {
              expect(trace.webhookStatus).toBe(503);
              expect(trace.dkimSendReady).toBe(false);
            } else if (scenarioId === "svix-replay") {
              expect(
                postureId === "rollover-recheck" ? 413 : 401
              ).toBe(trace.webhookStatus);
            } else {
              expect(trace.webhookStatus).toBe(200);
            }

            if (scenarioId === "dkim-fault") {
              expect(trace.dkimSendReady).toBe(false);
            } else if (postureId !== "secret-missing") {
              expect(trace.dkimSendReady).toBe(true);
            }

            if (scenarioId === "attachment-ssrf") {
              expect(trace.attachmentAllowed).toBe(false);
              expect(trace.ssrfSafe).toBe(false);
            } else {
              expect(trace.attachmentAllowed).toBe(true);
              expect(trace.ssrfSafe).toBe(true);
            }
          }
        }
      }
    }

    expect(totalStates).toBe(90);
    expect(Array.from(traceLineCounts)).toEqual([SECURITY_TRACE_LINE_COUNT]);
  });

  test("pure-client /docs/security scenario deep-link helpers round-trip all 90 states, reject HPP/prototype/PEM/secret payloads, and stay disjoint across all 10 prefixes", () => {
    expect(SECURITY_SHARE_ORIGIN).toBe(SITE_URL);
    expect(SECURITY_CANONICAL_PATH).toBe("/docs/security");
    expect(MAX_SECURITY_SEARCH_LENGTH).toBe(512);
    expect(MAX_SECURITY_TOKEN_LENGTH).toBe(48);

    const defaultUrl = buildSecurityInspectorShareUrl(
      DEFAULT_SECURITY_SELECTION
    );
    expect(defaultUrl).toBe(
      `${SITE_URL}/docs/security#${SECURITY_INSPECTOR_ANCHOR_ID}`
    );
    expect(buildSecurityInspectorShareUrl()).toBe(defaultUrl);
    expect(buildSecurityInspectorShareUrl(null)).toBe(defaultUrl);

    // Exhaustive 90-state round-trip (5 scenarios × 2 domains × 3 roles × 3 postures)
    let roundTripStates = 0;
    for (const scenarioId of SECURITY_SCENARIO_IDS) {
      for (const domainId of SECURITY_DOMAIN_IDS) {
        for (const roleId of SECURITY_ROLE_IDS) {
          for (const postureId of SECURITY_POSTURE_IDS) {
            roundTripStates += 1;
            const expected = { scenarioId, domainId, roleId, postureId };
            const built = buildSecurityInspectorShareUrl(expected);
            expect(built).toMatch(/^[A-Za-z0-9:/?&=._#-]+$/);
            const u = new URL(built);
            expect(u.origin).toBe(SITE_URL);
            expect(u.pathname).toBe("/docs/security");
            expect(u.hash).toBe(`#${SECURITY_INSPECTOR_ANCHOR_ID}`);

            const parsed = parseSecurityInspectorSearchParams(u.search);
            expect(Object.isFrozen(parsed)).toBe(true);
            expect({
              scenarioId: parsed.scenarioId,
              domainId: parsed.domainId,
              roleId: parsed.roleId,
              postureId: parsed.postureId,
            }).toEqual(expected);

            const isDefaultState =
              scenarioId === DEFAULT_SECURITY_SELECTION.scenarioId &&
              domainId === DEFAULT_SECURITY_SELECTION.domainId &&
              roleId === DEFAULT_SECURITY_SELECTION.roleId &&
              postureId === DEFAULT_SECURITY_SELECTION.postureId;
            expect(parsed.hasExplicitParams).toBe(!isDefaultState);
          }
        }
      }
    }
    expect(roundTripStates).toBe(90);

    // Adversarial, HPP duplicate (percent-encoded & identical), domain-spoof, prototype & PEM/secret rejection
    const hostileQueries = [
      "",
      "?",
      "??sec_scenario=dkim-fault",
      "?sec_scenario=dkim-fault#injected",
      `?sec_scenario=${"a".repeat(MAX_SECURITY_SEARCH_LENGTH + 1)}`,
      "?sec_scenario=dkim-fault\n&sec_role=readonly",
      "?sec_scenario=dkim-fault%00&sec_role=readonly",
      "?sec_scenario=svix-replay&sec_scenario=dkim-fault",
      "?sec_role=owner&sec_role=owner",
      "?sec%5Fdomain=example.com&sec_domain=ops.example.com",
      "?sec_posture=primary-active&sec_posture=secret-missing",
      "?sec_domain=EXAMPLE.COM",
      "?sec_domain=example.com.",
      "?sec_domain=evil.com",
      "?sec_domain=..example.com",
      "?sec_scenario=__proto__&sec_domain=constructor&sec_role=toString&sec_posture=valueOf",
      "?sec_posture=-----BEGIN%20PRIVATE%20KEY-----&sec_domain=whsec_fakeSecret123&sec_role=Bearer%20eyJabc.def.ghi&sec_scenario=svix-signature",
      "?sec_scenario=<script>alert(1)</script>&sec_domain=javascript:alert(1)",
    ];
    for (const bad of hostileQueries) {
      const parsed = parseSecurityInspectorSearchParams(bad);
      expect(parsed).toEqual({
        ...DEFAULT_SECURITY_SELECTION,
        hasExplicitParams: false,
      });
      const built = buildSecurityInspectorShareUrl(parsed);
      expect(built).toBe(defaultUrl);
      expect(built).not.toMatch(/BEGIN|whsec_|Bearer|evil\.com|script|__proto__|constructor/i);
    }

    // Cross-prefix non-collision across all 10 interactive tool parsers
    const foreignOnlyQuery =
      "?preset=agency-multi-domain&domains=4&mailboxes=30&mode=managed&rate=6&sh_preset=solo&cli_cmd=deploy&dlv_scenario=hard-bounce-suppressed&api_ep=post-api-send&api_tab=markdown&dns_provider=route53&sr_spam=strict&pg_catchall=1&chk_mode=byo";
    expect(parseSecurityInspectorSearchParams(foreignOnlyQuery)).toEqual({
      ...DEFAULT_SECURITY_SELECTION,
      hasExplicitParams: false,
    });
    // Mixed native sec_* + duplicate foreign keys parses sec_* cleanly
    expect(
      parseSecurityInspectorSearchParams(
        "?preset=solo-founder&preset=growing-team&sh_domains=1&sh_domains=2&cli_tab=command&cli_tab=config&dlv_mode=queued&dlv_mode=direct&api_ep=post-api-send&api_ep=get-api-dns-domain&dns_provider=cloudflare&dns_provider=route53&sr_spam=strict&sr_spam=off&pg_preset=solo&pg_preset=saas&chk_mode=pro&chk_mode=byo&sec_scenario=dkim-fault&sec_domain=ops.example.com&sec_role=readonly&sec_posture=rollover-recheck"
      )
    ).toEqual({
      scenarioId: "dkim-fault",
      domainId: "ops.example.com",
      roleId: "readonly",
      postureId: "rollover-recheck",
      hasExplicitParams: true,
    });
    // Foreign sec_* query (and duplicate sec_* HPP) must not perturb any of the other 9 parsers
    const secOnlyQuery =
      "?sec_scenario=attachment-ssrf&sec_domain=ops.example.com&sec_role=readonly&sec_posture=secret-missing";
    expect(parseMailboxEstimatorSearchParams(secOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseSelfHostingPlannerSearchParams(secOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseCliBuilderSearchParams(secOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseDeliverabilitySearchParams(secOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseApiBuilderSearchParams(secOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseDnsFormatterSearchParams(secOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseSpamRoutingSearchParams(secOnlyQuery).hasExplicitParams).toBe(false);
    expect(parsePlaygroundSearchParams(secOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseDomainReadinessSearchParams(secOnlyQuery).hasExplicitParams).toBe(false);

    const dupSecPrefix =
      "sec_scenario=dkim-fault&sec_scenario=svix-replay&sec_role=owner&sec_role=readonly";
    expect(
      parseMailboxEstimatorSearchParams(`?${dupSecPrefix}&domains=3`).domains
    ).toBe(3);
    expect(
      parseSelfHostingPlannerSearchParams(`?${dupSecPrefix}&sh_domains=4`)
        .domains
    ).toBe(4);
    expect(
      parseCliBuilderSearchParams(`?${dupSecPrefix}&cli_cmd=dns`).commandId
    ).toBe("dns");
    expect(
      parseDeliverabilitySearchParams(`?${dupSecPrefix}&dlv_mode=direct`)
        .deliveryMode
    ).toBe("direct");
    expect(
      parseApiBuilderSearchParams(`?${dupSecPrefix}&api_tab=markdown`).activeTab
    ).toBe("markdown");
    expect(
      parseDnsFormatterSearchParams(`?${dupSecPrefix}&dns_provider=route53`)
        .provider
    ).toBe("route53");
    expect(
      parseSpamRoutingSearchParams(`?${dupSecPrefix}&sr_spam=strict`).spamMode
    ).toBe("strict");
    expect(
      parsePlaygroundSearchParams(`?${dupSecPrefix}&pg_catchall=1`)
        .catchAllEnabled
    ).toBe(true);
    expect(
      parseDomainReadinessSearchParams(`?${dupSecPrefix}&chk_mode=byo`).mode
    ).toBe("byo");
  });

  test("formatSecurityInspectionMarkdown outputs deterministic zero-PII Markdown briefs across all 90 states with 1:1 pricing parity and neutralizes poisoned inputs & shareUrl injection", () => {
    const SECRET_OR_PII_RE =
      /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|-----BEGIN|\beyJ[A-Za-z0-9_-]{8,}\.|\bBearer\s+|\bapiKey\b|(?:RESEND_API_KEY|SENT_RECEIPT_SECRET|RESEND_WEBHOOK_SECRET|DKIM_ENCRYPTION_KEY|DKIM_ENCRYPTION_KEY_PREVIOUS)\s*=/;
    const CONTROL_OR_HTML_RE =
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|<(?:script|img|iframe|svg|a\b|div\b|span\b)/i;

    // 1:1 mirrored pricing constant parity against canonical lib/pricing-tiers.ts
    const freeTier = getPricingTier("free");
    const proTier = getPricingTier("pro");
    const managedTier = getPricingTier("managed");
    const selfHostedTier = getPricingTier("self-hosted");
    expect(SECURITY_FREE_MONTHLY_USD).toBe(freeTier.monthlyPriceUsd);
    expect(SECURITY_PRO_MONTHLY_USD).toBe(proTier.monthlyPriceUsd);
    expect(SECURITY_PRO_INCLUDED_DOMAINS).toBe(proTier.includedManagedDomains);
    expect(SECURITY_MANAGED_PER_DOMAIN_MONTHLY_USD).toBe(
      managedTier.monthlyPriceUsd
    );
    expect(SECURITY_OUTBOUND_DELIVERY_NOTE_SHORT).toBe(
      OUTBOUND_DELIVERY_NOTE_SHORT
    );

    let count = 0;
    for (const scenarioId of SECURITY_SCENARIO_IDS) {
      for (const domainId of SECURITY_DOMAIN_IDS) {
        for (const roleId of SECURITY_ROLE_IDS) {
          for (const postureId of SECURITY_POSTURE_IDS) {
            count += 1;
            const sel = { scenarioId, domainId, roleId, postureId };
            const md = formatSecurityInspectionMarkdown(sel);
            expect(formatSecurityInspectionMarkdown(sel)).toBe(md);

            // Exact 1 fenced text block (2 triple-backtick delimiters — zero fence breakout)
            expect((md.match(/```/g) ?? []).length).toBe(2);
            expect(CONTROL_OR_HTML_RE.test(md)).toBe(false);
            expect(SECRET_OR_PII_RE.test(md)).toBe(false);
            expect(FORBIDDEN_SECURITY_CLAIMS_RE.test(md)).toBe(false);

            // Bare canonical reopen URL matches buildSecurityInspectorShareUrl verbatim (no <...>)
            const expectedUrl = buildSecurityInspectorShareUrl(sel);
            expect(md).toContain(
              `- **Reopen in Security Inspector:** ${expectedUrl}`
            );
            expect(md).not.toContain(`<${expectedUrl}>`);

            // Exact 4-gate summary parity with evaluateSecurityInspection (strictly 3 columns, zero unescaped pipes)
            const trace = evaluateSecurityInspection(sel);
            expect(Object.isFrozen(trace.selection)).toBe(true);
            for (const step of trace.steps) {
              const row = `| ${step.stepTitle} | \`${step.badge}\` | ${step.summary} |`;
              expect(md).toContain(row);
              expect(row.split("|")).toHaveLength(5);
            }

            // Never leaks synthetic envelope or SPKI DER blobs into Markdown brief
            expect(md).not.toContain(trace.domain.envelope);
            expect(md).not.toContain(trace.domain.spkiBase64);

            // Attachment fetchUrl stays backticked in prose so only canonical reopen URL is bare
            expect(md).toContain(`fetch URL \`${trace.scenario.fetchUrl}\``);

            // Exact 16-line security trace embedded verbatim inside single fenced text block
            const renderedTrace = formatSecurityTraceOutput(sel);
            expect(renderedTrace.split("\n")).toHaveLength(
              SECURITY_TRACE_LINE_COUNT
            );
            expect(md).toContain(`\`\`\`text\n${renderedTrace}\n\`\`\``);

            // Published pricing parity strictly matching lib/pricing-tiers.ts (only $0, $8, $80)
            expect(md).toContain(
              `| ${freeTier.name} | ${freeTier.price}${freeTier.period} |`
            );
            expect(md).toContain(
              `| ${proTier.name} | ${proTier.price}${proTier.period} |`
            );
            expect(md).toContain(
              `| ${managedTier.name} | ${managedTier.price}${managedTier.period} |`
            );
            expect(md).toContain(
              `| ${selfHostedTier.name} | ${selfHostedTier.price} (${selfHostedTier.period}) |`
            );
            expect(md).toContain(`> ${OUTBOUND_DELIVERY_NOTE_SHORT}`);
            for (const lit of md.match(/(?<!\\)\$\d[\d,.]*/g) ?? []) {
              expect(["$0", "$8", "$80"]).toContain(lit);
            }
          }
        }
      }
    }
    expect(count).toBe(90);

    // Untrusted shareUrl injection fails closed cleanly
    const baselineSel = {
      scenarioId: "attachment-ssrf",
      domainId: "ops.example.com",
      roleId: "readonly",
      postureId: "rollover-recheck",
    };
    const baseline = formatSecurityInspectionMarkdown(baselineSel);
    const adversarialUrls = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "https://evil.example/docs/security?token=whsec_fake#security-architecture-inspector",
      "https://mail.hustlelaunch.com/docs/security#security-architecture-inspector\r\n<img src=x onerror=alert(1)>",
      "https://mail.hustlelaunch.com/docs/security#security-architecture-inspector\n```\nEVIL",
    ];
    for (const evilUrl of adversarialUrls) {
      expect(formatSecurityInspectionMarkdown(baselineSel, evilUrl)).toBe(
        baseline
      );
    }

    // Null/undefined/primitive/array, Object.create(null), inherited-prototype poisoning & prototype keys
    const defaultMd = formatSecurityInspectionMarkdown(
      DEFAULT_SECURITY_SELECTION
    );
    expect(formatSecurityInspectionMarkdown()).toBe(defaultMd);
    expect(formatSecurityInspectionMarkdown(null)).toBe(defaultMd);
    expect(formatSecurityInspectionMarkdown("bad-string")).toBe(defaultMd);
    expect(formatSecurityInspectionMarkdown(["clean-verified"])).toBe(defaultMd);
    expect(evaluateSecurityInspection().selection).toEqual(
      DEFAULT_SECURITY_SELECTION
    );
    expect(evaluateSecurityInspection(null).selection).toEqual(
      DEFAULT_SECURITY_SELECTION
    );
    expect(formatSecurityTraceOutput(null)).toBe(
      formatSecurityTraceOutput(DEFAULT_SECURITY_SELECTION)
    );

    const nullProtoValid = Object.assign(Object.create(null), {
      scenarioId: "dkim-fault",
      domainId: "ops.example.com",
      roleId: "member",
      postureId: "secret-missing",
    });
    expect(normalizeSecuritySelection(nullProtoValid)).toEqual({
      scenarioId: "dkim-fault",
      domainId: "ops.example.com",
      roleId: "member",
      postureId: "secret-missing",
    });
    expect(Object.isFrozen(normalizeSecuritySelection(nullProtoValid))).toBe(
      true
    );
    expect(formatSecurityInspectionMarkdown(nullProtoValid)).toContain(
      "sec_scenario=dkim-fault&sec_domain=ops.example.com&sec_role=member&sec_posture=secret-missing#security-architecture-inspector"
    );

    const inheritedPoison = Object.create({
      scenarioId: "svix-replay",
      domainId: "ops.example.com",
      roleId: "readonly",
      postureId: "secret-missing",
    });
    expect(normalizeSecuritySelection(inheritedPoison)).toEqual(
      DEFAULT_SECURITY_SELECTION
    );
    expect(formatSecurityInspectionMarkdown(inheritedPoison)).toBe(defaultMd);
    expect(evaluateSecurityInspection(inheritedPoison).selection).toEqual(
      DEFAULT_SECURITY_SELECTION
    );
    expect(formatSecurityTraceOutput(inheritedPoison)).toBe(
      formatSecurityTraceOutput(DEFAULT_SECURITY_SELECTION)
    );
    expect(buildSecurityInspectorShareUrl(inheritedPoison)).toBe(
      buildSecurityInspectorShareUrl(DEFAULT_SECURITY_SELECTION)
    );
    expect(
      formatSecurityInspectionMarkdown({
        scenarioId: "__proto__",
        domainId: "constructor",
        roleId: "toString",
        postureId: "hasOwnProperty",
      })
    ).toBe(defaultMd);
  });

  test("/docs/security modules enforce zero network, zero storage, zero history mutations, zero free-text PII, zero private imports, zero invented certifications, and clean cross-links", () => {
    const files = [
      "lib/security-engine.ts",
      "lib/security-playbook.ts",
      "components/marketing/security-architecture-inspector.tsx",
      "app/docs/security/page.tsx",
      "app/docs/security/opengraph-image.tsx",
      "app/docs/security/twitter-image.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      expect(FORBIDDEN_SECURITY_CLAIMS_RE.test(src)).toBe(false);
      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/\bfetch\s*\(/);
      expect(codeOnly).not.toMatch(/\bXMLHttpRequest\b/);
      expect(codeOnly).not.toMatch(/\bWebSocket\b/);
      expect(codeOnly).not.toMatch(/\bEventSource\b/);
      expect(codeOnly).not.toMatch(/\bsendBeacon\b/);
      expect(codeOnly).not.toMatch(/\blocalStorage\b/);
      expect(codeOnly).not.toMatch(/\bsessionStorage\b/);
      expect(codeOnly).not.toMatch(/\bindexedDB\b/);
      expect(codeOnly).not.toMatch(/\bcaches\b/);
      expect(codeOnly).not.toMatch(/\bcrypto\.subtle\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.cookie\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.write\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.referrer\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.location\b/);
      expect(codeOnly).not.toMatch(/\binnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bouterHTML\b/);
      expect(codeOnly).not.toMatch(/\binsertAdjacentHTML\b/);
      expect(codeOnly).not.toMatch(/\bdangerouslySetInnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bexecCommand\b/);
      expect(codeOnly).not.toMatch(/\beval\s*\(/);
      expect(codeOnly).not.toMatch(/\bnew\s+Function\b/);
      expect(codeOnly).not.toMatch(/\bnew\s+RegExp\b/);
      expect(codeOnly).not.toMatch(/\blocation\.(?:hash|href)\b/);
      expect(codeOnly).not.toMatch(/\bwindow\.name\b/);
      expect(codeOnly).not.toMatch(/\bwindow\.history\b/);
      expect(codeOnly).not.toMatch(/\buseSearchParams\b/);
      expect(codeOnly).not.toMatch(/\b(?:pushState|replaceState)\b/);
      expect(codeOnly).not.toMatch(/<form\b/i);
      expect(codeOnly).not.toMatch(/<select\b/i);
      expect(codeOnly).not.toMatch(/\bcontentEditable\b/i);
      expect(codeOnly).not.toMatch(
        /type\s*=\s*["'](?:email|url|search|tel|password)["']/
      );
      expect(codeOnly).not.toMatch(/from\s*["']next\/link["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/navigation["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/headers["']/);
      expect(codeOnly).not.toMatch(/from\s*["']node:/);
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']@hustlemail\/config["']/m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']\.\.\/\.\.\/packages\//m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']\.\.\/\.\.\/convex\//m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']@\/lib\/(?:domains|api\/|billing|pro-gate|sent-receipt|resend-transition|analytics|convex-api)/m
      );

      if (rel === "lib/security-engine.ts") {
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
      } else if (
        rel === "components/marketing/security-architecture-inspector.tsx"
      ) {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).toContain("window.location.search");
        expect(codeOnly).not.toMatch(/window\.location\.(?!search\b)/);
        expect(codeOnly).not.toMatch(/window\.location\s*\[/);
        expect(codeOnly).not.toMatch(/window\.location(?:\.search)?\s*=/);
        expect(codeOnly).toContain("onBlur={handleLinkFallbackBlur}");
        expect(codeOnly).toContain("onMouseDown={handleLinkFallbackMouseDown}");
        expect(codeOnly).toContain("onBlur={handleMarkdownFallbackBlur}");
        expect(codeOnly).toContain(
          "onMouseDown={handleMarkdownFallbackMouseDown}"
        );
        expect(codeOnly).toContain("onKeyDown={handleMarkdownFallbackKeyDown}");
        expect(codeOnly).toContain("e.currentTarget.contains(nextFocused)");
        expect(codeOnly).toContain("document.hasFocus()");
        expect(codeOnly).toContain('aria-live="polite"');
        expect(codeOnly).toContain('aria-atomic="true"');
        expect(codeOnly).toContain("sec-copy-link");
        expect(codeOnly).toContain("sec-copy-markdown");
        expect(codeOnly).toContain("sec-link-fallback-input");
        expect(codeOnly).toContain("sec-markdown-fallback-textarea");
        expect(codeOnly).toContain("security_markdown_copied");
        expect(codeOnly).toContain("copyTimerRef");
        expect(codeOnly).toContain("linkCopyTimerRef");
        expect(codeOnly).toContain("markdownCopyTimerRef");

        const inputTags = extractJsxSelfClosingTags(codeOnly, "input");
        expect(inputTags).toHaveLength(1);
        expect(inputTags[0]).toMatch(/\btype\s*=\s*["']text["']/);
        expect(inputTags[0]).toMatch(/\breadOnly\b/);
        expect(inputTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(inputTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );

        const textareaTags = extractJsxSelfClosingTags(codeOnly, "textarea");
        expect(textareaTags).toHaveLength(1);
        expect(codeOnly).not.toMatch(/<\/textarea>/i);
        expect(textareaTags[0]).toMatch(/\bvalue=\{/);
        expect(textareaTags[0]).toMatch(/\breadOnly\b/);
        expect(textareaTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(textareaTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );
      } else {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
      }
    }

    const llmsContent = readFileSync(join(WEB_ROOT, "public/llms.txt"), "utf8");
    expect(FORBIDDEN_SECURITY_CLAIMS_RE.test(llmsContent)).toBe(false);

    const securityPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/security/page.tsx"),
      "utf8"
    );
    expect(securityPageSrc).toContain("PRICING_TIERS.map");

    for (const cta of [
      ...SECURITY_HERO_CTAS,
      ...SECURITY_INSPECTOR_CTAS,
      ...SECURITY_BOTTOM_PRIMARY_CTAS,
      ...SECURITY_BOTTOM_SECONDARY_LINKS,
    ]) {
      expect(isSafeHref(cta.href)).toBe(true);
      expect(cta.external).toBe(cta.href.startsWith("https://"));
    }
    for (const anchor of SECURITY_ANCHOR_LINKS) {
      expect(isSafeHref(anchor.href)).toBe(true);
      expect(anchor.href.startsWith("#")).toBe(true);
    }

    // Cross-links from /docs, /docs/dns, /docs/deliverability, /docs/spam-and-routing, /pricing, /demo & footers
    expect(readFileSync(join(WEB_ROOT, "app/docs/page.tsx"), "utf8")).toContain(
      'href="/docs/security#security-architecture-inspector"'
    );
    expect(
      DOCS_BOTTOM_SECONDARY_LINKS.some((link) => link.href === "/docs/security")
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "app/docs/dns/page.tsx"), "utf8")
    ).toContain('href="/docs/security#security-architecture-inspector"');
    expect(
      DNS_DOCS_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/security"
      )
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "app/docs/deliverability/page.tsx"), "utf8")
    ).toContain('href="/docs/security#security-architecture-inspector"');
    expect(
      DELIVERABILITY_BOTTOM_SECONDARY_LINKS.some(
        (link) =>
          link.href === "/docs/security#security-architecture-inspector"
      )
    ).toBe(true);
    expect(
      readFileSync(
        join(WEB_ROOT, "app/docs/spam-and-routing/page.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/security#attachments-and-routes"');
    expect(
      SPAM_ROUTING_BOTTOM_SECONDARY_LINKS.some(
        (link) =>
          link.href === "/docs/security#security-architecture-inspector"
      )
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "app/pricing/page.tsx"), "utf8")
    ).toContain('href="/docs/security#security-architecture-inspector"');
    expect(readFileSync(join(WEB_ROOT, "app/demo/page.tsx"), "utf8")).toContain(
      'href="/docs/security#security-architecture-inspector"'
    );
    expect(
      readFileSync(
        join(WEB_ROOT, "components/marketing/public-shell.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/security"');
    expect(
      readFileSync(
        join(WEB_ROOT, "components/marketing/landing-page.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/security"');
  });
});

describe("pure-client OutboundDeliverabilitySimulator & /docs/deliverability playbook (runtime parity & zero-PII)", () => {
  const DELIVERABILITY_SECRET_RE =
    /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|Bearer\s+|-----BEGIN/;

  test("mirrors convex/lib & apps/web/lib source constants 1:1 with zero imports in deliverability-engine.ts", () => {
    const readConvex = (rel) =>
      readFileSync(resolve(WEB_ROOT, "../../convex", rel), "utf8");

    const outboundSrc = readConvex("lib/outbound.ts");
    const workerSrc = readConvex("lib/outbound_worker.ts");
    const resendDomSrc = readConvex("lib/resend_domains.ts");
    const dkimSrc = readConvex("lib/dkim_shared.ts");
    const receiptSrc = readConvex("lib/sent_receipt.ts");
    const proGateSrc = readConvex("lib/pro_gate.ts");
    const limitsSrc = readConvex("lib/limits.ts");
    const domainsSrc = readConvex("lib/domains.ts");
    const svixSrc = readConvex("lib/svix.ts");
    const transitionSrc = readFileSync(
      join(WEB_ROOT, "lib/resend-transition.ts"),
      "utf8"
    );

    expect(DELIVERABILITY_FALLBACK_EMAIL).toBe(DEFAULT_FALLBACK_SENDER_EMAIL);
    expect(DELIVERABILITY_FALLBACK_DOMAIN).toBe("mail.hustlelaunch.com");
    expect(DELIVERABILITY_FALLBACK_FROM).toBe(
      `HustleMail <${DEFAULT_FALLBACK_SENDER_EMAIL}>`
    );

    expect(outboundSrc).toContain(
      `export const MAX_OUTBOUND_ATTEMPTS = ${RUNTIME_MAX_OUTBOUND_ATTEMPTS};`
    );
    expect(outboundSrc).toContain(
      `export const MAX_MANUAL_RETRIES = ${RUNTIME_MAX_MANUAL_RETRIES};`
    );
    expect(outboundSrc).toContain("export const OUTBOUND_LOCK_LEASE_MS = 120 * 1000;");
    expect(RUNTIME_OUTBOUND_LOCK_LEASE_MS).toBe(120 * 1000);
    expect(outboundSrc).toContain("export const OUTBOUND_BASE_DELAY_MS = 15 * 1000;");
    expect(RUNTIME_OUTBOUND_BASE_DELAY_MS).toBe(15 * 1000);
    expect(outboundSrc).toContain("export const OUTBOUND_MAX_DELAY_MS = 5 * 60 * 1000;");
    expect(RUNTIME_OUTBOUND_MAX_DELAY_MS).toBe(5 * 60 * 1000);
    expect(outboundSrc).toContain("export const OUTBOUND_MIN_RETRY_AFTER_MS = 5 * 1000;");
    expect(RUNTIME_OUTBOUND_MIN_RETRY_AFTER_MS).toBe(5 * 1000);
    expect(outboundSrc).toContain(
      "export const OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS = 5 * 1000;"
    );
    expect(RUNTIME_OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS).toBe(5 * 1000);
    expect(outboundSrc).toContain(
      "export const OUTBOUND_IDEMPOTENCY_WINDOW_MS = 23 * 60 * 60 * 1000;"
    );
    expect(RUNTIME_OUTBOUND_IDEMPOTENCY_WINDOW_MS).toBe(23 * 60 * 60 * 1000);
    expect(outboundSrc).toContain(
      `const MAX_OUTBOUND_RECIPIENTS = ${RUNTIME_MAX_OUTBOUND_RECIPIENTS};`
    );

    expect(workerSrc).toContain("export const RESEND_REQUEST_TIMEOUT_MS = 15 * 1000;");
    expect(RUNTIME_RESEND_REQUEST_TIMEOUT_MS).toBe(15 * 1000);
    expect(workerSrc).toContain(
      `export const WORKER_ATTACHMENT_CONCURRENCY = ${RUNTIME_WORKER_ATTACHMENT_CONCURRENCY};`
    );

    expect(limitsSrc).toContain(
      `export const MAX_ACTIVE_OUTBOUND_PER_MAILBOX = ${RUNTIME_MAX_ACTIVE_OUTBOUND_PER_MAILBOX};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_OUTBOUND_BATCH_SIZE = ${RUNTIME_MAX_OUTBOUND_BATCH_SIZE};`
    );
    expect(limitsSrc).toContain("export const MAX_MESSAGE_BODY_BYTES = 256 * 1024;");
    expect(RUNTIME_MAX_MESSAGE_BODY_BYTES).toBe(256 * 1024);
    expect(limitsSrc).toContain(
      `export const MAX_BUFFERED_DELIVERY_EVENTS = ${RUNTIME_MAX_BUFFERED_DELIVERY_EVENTS};`
    );

    expect(receiptSrc).toContain("export const SENT_RECEIPT_TTL_MS = 10 * 60 * 1000;");
    expect(RUNTIME_SENT_RECEIPT_TTL_MS).toBe(10 * 60 * 1000);
    expect(receiptSrc).toContain("export const OUTBOUND_TOKEN_TTL_MS = 5 * 60 * 1000;");
    expect(RUNTIME_OUTBOUND_TOKEN_TTL_MS).toBe(5 * 60 * 1000);
    expect(receiptSrc).toContain("export const SENT_RECEIPT_CLOCK_SKEW_MS = 60 * 1000;");
    expect(RUNTIME_HMAC_CLOCK_SKEW_MS).toBe(60 * 1000);
    expect(proGateSrc).toContain("export const PRO_GATE_TOKEN_TTL_MS = 5 * 60 * 1000;");
    expect(RUNTIME_PRO_GATE_TOKEN_TTL_MS).toBe(5 * 60 * 1000);

    for (const label of RUNTIME_HMAC_DOMAIN_LABELS) {
      expect(receiptSrc.includes(label) || proGateSrc.includes(label)).toBe(true);
    }

    expect(resendDomSrc).toContain("export const RESEND_SYNC_DEADLINE_MS = 20_000;");
    expect(RUNTIME_RESEND_SYNC_DEADLINE_MS).toBe(20_000);
    expect(resendDomSrc).toContain("export const RESEND_VERIFY_DEADLINE_MS = 8_000;");
    expect(RUNTIME_RESEND_VERIFY_DEADLINE_MS).toBe(8_000);
    expect(resendDomSrc).toContain("export const RESEND_PER_REQUEST_TIMEOUT_MS = 8_000;");
    expect(RUNTIME_RESEND_PER_REQUEST_TIMEOUT_MS).toBe(8_000);
    expect(resendDomSrc).toContain(
      "export const MAX_RESEND_DOMAIN_RESPONSE_BYTES = 256 * 1024;"
    );
    expect(RUNTIME_MAX_RESEND_DOMAIN_RESPONSE_BYTES).toBe(256 * 1024);
    expect(resendDomSrc).toContain(
      `export const MAX_RESEND_LIST_PAGES = ${RUNTIME_MAX_RESEND_LIST_PAGES};`
    );
    expect(resendDomSrc).toContain(
      `export const RESEND_LIST_PAGE_LIMIT = ${RUNTIME_RESEND_LIST_PAGE_LIMIT};`
    );
    expect(resendDomSrc).toContain("export const RESEND_RETRY_AFTER_MIN_MS = 5_000;");
    expect(RUNTIME_RESEND_RETRY_AFTER_MIN_MS).toBe(5_000);
    expect(resendDomSrc).toContain("export const RESEND_RETRY_AFTER_MAX_MS = 60 * 60_000;");
    expect(RUNTIME_RESEND_RETRY_AFTER_MAX_MS).toBe(60 * 60_000);

    expect(dkimSrc).toContain("export const RESEND_SYNC_COOLDOWN_MS = 10_000;");
    expect(RUNTIME_RESEND_SYNC_COOLDOWN_MS).toBe(10_000);
    expect(dkimSrc).toContain(
      `export const MAX_DAILY_RESEND_SYNCS_PER_OWNER = ${RUNTIME_MAX_DAILY_RESEND_SYNCS_PER_OWNER};`
    );
    expect(dkimSrc).toContain(
      `export const MAX_SCHEDULED_RESEND_RETRIES = ${RUNTIME_MAX_SCHEDULED_RESEND_RETRIES};`
    );
    expect(dkimSrc).toContain(
      `export const MAX_SCHEDULED_DNS_RETRIES = ${RUNTIME_MAX_SCHEDULED_DNS_RETRIES};`
    );
    expect(dkimSrc).toContain("export const DNS_VERIFY_LEASE_MS = 5 * 60_000;");
    expect(RUNTIME_DNS_VERIFY_LEASE_MS).toBe(5 * 60_000);
    expect(dkimSrc).toContain(
      `export const MAX_RESEND_RECORDS_STORED = ${RUNTIME_MAX_RESEND_RECORDS_STORED};`
    );

    expect(domainsSrc).toContain("export const TEST_EMAIL_COOLDOWN_MS = 60_000;");
    expect(RUNTIME_TEST_EMAIL_COOLDOWN_MS).toBe(60_000);
    expect(domainsSrc).toContain(
      `export const MAX_DAILY_TEST_EMAILS_PER_OWNER = ${RUNTIME_MAX_DAILY_TEST_EMAILS_PER_OWNER};`
    );

    expect(transitionSrc).toContain(
      `export const MAX_RESEND_TRANSITION_ENTRIES = ${RUNTIME_MAX_RESEND_TRANSITION_ENTRIES};`
    );
    expect(svixSrc).toContain(String(RUNTIME_SVIX_TOLERANCE_SECONDS));
    expect(svixSrc).toContain("512 * 1024");
    expect(RUNTIME_SVIX_MAX_BODY_BYTES).toBe(512 * 1024);
    expect(Object.keys(RUNTIME_RESEND_DELIVERY_EVENT_MAP)).toEqual([
      "email.sent",
      "email.delivered",
      "email.delivery_delayed",
      "email.bounced",
      "email.complained",
    ]);

    // deliverability-engine.ts must have ZERO import / export-from statements or non-deterministic globals
    const engineRaw = readFileSync(
      join(WEB_ROOT, "lib/deliverability-engine.ts"),
      "utf8"
    );
    const engineTranspiler = new Bun.Transpiler({ loader: "ts" });
    expect(engineTranspiler.scanImports(engineRaw)).toEqual([]);
    const engineCode = engineRaw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(engineCode).not.toMatch(/^\s*import\b/m);
    expect(engineCode).not.toMatch(/^\s*export\s+[\s\S]*?\bfrom\s*["']/m);
    expect(engineCode).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);
    expect(engineCode).not.toMatch(
      /\bDate\.now\s*\(|\bnew\s+Date\s*\(|\bMath\.random\s*\(|\bcrypto\./
    );
  });

  test("enforces closed RFC-2606 allowlist, prototype-safe normalization, and exhaustively validates all 80 simulator states", () => {
    expect(DELIVERABILITY_DOMAIN).toBe("example.com");
    expect(DELIVERABILITY_SIMULATOR_ANCHOR_ID).toBe(
      "outbound-deliverability-simulator"
    );
    expect(Object.isFrozen(DELIVERABILITY_SCENARIOS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_DELIVERABILITY_SELECTION)).toBe(true);
    expect(DELIVERABILITY_SCENARIOS).toHaveLength(5);

    for (const sc of DELIVERABILITY_SCENARIOS) {
      expect(sc.recipientEmail).toMatch(
        /@(?:[a-z0-9-]+\.)*example\.(?:com|org|net)$/
      );
      expect(sc.mailboxId).toMatch(/^mbx-[a-z]+$/);
    }

    const untrusted = [
      "__proto__",
      "constructor",
      "toString",
      "hasOwnProperty",
      "evil@gmail.com",
      "",
      null,
      undefined,
      42,
    ];
    for (const bad of untrusted) {
      expect(getDeliverabilityScenario(bad)).toBeUndefined();
      expect(getDeliverabilityDomainState(bad)).toBeUndefined();
      expect(normalizeDeliverabilityScenarioId(bad)).toBe("clean-delivery");
      expect(normalizeDeliverabilityDomainState(bad)).toBe("resend-verified");
      expect(normalizeDeliverabilityPlanId(bad)).toBe("pro");
      expect(normalizeDeliverabilityModeId(bad)).toBe("queued");
    }

    expect(
      checkDeliverabilityFromAddressAllowed({
        fromAddress: "Founder <founder@example.com>",
        mailboxName: "founder",
        domain: {
          name: "example.com",
          status: "active",
          resendDomainId: "dom_example_01",
          resendStatus: "verified",
        },
      })
    ).toEqual({ ok: false, reason: "invalid_from" });

    const traceLineCounts = new Set();
    let totalStates = 0;

    for (const scenarioId of DELIVERABILITY_SCENARIO_IDS) {
      for (const domainState of DELIVERABILITY_DOMAIN_STATES) {
        for (const planId of DELIVERABILITY_PLAN_IDS) {
          for (const deliveryMode of DELIVERABILITY_MODE_IDS) {
            totalStates += 1;
            const sel = { scenarioId, domainState, planId, deliveryMode };
            const trace = evaluateDeliverabilityTrace(sel);

            expect(trace.steps).toHaveLength(4);
            for (const field of [
              trace.envelope.fromLabel,
              trace.envelope.replyToLabel,
              trace.envelope.tokenOrKeyLabel,
              trace.envelope.verdictLabel,
            ]) {
              expect(field.trim().length).toBeGreaterThan(4);
              expect(field).not.toContain("\n");
            }

            for (const step of trace.steps) {
              expect(step.badge.length).toBeGreaterThan(2);
              expect(step.badge.length).toBeLessThanOrEqual(24);
              expect(step.summary.length).toBeGreaterThan(20);
              expect(step.summary.length).toBeLessThanOrEqual(120);
            }

            const rendered = formatDeliverabilityTraceOutput(sel);
            traceLineCounts.add(rendered.split("\n").length);
            expect(rendered).not.toMatch(DELIVERABILITY_SECRET_RE);

            if (planId === "free") {
              expect(trace.isBlocked).toBe(true);
              expect(trace.httpStatusLabel).toContain("403");
              expect(trace.steps[0].badge).toBe("403 · PRO REQUIRED");
            } else if (domainState === "dns-unverified") {
              expect(trace.isBlocked).toBe(true);
              expect(trace.httpStatusLabel).toContain("403");
              expect(trace.steps[0].badge).toBe("403 · DNS BLOCKED");
            } else {
              expect(trace.lockedReplyTo).toBe(
                `${trace.scenario.mailboxName}@example.com`
              );
              if (domainState === "resend-verified") {
                expect(trace.usingCustomDomain).toBe(true);
                expect(trace.effectiveFrom).toBe(
                  `${trace.scenario.mailboxName}@example.com`
                );
              } else {
                expect(trace.usingFallback).toBe(true);
                expect(trace.effectiveFrom).toBe(DELIVERABILITY_FALLBACK_FROM);
              }

              if (scenarioId === "transient-429") {
                if (deliveryMode === "queued") {
                  expect(trace.canRetry).toBe(true);
                  expect(trace.httpStatusLabel).toContain("202");
                } else {
                  expect(trace.canRetry).toBe(false);
                  expect(trace.httpStatusLabel).toContain("502");
                }
              }

              if (scenarioId === "uncertain-expired") {
                expect(trace.canRetry).toBe(false);
                if (deliveryMode === "queued") {
                  expect(trace.httpStatusLabel).toContain("409");
                } else {
                  expect(trace.httpStatusLabel).toContain("500 / 502");
                }
              }

              if (scenarioId === "soft-bounce") {
                expect(trace.willSuppress).toBe(false);
              }

              if (scenarioId === "hard-bounce-suppressed") {
                expect(trace.willSuppress).toBe(true);
                expect(trace.isBlocked).toBe(true);
                expect(trace.httpStatusLabel).toContain("422");
              }
            }
          }
        }
      }
    }

    expect(totalStates).toBe(80);
    expect(Array.from(traceLineCounts)).toEqual([DELIVERABILITY_TRACE_LINE_COUNT]);

    // Shareable deliverability scenario deep-links: origin parity, default omission, exhaustive 80-state round-trip, HPP & adversarial fail-closed
    expect(DELIVERABILITY_SHARE_ORIGIN).toBe(SITE_URL);
    expect(buildDeliverabilityShareUrl(DEFAULT_DELIVERABILITY_SELECTION)).toBe(
      `${SITE_URL}/docs/deliverability#${DELIVERABILITY_SIMULATOR_ANCHOR_ID}`
    );
    expect(buildDeliverabilityShareUrl(null)).toBe(
      `${SITE_URL}/docs/deliverability#${DELIVERABILITY_SIMULATOR_ANCHOR_ID}`
    );

    const parsedEmptyDlv = parseDeliverabilitySearchParams("");
    expect(Object.isFrozen(parsedEmptyDlv)).toBe(true);
    expect(parsedEmptyDlv).toEqual({
      ...DEFAULT_DELIVERABILITY_SELECTION,
      hasExplicitParams: false,
    });

    // Partial-valid + partial-invalid combination applies valid allowlisted params and ignores invalid ones
    expect(
      parseDeliverabilitySearchParams(
        "?dlv_scenario=transient-429&dlv_domain=__proto__&dlv_mode=direct&utm=a&utm=b"
      )
    ).toEqual({
      scenarioId: "transient-429",
      domainState: DEFAULT_DELIVERABILITY_SELECTION.domainState,
      planId: DEFAULT_DELIVERABILITY_SELECTION.planId,
      deliveryMode: "direct",
      hasExplicitParams: true,
    });

    // Up-front HPP duplicate-key rejection on EVERY allowlisted dlv_* parameter
    const dlvDuplicateQueries = [
      "?dlv_scenario=clean-delivery&dlv_scenario=transient-429",
      "?dlv_domain=resend-verified&dlv_domain=resend-pending",
      "?dlv_plan=pro&dlv_plan=free",
      "?dlv_mode=queued&dlv_mode=direct",
      "?dlv_scenario=transient-429&dlv_mode=queued&dlv_mode=direct",
      "?dlv%5Fplan=free&dlv_plan=pro",
      "?dlv_plan=free%00&dlv_mode=direct",
    ];
    for (const dup of dlvDuplicateQueries) {
      const parsed = parseDeliverabilitySearchParams(dup);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(parsed).toEqual({
        ...DEFAULT_DELIVERABILITY_SELECTION,
        hasExplicitParams: false,
      });
    }

    // Adversarial inputs: double-?? smuggling, prototype keys, control chars, fragments, overlong, XSS
    const dlvAdversarialQueries = [
      "?",
      "??dlv_plan=free",
      "?dlv_scenario=__proto__&dlv_domain=constructor&dlv_plan=toString&dlv_mode=valueOf",
      "?dlv_plan=FREE",
      "?dlv_plan=free%20",
      "?dlv_plan=free%00",
      "?dlv_plan=free%0Aevil",
      "?dlv_plan=free%0Devil",
      "?dlv_plan=free%7F",
      "?dlv_plan=free#outbound-deliverability-simulator",
      "?dlv_plan=free\r\n&dlv_mode=direct",
      `?dlv_scenario=${"a".repeat(MAX_DELIVERABILITY_TOKEN_LENGTH + 5)}`,
      `?dlv_plan=free&pad=${"a".repeat(MAX_DELIVERABILITY_SEARCH_LENGTH)}`,
      "?__proto__=1&xss=<script>alert(1)</script>",
    ];
    for (const bad of dlvAdversarialQueries) {
      const parsed = parseDeliverabilitySearchParams(bad);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(parsed).toEqual({
        ...DEFAULT_DELIVERABILITY_SELECTION,
        hasExplicitParams: false,
      });
      const serialized = JSON.stringify(parsed);
      expect(serialized).not.toContain("<script>");
      expect(serialized).not.toContain("__proto__");
      expect(serialized).not.toContain("evil");
    }

    // Exhaustive round-trip across all 80 states (5 × 4 × 2 × 2)
    const STRICT_DLV_URL_RE = /^[A-Za-z0-9:/?&=._#-]+$/;
    for (const scenarioId of DELIVERABILITY_SCENARIO_IDS) {
      for (const domainState of DELIVERABILITY_DOMAIN_STATES) {
        for (const planId of DELIVERABILITY_PLAN_IDS) {
          for (const deliveryMode of DELIVERABILITY_MODE_IDS) {
            const sel = { scenarioId, domainState, planId, deliveryMode };
            const built = buildDeliverabilityShareUrl(sel);
            expect(STRICT_DLV_URL_RE.test(built)).toBe(true);
            const u = new URL(built);
            expect(u.origin).toBe(SITE_URL);
            expect(u.pathname).toBe("/docs/deliverability");
            expect(u.hash).toBe(`#${DELIVERABILITY_SIMULATOR_ANCHOR_ID}`);
            const decoded = parseDeliverabilitySearchParams(u.search);
            expect({
              scenarioId: decoded.scenarioId,
              domainState: decoded.domainState,
              planId: decoded.planId,
              deliveryMode: decoded.deliveryMode,
            }).toEqual(sel);
          }
        }
      }
    }

    // Bidirectional 10-way cross-prefix non-collision & reverse HPP-DoS guard for dlv_*
    const dlvForeignOnlyQuery =
      "?preset=agency-multi-domain&domains=4&mailboxes=30&mode=managed&rate=6&sh_preset=solo&cli_cmd=deploy&sec_scenario=dkim-fault&api_ep=post-api-send&api_tab=markdown&dns_provider=route53&sr_spam=strict&pg_catchall=1&chk_mode=byo";
    expect(parseDeliverabilitySearchParams(dlvForeignOnlyQuery)).toEqual({
      ...DEFAULT_DELIVERABILITY_SELECTION,
      hasExplicitParams: false,
    });
    expect(
      parseDeliverabilitySearchParams(
        "?preset=solo-founder&preset=growing-team&sh_domains=1&sh_domains=2&cli_tab=command&cli_tab=config&sec_role=owner&sec_role=readonly&api_ep=post-api-send&api_ep=get-api-dns-domain&dns_provider=cloudflare&dns_provider=route53&sr_spam=strict&sr_spam=off&pg_preset=solo&pg_preset=saas&chk_mode=pro&chk_mode=byo&dlv_scenario=transient-429&dlv_domain=resend-pending&dlv_plan=pro&dlv_mode=direct"
      )
    ).toEqual({
      scenarioId: "transient-429",
      domainState: "resend-pending",
      planId: "pro",
      deliveryMode: "direct",
      hasExplicitParams: true,
    });
    const dlvOnlyQuery =
      "?dlv_scenario=hard-bounce-suppressed&dlv_domain=resend-failed&dlv_plan=free&dlv_mode=direct";
    expect(parseMailboxEstimatorSearchParams(dlvOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseSelfHostingPlannerSearchParams(dlvOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseCliBuilderSearchParams(dlvOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseSecurityInspectorSearchParams(dlvOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseApiBuilderSearchParams(dlvOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseDnsFormatterSearchParams(dlvOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseSpamRoutingSearchParams(dlvOnlyQuery).hasExplicitParams).toBe(false);
    expect(parsePlaygroundSearchParams(dlvOnlyQuery).hasExplicitParams).toBe(false);
    expect(parseDomainReadinessSearchParams(dlvOnlyQuery).hasExplicitParams).toBe(false);

    const dupDlvPrefix =
      "dlv_scenario=transient-429&dlv_scenario=soft-bounce&dlv_mode=queued&dlv_mode=direct";
    expect(
      parseMailboxEstimatorSearchParams(`?${dupDlvPrefix}&domains=3`).domains
    ).toBe(3);
    expect(
      parseSelfHostingPlannerSearchParams(`?${dupDlvPrefix}&sh_domains=4`)
        .domains
    ).toBe(4);
    expect(
      parseCliBuilderSearchParams(`?${dupDlvPrefix}&cli_cmd=dns`).commandId
    ).toBe("dns");
    expect(
      parseSecurityInspectorSearchParams(`?${dupDlvPrefix}&sec_role=readonly`)
        .roleId
    ).toBe("readonly");
    expect(
      parseApiBuilderSearchParams(`?${dupDlvPrefix}&api_tab=markdown`).activeTab
    ).toBe("markdown");
    expect(
      parseDnsFormatterSearchParams(`?${dupDlvPrefix}&dns_provider=route53`)
        .provider
    ).toBe("route53");
    expect(
      parseSpamRoutingSearchParams(`?${dupDlvPrefix}&sr_spam=strict`).spamMode
    ).toBe("strict");
    expect(
      parsePlaygroundSearchParams(`?${dupDlvPrefix}&pg_catchall=1`)
        .catchAllEnabled
    ).toBe(true);
    expect(
      parseDomainReadinessSearchParams(`?${dupDlvPrefix}&chk_mode=byo`).mode
    ).toBe("byo");
  });

  test("formatDeliverabilityMarkdown outputs deterministic zero-PII Markdown traces across all 80 states with 1:1 pricing parity and neutralizes poisoned inputs & shareUrl injection", () => {
    const SECRET_OR_PII_RE =
      /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|-----BEGIN|\beyJ[A-Za-z0-9_-]{8,}\.|\bBearer\s+|\bapiKey\b|(?:RESEND_API_KEY|SENT_RECEIPT_SECRET|RESEND_WEBHOOK_SECRET|DKIM_ENCRYPTION_KEY)\s*=/;
    const CONTROL_OR_HTML_RE =
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|<(?:script|img|iframe|svg|a\b|div\b|span\b)/i;
    const FORBIDDEN_COMPLIANCE_RE =
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge)\b/i;

    // 1:1 mirrored pricing constant parity against canonical lib/pricing-tiers.ts
    const freeTier = getPricingTier("free");
    const proTier = getPricingTier("pro");
    const managedTier = getPricingTier("managed");
    const selfHostedTier = getPricingTier("self-hosted");
    expect(DELIVERABILITY_FREE_MONTHLY_USD).toBe(freeTier.monthlyPriceUsd);
    expect(DELIVERABILITY_PRO_MONTHLY_USD).toBe(proTier.monthlyPriceUsd);
    expect(DELIVERABILITY_PRO_INCLUDED_DOMAINS).toBe(
      proTier.includedManagedDomains
    );
    expect(DELIVERABILITY_MANAGED_PER_DOMAIN_MONTHLY_USD).toBe(
      managedTier.monthlyPriceUsd
    );
    expect(DELIVERABILITY_OUTBOUND_DELIVERY_NOTE_SHORT).toBe(
      OUTBOUND_DELIVERY_NOTE_SHORT
    );

    let count = 0;
    for (const scenarioId of DELIVERABILITY_SCENARIO_IDS) {
      for (const domainState of DELIVERABILITY_DOMAIN_STATES) {
        for (const planId of DELIVERABILITY_PLAN_IDS) {
          for (const deliveryMode of DELIVERABILITY_MODE_IDS) {
            count += 1;
            const sel = { scenarioId, domainState, planId, deliveryMode };
            const md = formatDeliverabilityMarkdown(sel);
            expect(formatDeliverabilityMarkdown(sel)).toBe(md);

            // Exact 1 fenced text block (2 triple-backtick delimiters — zero fence breakout)
            expect((md.match(/```/g) ?? []).length).toBe(2);
            expect(CONTROL_OR_HTML_RE.test(md)).toBe(false);
            expect(SECRET_OR_PII_RE.test(md)).toBe(false);
            expect(FORBIDDEN_COMPLIANCE_RE.test(md)).toBe(false);

            // Bare canonical reopen URL matches buildDeliverabilityShareUrl verbatim (no <...>)
            const expectedUrl = buildDeliverabilityShareUrl(sel);
            expect(md).toContain(`- **Reopen in Simulator:** ${expectedUrl}`);
            expect(md).not.toContain(`<${expectedUrl}>`);

            // Exact 4-step trace parity with evaluateDeliverabilityTrace (3 columns, zero unescaped pipes)
            const trace = evaluateDeliverabilityTrace(sel);
            expect(Object.isFrozen(trace.selection)).toBe(true);
            for (const step of trace.steps) {
              const row = `| ${step.stepTitle} | \`${step.badge}\` | ${step.summary} |`;
              expect(md).toContain(row);
              expect(row.split("|")).toHaveLength(5);
            }

            // Effective From (incl. angle-bracket fallback sender) is wrapped in inline backticks
            expect(md).toContain(`- **Effective From:** \`${trace.effectiveFrom}\``);
            expect(md).toContain(
              `- **Server-Locked Reply-To:** \`${trace.lockedReplyTo}\``
            );
            expect(md).toContain(
              `- **Recipient Fixture:** \`${trace.scenario.recipientEmail}\``
            );

            // Exact 16-line trace output embedded verbatim inside single fenced text block
            const renderedTrace = formatDeliverabilityTraceOutput(sel);
            expect(renderedTrace.split("\n")).toHaveLength(
              DELIVERABILITY_TRACE_LINE_COUNT
            );
            expect(md).toContain(`\`\`\`text\n${renderedTrace}\n\`\`\``);

            // Published pricing parity strictly matching lib/pricing-tiers.ts (only $0, $8, $80)
            expect(md).toContain(
              `| ${freeTier.name} | ${freeTier.price}${freeTier.period} |`
            );
            expect(md).toContain(
              `| ${proTier.name} | ${proTier.price}${proTier.period} |`
            );
            expect(md).toContain(
              `| ${managedTier.name} | ${managedTier.price}${managedTier.period} |`
            );
            expect(md).toContain(
              `| ${selfHostedTier.name} | ${selfHostedTier.price} (${selfHostedTier.period}) |`
            );
            expect(md).toContain(`> ${OUTBOUND_DELIVERY_NOTE_SHORT}`);
            for (const lit of md.match(/(?<!\\)\$\d[\d,.]*/g) ?? []) {
              expect(["$0", "$8", "$80"]).toContain(lit);
            }
          }
        }
      }
    }
    expect(count).toBe(80);

    // Untrusted shareUrl injection fails closed cleanly
    const baselineSel = {
      scenarioId: "transient-429",
      domainState: "resend-pending",
      planId: "pro",
      deliveryMode: "queued",
    };
    const baseline = formatDeliverabilityMarkdown(baselineSel);
    const adversarialUrls = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "https://evil.example/docs/deliverability?email=victim@corp.com#outbound-deliverability-simulator",
      "https://mail.hustlelaunch.com/docs/deliverability#outbound-deliverability-simulator\r\n<img src=x onerror=alert(1)>",
      "https://mail.hustlelaunch.com/docs/deliverability#outbound-deliverability-simulator\n```\nEVIL",
    ];
    for (const evilUrl of adversarialUrls) {
      expect(formatDeliverabilityMarkdown(baselineSel, evilUrl)).toBe(baseline);
    }

    // Null/undefined/primitive/array, Object.create(null), inherited-prototype poisoning & prototype keys
    const defaultMd = formatDeliverabilityMarkdown(
      DEFAULT_DELIVERABILITY_SELECTION
    );
    expect(formatDeliverabilityMarkdown()).toBe(defaultMd);
    expect(formatDeliverabilityMarkdown(null)).toBe(defaultMd);
    expect(formatDeliverabilityMarkdown("bad-string")).toBe(defaultMd);
    expect(formatDeliverabilityMarkdown(["clean-delivery"])).toBe(defaultMd);
    expect(evaluateDeliverabilityTrace(null).selection).toEqual(
      DEFAULT_DELIVERABILITY_SELECTION
    );
    expect(formatDeliverabilityTraceOutput(null)).toBe(
      formatDeliverabilityTraceOutput(DEFAULT_DELIVERABILITY_SELECTION)
    );

    const nullProtoValid = Object.assign(Object.create(null), {
      scenarioId: "uncertain-expired",
      domainState: "resend-failed",
      planId: "pro",
      deliveryMode: "direct",
    });
    expect(normalizeDeliverabilitySelection(nullProtoValid)).toEqual({
      scenarioId: "uncertain-expired",
      domainState: "resend-failed",
      planId: "pro",
      deliveryMode: "direct",
    });
    expect(
      Object.isFrozen(normalizeDeliverabilitySelection(nullProtoValid))
    ).toBe(true);
    expect(formatDeliverabilityMarkdown(nullProtoValid)).toContain(
      "dlv_scenario=uncertain-expired&dlv_domain=resend-failed&dlv_mode=direct#outbound-deliverability-simulator"
    );

    const inheritedPoison = Object.create({
      scenarioId: "hard-bounce-suppressed",
      domainState: "dns-unverified",
      planId: "free",
      deliveryMode: "direct",
    });
    expect(normalizeDeliverabilitySelection(inheritedPoison)).toEqual(
      DEFAULT_DELIVERABILITY_SELECTION
    );
    expect(formatDeliverabilityMarkdown(inheritedPoison)).toBe(defaultMd);
    expect(evaluateDeliverabilityTrace(inheritedPoison).selection).toEqual(
      DEFAULT_DELIVERABILITY_SELECTION
    );
    expect(formatDeliverabilityTraceOutput(inheritedPoison)).toBe(
      formatDeliverabilityTraceOutput(DEFAULT_DELIVERABILITY_SELECTION)
    );
    expect(buildDeliverabilityShareUrl(inheritedPoison)).toBe(
      buildDeliverabilityShareUrl(DEFAULT_DELIVERABILITY_SELECTION)
    );
    expect(
      formatDeliverabilityMarkdown({
        scenarioId: "__proto__",
        domainState: "constructor",
        planId: "toString",
        deliveryMode: "hasOwnProperty",
      })
    ).toBe(defaultMd);
  });

  test("/docs/deliverability modules enforce zero network, zero storage, read-only location.search, zero editable PII, zero private imports, and clean cross-links", () => {
    const files = [
      "lib/deliverability-engine.ts",
      "lib/deliverability-playbook.ts",
      "components/marketing/outbound-deliverability-simulator.tsx",
      "app/docs/deliverability/page.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/\bfetch\s*\(/);
      expect(codeOnly).not.toMatch(/\bXMLHttpRequest\b/);
      expect(codeOnly).not.toMatch(/\bWebSocket\b/);
      expect(codeOnly).not.toMatch(/\bEventSource\b/);
      expect(codeOnly).not.toMatch(/\bsendBeacon\b/);
      expect(codeOnly).not.toMatch(/\blocalStorage\b/);
      expect(codeOnly).not.toMatch(/\bsessionStorage\b/);
      expect(codeOnly).not.toMatch(/\bindexedDB\b/);
      expect(codeOnly).not.toMatch(/\bcaches\b/);
      expect(codeOnly).not.toMatch(/\bcrypto\.subtle\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.cookie\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.write\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.location\b/);
      expect(codeOnly).not.toMatch(/\binnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bdangerouslySetInnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bexecCommand\b/);
      expect(codeOnly).not.toMatch(/\beval\s*\(/);
      expect(codeOnly).not.toMatch(/\bnew\s+Function\b/);
      expect(codeOnly).not.toMatch(/\bnew\s+RegExp\b/);
      expect(codeOnly).not.toMatch(/\blocation\.hash\b/);
      expect(codeOnly).not.toMatch(/\buseSearchParams\b/);
      expect(codeOnly).not.toMatch(/\bwindow\.history\b/);
      expect(codeOnly).not.toMatch(/\b(?:pushState|replaceState)\b/);
      expect(codeOnly).not.toMatch(/<form\b/i);
      expect(codeOnly).not.toMatch(/<select\b/i);
      expect(codeOnly).not.toMatch(/\bcontentEditable\b/i);
      expect(codeOnly).not.toMatch(
        /type\s*=\s*["'](?:email|url|search|tel|password)["']/
      );
      expect(codeOnly).not.toMatch(/from\s*["']next\/link["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/navigation["']/);
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']@hustlemail\/config["']/m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']\.\.\/\.\.\/packages\//m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']\.\.\/\.\.\/convex\//m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']@\/lib\/(?:domains|api\/|billing|pro-gate|sent-receipt|resend-transition)/m
      );

      if (rel === "lib/deliverability-engine.ts") {
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
      } else if (
        rel === "components/marketing/outbound-deliverability-simulator.tsx"
      ) {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).toContain("window.location.search");
        expect(codeOnly).not.toMatch(/window\.location\.(?!search\b)/);
        expect(codeOnly).not.toMatch(/window\.location\s*\[/);
        expect(codeOnly).not.toMatch(/window\.location(?:\.search)?\s*=/);
        expect(codeOnly).toContain("onBlur={handleLinkFallbackBlur}");
        expect(codeOnly).toContain("onMouseDown={handleLinkFallbackMouseDown}");
        expect(codeOnly).toContain("onBlur={handleMarkdownFallbackBlur}");
        expect(codeOnly).toContain(
          "onMouseDown={handleMarkdownFallbackMouseDown}"
        );
        expect(codeOnly).toContain("onKeyDown={handleMarkdownFallbackKeyDown}");
        expect(codeOnly).toContain("e.currentTarget.contains(nextFocused)");
        expect(codeOnly).toContain("document.hasFocus()");
        expect(codeOnly).toContain('aria-live="polite"');
        expect(codeOnly).toContain('aria-atomic="true"');
        expect(codeOnly).toContain("deliv-copy-link");
        expect(codeOnly).toContain("deliv-copy-markdown");
        expect(codeOnly).toContain("deliv-link-fallback-input");
        expect(codeOnly).toContain("deliv-markdown-fallback-textarea");
        expect(codeOnly).toContain("copyTimerRef");
        expect(codeOnly).toContain("linkCopyTimerRef");
        expect(codeOnly).toContain("markdownCopyTimerRef");

        const inputTags = extractJsxSelfClosingTags(codeOnly, "input");
        expect(inputTags).toHaveLength(1);
        expect(inputTags[0]).toMatch(/\btype\s*=\s*["']text["']/);
        expect(inputTags[0]).toMatch(/\breadOnly\b/);
        expect(inputTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(inputTags[0]).not.toMatch(/\b(?:onChange|onInput|defaultValue)\s*=/);

        const textareaTags = extractJsxSelfClosingTags(codeOnly, "textarea");
        expect(textareaTags).toHaveLength(1);
        expect(codeOnly).not.toMatch(/<\/textarea>/i);
        expect(textareaTags[0]).toMatch(/\bvalue=\{/);
        expect(textareaTags[0]).toMatch(/\breadOnly\b/);
        expect(textareaTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(textareaTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );
      } else {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
      }
    }

    const deliverabilityPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/deliverability/page.tsx"),
      "utf8"
    );
    expect(deliverabilityPageSrc).toContain("PRICING_TIERS.map");

    for (const cta of [
      ...DELIVERABILITY_HERO_CTAS,
      ...DELIVERABILITY_SIMULATOR_CTAS,
      ...DELIVERABILITY_BOTTOM_PRIMARY_CTAS,
      ...DELIVERABILITY_BOTTOM_SECONDARY_LINKS,
    ]) {
      expect(isSafeHref(cta.href)).toBe(true);
      expect(cta.external).toBe(cta.href.startsWith("https://"));
    }
    for (const anchor of DELIVERABILITY_ANCHOR_LINKS) {
      expect(isSafeHref(anchor.href)).toBe(true);
      expect(anchor.href.startsWith("#")).toBe(true);
    }

    expect(readFileSync(join(WEB_ROOT, "app/docs/page.tsx"), "utf8")).toContain(
      'href="/docs/deliverability#outbound-deliverability-simulator"'
    );
    expect(
      DOCS_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/deliverability"
      )
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "app/docs/dns/page.tsx"), "utf8")
    ).toContain(
      'href="/docs/deliverability#outbound-deliverability-simulator"'
    );
    expect(
      DNS_DOCS_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/deliverability"
      )
    ).toBe(true);
    expect(
      SPAM_ROUTING_BOTTOM_SECONDARY_LINKS.some(
        (link) =>
          link.href === "/docs/deliverability#outbound-deliverability-simulator"
      )
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "app/pricing/page.tsx"), "utf8")
    ).toContain(
      'href="/docs/deliverability#outbound-deliverability-simulator"'
    );
    expect(
      readFileSync(
        join(WEB_ROOT, "components/marketing/public-shell.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/deliverability"');
    expect(
      readFileSync(
        join(WEB_ROOT, "components/marketing/landing-page.tsx"),
        "utf8"
      )
    ).toContain('href="/docs/deliverability"');
  });
});

describe("pure-client RoutingSpamSimulator & /docs/spam-and-routing playbook (@hustlemail/config, runtime parity & zero-PII)", () => {
  const EXPANDED_SECRET_OR_NON_SCHEMA_RE =
    /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|Bearer\s+|-----BEGIN|\bapiKey\b|\bauth\s*:|\brules\s*:/;

  test("mirrors convex/lib source constants and @hustlemail/config parseSize & getRouteRecipients 1:1", () => {
    const readConvex = (rel) =>
      readFileSync(resolve(WEB_ROOT, "../../convex", rel), "utf8");

    const limitsSrc = readConvex("lib/limits.ts");
    const attachmentsSrc = readConvex("lib/attachments.ts");
    const domainsSrc = readConvex("lib/domains.ts");
    const inboundSrc = readConvex("lib/inbound.ts");
    const labelsSrc = readConvex("lib/labels.ts");
    const proGateSrc = readConvex("lib/pro_gate.ts");
    const messagesSrc = readConvex("lib/messages.ts");

    expect(limitsSrc).toContain(
      `export const MAX_RULES_PER_MAILBOX = ${RUNTIME_MAX_RULES_PER_MAILBOX};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_RULES_EVALUATED_PER_MESSAGE = ${RUNTIME_MAX_RULES_EVALUATED_PER_MESSAGE};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_RULE_LABELS_APPLIED_PER_MESSAGE = ${RUNTIME_MAX_RULE_LABELS_APPLIED_PER_MESSAGE};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_RULE_NAME_CHARS = ${RUNTIME_MAX_RULE_NAME_CHARS};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_RULE_CONDITION_CHARS = ${RUNTIME_MAX_RULE_CONDITION_CHARS};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_LABELS_PER_MAILBOX = ${RUNTIME_MAX_LABELS_PER_MAILBOX};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_LABELS_PER_MESSAGE = ${RUNTIME_MAX_LABELS_PER_MESSAGE};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_LABEL_NAME_CHARS = ${RUNTIME_MAX_LABEL_NAME_CHARS};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_INBOUND_ATTACHMENTS = ${RUNTIME_MAX_INBOUND_ATTACHMENTS_SCANNED};`
    );
    expect(limitsSrc).toContain(
      `export const MAX_BULK_MESSAGE_BATCH = ${RUNTIME_MAX_BULK_MESSAGE_BATCH};`
    );

    expect(attachmentsSrc).toContain(
      `export const MAX_OUTBOUND_ATTACHMENTS = ${RUNTIME_MAX_OUTBOUND_ATTACHMENTS};`
    );
    expect(attachmentsSrc).toContain(
      `export const MAX_INBOUND_STORED_ATTACHMENTS = ${RUNTIME_MAX_INBOUND_STORED_ATTACHMENTS};`
    );
    expect(attachmentsSrc).toContain(
      `export const MAX_PENDING_ATTACHMENTS_PER_MAILBOX = ${RUNTIME_MAX_PENDING_ATTACHMENTS_PER_MAILBOX};`
    );
    expect(attachmentsSrc).toContain(
      "export const MAX_SINGLE_ATTACHMENT_BYTES = 5 * 1024 * 1024;"
    );
    expect(attachmentsSrc).toContain(
      "export const MAX_TOTAL_ATTACHMENT_BYTES = 10 * 1024 * 1024;"
    );
    expect(RUNTIME_SINGLE_ATTACHMENT_CAP_BYTES).toBe(5 * 1024 * 1024);
    expect(RUNTIME_TOTAL_ATTACHMENT_CAP_BYTES).toBe(10 * 1024 * 1024);

    expect(domainsSrc).toContain(
      "export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;"
    );
    expect(RUNTIME_MAX_DOMAIN_ATTACHMENT_BYTES).toBe(50 * 1024 * 1024);

    expect(inboundSrc).toContain(
      `export const MAX_INBOUND_WEBHOOK_RECIPIENTS = ${RUNTIME_MAX_WEBHOOK_RECIPIENTS};`
    );
    expect(inboundSrc).toContain(
      `export const MAX_INBOUND_WEBHOOK_DOMAINS = ${RUNTIME_MAX_WEBHOOK_DOMAINS};`
    );

    for (const color of RUNTIME_LABEL_COLORS) {
      expect(labelsSrc).toContain(`"${color}"`);
    }
    expect(RUNTIME_LABEL_COLORS).toHaveLength(8);

    for (const reason of RUNTIME_ALLOWED_SKIPPED_REASONS) {
      expect(messagesSrc).toContain(`"${reason}"`);
    }
    expect(RUNTIME_ALLOWED_SKIPPED_REASONS).toHaveLength(6);

    for (const action of RUNTIME_PRO_GATE_ACTIONS) {
      expect(proGateSrc).toContain(`"${action}"`);
    }
    expect(RUNTIME_PRO_GATE_ACTIONS).toHaveLength(9);
    expect(proGateSrc).toContain(
      `export const PRO_GATE_TOKEN_TTL_MS = ${RUNTIME_PRO_GATE_TTL_MINUTES} * 60 * 1000;`
    );
    expect(RUNTIME_DOWNGRADE_SAFE_CLEANUP_MUTATIONS).toHaveLength(5);

    // parseSize parity
    for (const sample of ["10mb", "5mb", "512kb", "1024", 1048576, 0]) {
      expect(parseConfigSizeBytes(sample)).toBe(parseSize(sample));
    }

    // getRouteRecipients parity including "", [], "*", absent routes, and prototype-key safety
    const sampleCfg = parseMailConfig({
      domain: "example.com",
      boxes: ["founder", "support", "triage"],
      routes: {
        support: ["susan", "sarah", "laura"],
        emptyStr: "",
        emptyArr: [],
        "*": ["triage"],
      },
      catchAll: "founder",
    });
    for (const key of ["support", "emptyStr", "emptyArr", "unknown"]) {
      expect(resolveSimulatorRouteRecipients(sampleCfg.routes, key)).toEqual(
        getRouteRecipients(sampleCfg, key)
      );
    }
    expect(resolveSimulatorRouteRecipients(sampleCfg.routes, "__proto__")).toEqual([
      "triage",
    ]);
    expect(
      resolveSimulatorRouteRecipients(sampleCfg.routes, "constructor")
    ).toEqual(["triage"]);
    expect(resolveSimulatorRouteRecipients(undefined, "ops")).toEqual(["ops"]);
  });

  test("enforces closed RFC-2606 allowlist and prototype-safe normalization across all 5 axes", () => {
    expect(SIMULATOR_DOMAIN).toBe("example.com");
    expect(DEFAULT_SPAM_MODEL).toBe("meta-llama/llama-3.2-3b-instruct:free");
    expect(DEFAULT_SPAM_THRESHOLD).toBe(0.7);
    expect(Object.isFrozen(SIMULATOR_SCENARIOS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_SIMULATOR_SELECTION)).toBe(true);
    expect(SIMULATOR_SCENARIOS).toHaveLength(5);
    expect(SIMULATOR_PRO_RULES).toHaveLength(4);

    for (const sc of SIMULATOR_SCENARIOS) {
      expect(sc.fromAddress).toMatch(/@(?:[a-z0-9-]+\.)*example\.(?:com|org|net)$/);
      expect(sc.toAddress).toMatch(/@example\.com$/);
    }

    const untrusted = [
      "__proto__",
      "constructor",
      "toString",
      "hasOwnProperty",
      "custom@gmail.com",
      "",
      null,
      undefined,
      123,
    ];
    for (const bad of untrusted) {
      expect(getSimulatorScenario(bad)).toBeUndefined();
      expect(getSimulatorSpamMode(bad)).toBeUndefined();
      expect(normalizeSimulatorScenarioId(bad)).toBe("vip-invoice");
      expect(normalizeSimulatorSpamMode(bad)).toBe("default");
      expect(normalizeSimulatorListOverride(bad)).toBe("default");
      expect(normalizeSimulatorLargeFileStrategy(bad)).toBe("bounce");
      expect(normalizeSimulatorStorageProvider(bad)).toBe("convex");
    }

    expect(normalizeUnitInterval(Number.NaN, 0.7)).toBe(0.7);
    expect(normalizeUnitInterval(Number.POSITIVE_INFINITY, 0.7)).toBe(0.7);
    expect(normalizeUnitInterval(-0.5, 0.7)).toBe(0);
    expect(normalizeUnitInterval(1.5, 0.7)).toBe(1);
    expect(Object.is(normalizeUnitInterval(-0, 0.7), -0)).toBe(false);
  });

  test("exhaustively validates all 540 simulator states against MailConfigSchema, defineMailConfig, exact 31-line snippet, <=120-char summaries, and precedence invariants", () => {
    const lineCounts = new Set();
    let totalStates = 0;

    for (const scenarioId of SIMULATOR_SCENARIO_IDS) {
      for (const spamMode of SIMULATOR_SPAM_MODE_IDS) {
        for (const listOverride of SIMULATOR_LIST_OVERRIDES) {
          for (const largeFileStrategy of SIMULATOR_LARGE_FILE_STRATEGIES) {
            for (const storageProvider of SIMULATOR_STORAGE_PROVIDERS) {
              totalStates += 1;
              const sel = {
                scenarioId,
                spamMode,
                listOverride,
                largeFileStrategy,
                storageProvider,
              };

              const cfg = buildSimulatorMailConfigObject(sel);
              const safeRes = MailConfigSchema.safeParse(cfg);
              expect(safeRes.success).toBe(true);
              expect(validateMailConfig(cfg).success).toBe(true);
              const defined = defineMailConfig(cfg);
              expect(defined.domain).toBe("example.com");
              expect(defined.spam?.model).toBe(DEFAULT_SPAM_MODEL);

              const ts = formatSimulatorMailConfigTs(sel);
              lineCounts.add(ts.split("\n").length);
              expect(ts).toContain('domain: "example.com"');
              expect(ts).toContain('outbound: { provider: "resend" }');
              expect(ts).not.toMatch(EXPANDED_SECRET_OR_NON_SCHEMA_RE);

              const trace = evaluateSimulatorTrace(sel);
              expect(trace.steps).toHaveLength(4);
              expect(trace.resolvedRecipients).toEqual(
                getRouteRecipients(defined, trace.scenario.toLocalPart)
              );

              for (const step of trace.steps) {
                expect(step.summary.length).toBeGreaterThan(20);
                expect(step.summary.length).toBeLessThanOrEqual(120);
              }

              // Spam messages and declarative bounce routes MUST skip Pro inbox rules
              if (trace.isSpam || trace.isDeclarativeBounceRoute) {
                expect(trace.ruleEvaluation.matchedRuleIds).toEqual([]);
              }
            }
          }
        }
      }
    }

    expect(totalStates).toBe(540);
    expect(Array.from(lineCounts)).toEqual([SIMULATOR_SNIPPET_LINE_COUNT]);

    // Precedence invariants: allowlist bypasses high AI score, blocklist overrides low AI score & AI Off
    const allowOverride = evaluateSimulatorTrace({
      scenarioId: "partner-false-positive", // score 0.78
      spamMode: "strict", // threshold 0.55
      listOverride: "allowlist",
    });
    expect(allowOverride.isSpam).toBe(false);
    expect(allowOverride.steps[0].badge).toBe("ALLOWED · LIST BYPASS");
    expect(allowOverride.ruleEvaluation.matchedRuleIds).toEqual(["rule_ops_alerts"]);
    expect(allowOverride.steps[2].badge).toBe("CONFIG OK · 5 MB CLAMP");

    const blockOverride = evaluateSimulatorTrace({
      scenarioId: "vip-invoice", // score 0.12
      spamMode: "off", // provider: "none"
      listOverride: "blocklist",
    });
    expect(blockOverride.isSpam).toBe(true);
    expect(blockOverride.steps[0].badge).toBe("SPAM · BLOCKLIST");
    expect(blockOverride.ruleEvaluation.matchedRuleIds).toEqual([]);

    // Threshold sensitivity on cold-outreach (score 0.64)
    expect(
      evaluateSimulatorTrace({ scenarioId: "cold-outreach", spamMode: "strict" })
        .isSpam
    ).toBe(true);
    expect(
      evaluateSimulatorTrace({ scenarioId: "cold-outreach", spamMode: "default" })
        .isSpam
    ).toBe(false);
    expect(
      evaluateSimulatorTrace({ scenarioId: "cold-outreach", spamMode: "default" })
        .ruleEvaluation.appliedLabelIds
    ).toEqual(["Sales"]);

    // VIP Invoice (14 MB > 10 MB) matches hasAttachment: true even though Convex clamps > 5 MB
    const vipDefault = evaluateSimulatorTrace({
      scenarioId: "vip-invoice",
      spamMode: "default",
      largeFileStrategy: "bounce",
    });
    expect(vipDefault.isSpam).toBe(false);
    expect(vipDefault.resolvedRecipients).toEqual(["susan", "sarah", "laura"]);
    expect(vipDefault.steps[2].badge).toBe("CONFIG BOUNCE · CLAMPED");
    expect(vipDefault.ruleEvaluation.matchedRuleIds).toEqual(["rule_vip_billing"]);
    expect(vipDefault.ruleEvaluation.isStarred).toBe(true);

    // Catch-all digest (2 MB <= 5 MB) hits "*" catch-all & Auto-Archive rule
    const digest = evaluateSimulatorTrace({ scenarioId: "catchall-digest" });
    expect(digest.resolvedRecipients).toEqual(["triage"]);
    expect(digest.steps[1].badge).toBe("CATCH-ALL · TRIAGE");
    expect(digest.steps[2].badge).toBe("STORED · <= 5 MB");
    expect(digest.ruleEvaluation.isArchived).toBe(true);
    expect(digest.ruleEvaluation.isRead).toBe(true);

    // No-Reply Reply hits declarative ["bounce"] convention & skips rules
    const noreply = evaluateSimulatorTrace({ scenarioId: "noreply-reply" });
    expect(noreply.isDeclarativeBounceRoute).toBe(true);
    expect(noreply.steps[1].badge).toBe("DECLARATIVE BOUNCE");
    expect(noreply.steps[3].badge).toBe("NO MAILBOX · NO RULES");
  });

  test("pure-client /docs/spam-and-routing scenario deep-link helpers round-trip all 540 states, reject HPP/prototype/control-char/arbitrary payloads, and stay disjoint across all 10 prefixes", () => {
    expect(SPAM_ROUTING_SHARE_ORIGIN).toBe(SITE_URL);
    expect(SPAM_ROUTING_CANONICAL_PATH).toBe("/docs/spam-and-routing");
    expect(SPAM_ROUTING_SIMULATOR_ANCHOR_ID).toBe("simulator");
    expect(MAX_SPAM_ROUTING_SEARCH_LENGTH).toBe(512);
    expect(MAX_SPAM_ROUTING_TOKEN_LENGTH).toBe(48);

    const defaultUrl = buildSpamRoutingShareUrl(DEFAULT_SIMULATOR_SELECTION);
    expect(defaultUrl).toBe(
      `${SITE_URL}/docs/spam-and-routing#${SPAM_ROUTING_SIMULATOR_ANCHOR_ID}`
    );
    expect(buildSpamRoutingShareUrl()).toBe(defaultUrl);
    expect(buildSpamRoutingShareUrl(null)).toBe(defaultUrl);
    expect(buildSpamRoutingShareUrl("not-an-object")).toBe(defaultUrl);
    expect(
      buildSpamRoutingShareUrl({
        scenarioId: "__proto__",
        spamMode: "constructor",
        listOverride: "toString",
        largeFileStrategy: "valueOf",
        storageProvider: "hasOwnProperty",
      })
    ).toBe(defaultUrl);

    // Exhaustive round-trip across all 540 simulator states (5 × 4 × 3 × 3 × 3)
    let count = 0;
    for (const scenarioId of SIMULATOR_SCENARIO_IDS) {
      for (const spamMode of SIMULATOR_SPAM_MODE_IDS) {
        for (const listOverride of SIMULATOR_LIST_OVERRIDES) {
          for (const largeFileStrategy of SIMULATOR_LARGE_FILE_STRATEGIES) {
            for (const storageProvider of SIMULATOR_STORAGE_PROVIDERS) {
              count += 1;
              const expected = {
                scenarioId,
                spamMode,
                listOverride,
                largeFileStrategy,
                storageProvider,
              };
              const built = buildSpamRoutingShareUrl(expected);
              expect(built).toMatch(/^[A-Za-z0-9:/?&=._#-]+$/);
              const u = new URL(built);
              expect(u.origin).toBe(SITE_URL);
              expect(u.pathname).toBe("/docs/spam-and-routing");
              expect(u.hash).toBe(`#${SPAM_ROUTING_SIMULATOR_ANCHOR_ID}`);
              const isDefault =
                scenarioId === DEFAULT_SIMULATOR_SELECTION.scenarioId &&
                spamMode === DEFAULT_SIMULATOR_SELECTION.spamMode &&
                listOverride === DEFAULT_SIMULATOR_SELECTION.listOverride &&
                largeFileStrategy ===
                  DEFAULT_SIMULATOR_SELECTION.largeFileStrategy &&
                storageProvider === DEFAULT_SIMULATOR_SELECTION.storageProvider;
              if (isDefault) {
                expect(u.search).toBe("");
              } else {
                expect(u.search.startsWith("?sr_")).toBe(true);
              }
              const parsed = parseSpamRoutingSearchParams(u.search);
              expect(Object.isFrozen(parsed)).toBe(true);
              expect(parsed).toEqual({
                ...expected,
                hasExplicitParams: !isDefault,
              });
            }
          }
        }
      }
    }
    expect(count).toBe(540);

    // Hostile, HPP (including identical & percent-encoded keys), control-char, prototype & arbitrary-text queries fail closed
    const hostileQueries = [
      "",
      "?",
      "??sr_spam=strict",
      "?sr_spam=strict#injected",
      `?sr_spam=${"a".repeat(MAX_SPAM_ROUTING_SEARCH_LENGTH + 1)}`,
      "?sr_spam=strict\n&sr_list=allowlist",
      "?sr_spam=strict\r&sr_list=allowlist",
      "?sr_spam=strict%00&sr_list=allowlist",
      "?sr_spam=strict%0a&sr_list=allowlist",
      "?sr_spam=strict&sr_spam=strict",
      "?sr_scenario=vip-invoice&sr_scenario=cold-outreach",
      "?sr_spam=strict&sr_spam=relaxed",
      "?sr_list=allowlist&sr_list=blocklist",
      "?sr_strategy=store&sr_strategy=byo",
      "?sr_storage=s3&sr_storage=uploadthing",
      "?sr%5Fscenario=cold-outreach&sr_scenario=noreply-reply",
      "?sr%5Fspam=strict&sr_spam=relaxed",
      "?sr_scenario=__proto__&sr_spam=constructor&sr_list=toString&sr_strategy=valueOf&sr_storage=hasOwnProperty",
      "?sr_scenario=STRICT&sr_spam=STRICT&sr_list=ALLOWLIST",
      "?sr_scenario=from%3Dceo%40evil.test&sr_spam=Subject%3A+Urgent&sr_list=X-Forwarded-For%3A127.0.0.1",
      "?sr_scenario=<script>alert(1)</script>&sr_storage=javascript:alert(1)",
      "?sr_scenario=whsec_fakeSecret123&sr_spam=Bearer%20eyJabc.def.ghi",
    ];
    for (const bad of hostileQueries) {
      const parsed = parseSpamRoutingSearchParams(bad);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(parsed).toEqual({
        ...DEFAULT_SIMULATOR_SELECTION,
        hasExplicitParams: false,
      });
      const built = buildSpamRoutingShareUrl(parsed);
      expect(built).toBe(defaultUrl);
      expect(built).not.toMatch(
        /evil\.test|script|whsec_|Bearer|__proto__|constructor|Subject|X-Forwarded/i
      );
    }

    // Bidirectional 10-way cross-prefix non-collision (estimator, sh_*, cli_*, dlv_*, api_*, sec_*, dns_*, sr_*, pg_*, chk_*)
    const foreignOnlyQuery =
      "?preset=agency-multi-domain&domains=4&mailboxes=30&mode=managed&rate=6&sh_preset=solo&cli_cmd=deploy&dlv_scenario=hard-bounce-suppressed&api_ep=post-api-send&sec_scenario=dkim-fault&dns_domain=example.org&dns_provider=route53&pg_preset=support-ops-team&chk_mode=byo&chk_steps=dns-access";
    expect(parseSpamRoutingSearchParams(foreignOnlyQuery)).toEqual({
      ...DEFAULT_SIMULATOR_SELECTION,
      hasExplicitParams: false,
    });
    // Mixed native sr_* + duplicate foreign keys across all 9 other prefixes parses sr_* cleanly
    expect(
      parseSpamRoutingSearchParams(
        "?preset=solo-founder&preset=growing-team&sh_domains=1&sh_domains=2&cli_tab=command&cli_tab=config&dlv_mode=queued&dlv_mode=direct&api_ep=post-api-send&api_ep=get-api-dns-domain&sec_role=owner&sec_role=readonly&dns_provider=cloudflare&dns_provider=route53&pg_preset=founder-starter&pg_preset=support-ops-team&chk_mode=pro&chk_mode=byo&sr_scenario=partner-false-positive&sr_spam=relaxed&sr_list=allowlist&sr_strategy=store&sr_storage=s3"
      )
    ).toEqual({
      scenarioId: "partner-false-positive",
      spamMode: "relaxed",
      listOverride: "allowlist",
      largeFileStrategy: "store",
      storageProvider: "s3",
      hasExplicitParams: true,
    });
    // Foreign sr_* query must not perturb any of the other 9 parsers
    const srOnlyQuery =
      "?sr_scenario=catchall-digest&sr_spam=strict&sr_list=blocklist&sr_strategy=byo&sr_storage=uploadthing";
    expect(parseMailboxEstimatorSearchParams(srOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseSelfHostingPlannerSearchParams(srOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseCliBuilderSearchParams(srOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(parseDeliverabilitySearchParams(srOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(parseApiBuilderSearchParams(srOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseSecurityInspectorSearchParams(srOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseDnsFormatterSearchParams(srOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(parsePlaygroundSearchParams(srOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseDomainReadinessSearchParams(srOnlyQuery).hasExplicitParams
    ).toBe(false);

    // Reverse 10-way HPP-DoS check: duplicate sr_* keys do not DoS other parsers
    const dupSrPrefix =
      "sr_scenario=vip-invoice&sr_scenario=cold-outreach&sr_spam=strict&sr_spam=relaxed";
    expect(
      parseMailboxEstimatorSearchParams(`?${dupSrPrefix}&preset=growing-team`)
        .hasExplicitParams
    ).toBe(true);
    expect(
      parseDnsFormatterSearchParams(`?${dupSrPrefix}&dns_provider=route53`)
        .provider
    ).toBe("route53");
    expect(
      parsePlaygroundSearchParams(`?${dupSrPrefix}&pg_catchall=1`)
        .catchAllEnabled
    ).toBe(true);
    expect(
      parseDomainReadinessSearchParams(`?${dupSrPrefix}&chk_mode=byo`).mode
    ).toBe("byo");
  });

  test("formatSpamRoutingMarkdown outputs deterministic zero-PII Markdown traces across all 540 states with 1:1 pricing parity and neutralizes poisoned inputs & shareUrl injection", () => {
    const SECRET_OR_PII_RE =
      /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|-----BEGIN|\beyJ[A-Za-z0-9_-]{8,}\.|\bapiKey\b|(?:RESEND|OPENROUTER)_API_KEY\s*=/;
    const CONTROL_OR_HTML_RE =
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|<(?:script|img|iframe|svg|a\b|div\b|span\b)/i;
    const FORBIDDEN_COMPLIANCE_RE =
      /\b(?:SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i;

    // 1:1 mirrored pricing constant parity against canonical lib/pricing-tiers.ts
    const freeTier = getPricingTier("free");
    const proTier = getPricingTier("pro");
    const managedTier = getPricingTier("managed");
    const selfHostedTier = getPricingTier("self-hosted");
    expect(SPAM_ROUTING_FREE_MONTHLY_USD).toBe(freeTier.monthlyPriceUsd);
    expect(SPAM_ROUTING_PRO_MONTHLY_USD).toBe(proTier.monthlyPriceUsd);
    expect(SPAM_ROUTING_PRO_INCLUDED_DOMAINS).toBe(
      proTier.includedManagedDomains
    );
    expect(SPAM_ROUTING_MANAGED_PER_DOMAIN_MONTHLY_USD).toBe(
      managedTier.monthlyPriceUsd
    );
    expect(SPAM_ROUTING_OUTBOUND_DELIVERY_NOTE_SHORT).toBe(
      OUTBOUND_DELIVERY_NOTE_SHORT
    );

    let count = 0;
    for (const scenarioId of SIMULATOR_SCENARIO_IDS) {
      for (const spamMode of SIMULATOR_SPAM_MODE_IDS) {
        for (const listOverride of SIMULATOR_LIST_OVERRIDES) {
          for (const largeFileStrategy of SIMULATOR_LARGE_FILE_STRATEGIES) {
            for (const storageProvider of SIMULATOR_STORAGE_PROVIDERS) {
              count += 1;
              const sel = {
                scenarioId,
                spamMode,
                listOverride,
                largeFileStrategy,
                storageProvider,
              };
              const md = formatSpamRoutingMarkdown(sel);
              expect(formatSpamRoutingMarkdown(sel)).toBe(md);

              // Exact 1 fenced ts block (2 triple-backtick delimiters — zero fence breakout)
              expect((md.match(/```/g) ?? []).length).toBe(2);
              expect(CONTROL_OR_HTML_RE.test(md)).toBe(false);
              expect(SECRET_OR_PII_RE.test(md)).toBe(false);
              expect(FORBIDDEN_COMPLIANCE_RE.test(md)).toBe(false);

              // Bare canonical reopen URL matches buildSpamRoutingShareUrl verbatim (no <...>)
              const expectedUrl = buildSpamRoutingShareUrl(sel);
              expect(md).toContain(`- **Reopen in Simulator:** ${expectedUrl}`);
              expect(md).not.toContain(`<${expectedUrl}>`);

              // Exact 4-step trace & resolved recipients parity with evaluateSimulatorTrace
              const trace = evaluateSimulatorTrace(sel);
              for (const step of trace.steps) {
                const row = `| ${step.stepTitle} | \`${step.badge}\` | ${step.summary} |`;
                expect(md).toContain(row);
                // Strictly 4 pipe delimiters -> 3 table cells, zero unescaped pipes
                expect(row.split("|")).toHaveLength(5);
              }
              for (const recipient of trace.resolvedRecipients) {
                expect(md).toContain(`\`${recipient}\``);
              }

              // Exact 31-line mail.config.ts snippet embedded verbatim
              const snippet = formatSimulatorMailConfigTs(sel);
              expect(snippet.split("\n")).toHaveLength(
                SIMULATOR_SNIPPET_LINE_COUNT
              );
              expect(md).toContain(`\`\`\`ts\n${snippet}\n\`\`\``);
              expect(md).toContain(`domain: "${SIMULATOR_DOMAIN}"`);

              // Published pricing parity strictly matching lib/pricing-tiers.ts (only $0, $8, $80)
              expect(md).toContain(
                `| ${freeTier.name} | ${freeTier.price}${freeTier.period} |`
              );
              expect(md).toContain(
                `| ${proTier.name} | ${proTier.price}${proTier.period} |`
              );
              expect(md).toContain(
                `| ${managedTier.name} | ${managedTier.price}${managedTier.period} |`
              );
              expect(md).toContain(
                `| ${selfHostedTier.name} | ${selfHostedTier.price} (${selfHostedTier.period}) |`
              );
              expect(md).toContain(`> ${OUTBOUND_DELIVERY_NOTE_SHORT}`);
              for (const lit of md.match(/(?<!\\)\$\d[\d,.]*/g) ?? []) {
                expect(["$0", "$8", "$80"]).toContain(lit);
              }
            }
          }
        }
      }
    }
    expect(count).toBe(540);

    // Untrusted shareUrl injection fails closed cleanly
    const baseline = formatSpamRoutingMarkdown({
      scenarioId: "partner-false-positive",
      spamMode: "relaxed",
      listOverride: "allowlist",
      largeFileStrategy: "store",
      storageProvider: "s3",
    });
    const adversarialUrls = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "https://evil.example/docs/spam-and-routing?email=victim@corp.com#simulator",
      "https://mail.hustlelaunch.com/docs/spam-and-routing#simulator\r\n<img src=x onerror=alert(1)>",
      "https://mail.hustlelaunch.com/docs/spam-and-routing#simulator\n```\nEVIL",
    ];
    for (const evilUrl of adversarialUrls) {
      expect(
        formatSpamRoutingMarkdown(
          {
            scenarioId: "partner-false-positive",
            spamMode: "relaxed",
            listOverride: "allowlist",
            largeFileStrategy: "store",
            storageProvider: "s3",
          },
          evilUrl
        )
      ).toBe(baseline);
    }

    // Null/undefined/primitive/array, Object.create(null), inherited-prototype poisoning & prototype keys
    const defaultMd = formatSpamRoutingMarkdown(DEFAULT_SIMULATOR_SELECTION);
    expect(formatSpamRoutingMarkdown()).toBe(defaultMd);
    expect(formatSpamRoutingMarkdown(null)).toBe(defaultMd);
    expect(formatSpamRoutingMarkdown("bad-string")).toBe(defaultMd);
    expect(formatSpamRoutingMarkdown(["vip-invoice"])).toBe(defaultMd);

    const nullProtoValid = Object.assign(Object.create(null), {
      scenarioId: "catchall-digest",
      spamMode: "strict",
      listOverride: "blocklist",
      largeFileStrategy: "byo",
      storageProvider: "uploadthing",
    });
    expect(normalizeSimulatorSelection(nullProtoValid)).toEqual({
      scenarioId: "catchall-digest",
      spamMode: "strict",
      listOverride: "blocklist",
      largeFileStrategy: "byo",
      storageProvider: "uploadthing",
    });
    expect(Object.isFrozen(normalizeSimulatorSelection(nullProtoValid))).toBe(
      true
    );
    expect(formatSpamRoutingMarkdown(nullProtoValid)).toContain(
      "sr_scenario=catchall-digest&sr_spam=strict&sr_list=blocklist&sr_strategy=byo&sr_storage=uploadthing#simulator"
    );

    const inheritedPoison = Object.create({
      scenarioId: "cold-outreach",
      spamMode: "strict",
      listOverride: "blocklist",
      largeFileStrategy: "byo",
      storageProvider: "s3",
    });
    expect(normalizeSimulatorSelection(inheritedPoison)).toEqual(
      DEFAULT_SIMULATOR_SELECTION
    );
    expect(formatSpamRoutingMarkdown(inheritedPoison)).toBe(defaultMd);
    expect(evaluateSimulatorTrace(inheritedPoison).selection).toEqual(
      DEFAULT_SIMULATOR_SELECTION
    );
    expect(formatSimulatorMailConfigTs(inheritedPoison)).toBe(
      formatSimulatorMailConfigTs(DEFAULT_SIMULATOR_SELECTION)
    );
    expect(
      formatSpamRoutingMarkdown({
        scenarioId: "__proto__",
        spamMode: "constructor",
        listOverride: "toString",
        largeFileStrategy: "valueOf",
        storageProvider: "hasOwnProperty",
      })
    ).toBe(defaultMd);
  });

  test("/docs/spam-and-routing modules enforce zero network, zero storage, zero history mutations, zero free-text PII, zero private imports, and clean cross-links", () => {
    const files = [
      "lib/spam-routing-engine.ts",
      "lib/spam-routing-playbook.ts",
      "components/marketing/routing-spam-simulator.tsx",
      "app/docs/spam-and-routing/page.tsx",
      "app/docs/spam-and-routing/opengraph-image.tsx",
      "app/docs/spam-and-routing/twitter-image.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/\bfetch\s*\(/);
      expect(codeOnly).not.toMatch(/\bXMLHttpRequest\b/);
      expect(codeOnly).not.toMatch(/\bWebSocket\b/);
      expect(codeOnly).not.toMatch(/\bEventSource\b/);
      expect(codeOnly).not.toMatch(/\bsendBeacon\b/);
      expect(codeOnly).not.toMatch(/\blocalStorage\b/);
      expect(codeOnly).not.toMatch(/\bsessionStorage\b/);
      expect(codeOnly).not.toMatch(/\bindexedDB\b/);
      expect(codeOnly).not.toMatch(/\bcaches\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.cookie\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.write\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.location\b/);
      expect(codeOnly).not.toMatch(/\binnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bdangerouslySetInnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bexecCommand\b/);
      expect(codeOnly).not.toMatch(/\beval\s*\(/);
      expect(codeOnly).not.toMatch(/\bnew\s+Function\b/);
      expect(codeOnly).not.toMatch(/\bnew\s+RegExp\b/);
      expect(codeOnly).not.toMatch(/\blocation\.(?:hash|href)\b/);
      expect(codeOnly).not.toMatch(/\bwindow\.history\b/);
      expect(codeOnly).not.toMatch(/\buseSearchParams\b/);
      expect(codeOnly).not.toMatch(/\b(?:pushState|replaceState)\b/);
      expect(codeOnly).not.toMatch(/<form\b/i);
      expect(codeOnly).not.toMatch(/<select\b/i);
      expect(codeOnly).not.toMatch(/\bcontentEditable\b/i);
      expect(codeOnly).not.toMatch(
        /type\s*=\s*["'](?:email|url|search|tel|password)["']/
      );
      expect(codeOnly).not.toMatch(/from\s*["']next\/link["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/navigation["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/headers["']/);
      expect(codeOnly).not.toMatch(/from\s*["']node:/);
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']@hustlemail\/config["']/m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']\.\.\/\.\.\/packages\//m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']\.\.\/\.\.\/convex\//m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']@\/lib\/(?:domains|api\/|billing|pro-gate)/m
      );

      if (rel === "lib/spam-routing-engine.ts") {
        expect(codeOnly).not.toMatch(/^\s*import\s+/m);
        expect(codeOnly).not.toMatch(
          /^\s*export\s+(?:\*|\{[^}]*\})\s+from\s+["']/m
        );
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
        expect(codeOnly).not.toMatch(
          /\bDate\.now\b|\bnew\s+Date\b|\bMath\.random\b|\bcrypto\./
        );
      } else if (rel === "components/marketing/routing-spam-simulator.tsx") {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).toContain("window.location.search");
        expect(codeOnly).not.toMatch(/window\.location\.(?!search\b)/);
        expect(codeOnly).not.toMatch(/window\.location\s*\[/);
        expect(codeOnly).not.toMatch(/window\.location(?:\.search)?\s*=/);
        expect(codeOnly).toContain("onBlur={handleLinkFallbackBlur}");
        expect(codeOnly).toContain("onMouseDown={handleLinkFallbackMouseDown}");
        expect(codeOnly).toContain("onBlur={handleMarkdownFallbackBlur}");
        expect(codeOnly).toContain(
          "onMouseDown={handleMarkdownFallbackMouseDown}"
        );
        expect(codeOnly).toContain("onKeyDown={handleMarkdownFallbackKeyDown}");
        expect(codeOnly).toContain("e.currentTarget.contains(nextFocused)");
        expect(codeOnly).toContain("document.hasFocus()");
        expect(codeOnly).toContain('aria-live="polite"');
        expect(codeOnly).toContain('aria-atomic="true"');
        expect(codeOnly).toContain("sr-copy-link");
        expect(codeOnly).toContain("sr-copy-markdown");
        expect(codeOnly).toContain("sr-link-fallback-input");
        expect(codeOnly).toContain("sr-markdown-fallback-textarea");
        expect(codeOnly).toContain("copyTimerRef");
        expect(codeOnly).toContain("linkCopyTimerRef");
        expect(codeOnly).toContain("markdownCopyTimerRef");

        const inputTags = extractJsxSelfClosingTags(codeOnly, "input");
        expect(inputTags).toHaveLength(1);
        expect(inputTags[0]).toMatch(/\btype\s*=\s*["']text["']/);
        expect(inputTags[0]).toMatch(/\breadOnly\b/);
        expect(inputTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(inputTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );

        const textareaTags = extractJsxSelfClosingTags(codeOnly, "textarea");
        expect(textareaTags).toHaveLength(1);
        expect(codeOnly).not.toMatch(/<\/textarea>/i);
        expect(textareaTags[0]).toMatch(/\bvalue=\{/);
        expect(textareaTags[0]).toMatch(/\breadOnly\b/);
        expect(textareaTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(textareaTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );
      } else {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
      }
    }

    for (const cta of [
      ...SPAM_ROUTING_HERO_CTAS,
      ...SPAM_ROUTING_SIMULATOR_CTAS,
      ...SPAM_ROUTING_BOTTOM_PRIMARY_CTAS,
      ...SPAM_ROUTING_BOTTOM_SECONDARY_LINKS,
    ]) {
      expect(isSafeHref(cta.href)).toBe(true);
      expect(cta.external).toBe(cta.href.startsWith("https://"));
    }
    for (const anchor of SPAM_ROUTING_ANCHOR_LINKS) {
      expect(isSafeHref(anchor.href)).toBe(true);
      expect(anchor.href.startsWith("#")).toBe(true);
    }

    // Cross-link presence checks across /docs, /docs/dns, acquisition guides, PublicFooter & LandingPage
    expect(readFileSync(join(WEB_ROOT, "app/docs/page.tsx"), "utf8")).toContain(
      'href="/docs/spam-and-routing#simulator"'
    );
    expect(
      DOCS_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/spam-and-routing"
      )
    ).toBe(true);
    expect(readFileSync(join(WEB_ROOT, "app/docs/dns/page.tsx"), "utf8")).toContain(
      'href="/docs/spam-and-routing#simulator"'
    );
    expect(
      DNS_DOCS_BOTTOM_SECONDARY_LINKS.some(
        (link) => link.href === "/docs/spam-and-routing"
      )
    ).toBe(true);
    expect(
      getUseCasePage("support-and-ops-inbox-routing")?.relatedLinks.some(
        (link) => link.href === "/docs/spam-and-routing#simulator"
      )
    ).toBe(true);
    expect(
      getComparePage("byo-keys-vs-managed-pro")?.relatedLinks.some(
        (link) => link.href === "/docs/spam-and-routing#simulator"
      )
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "components/marketing/public-shell.tsx"), "utf8")
    ).toContain('href="/docs/spam-and-routing"');
    expect(
      readFileSync(join(WEB_ROOT, "components/marketing/landing-page.tsx"), "utf8")
    ).toContain('href="/docs/spam-and-routing"');
  });
});

describe("pure-client DnsRecordFormatter & /docs/dns playbook (RFC 1035, parity & zero-PII)", () => {
  test("mirrors domains.ts and convex/lib/dkim_shared.ts constants with strict 1:1 parity", () => {
    expect(DNS_FALLBACK_SENDER_EMAIL).toBe(DEFAULT_FALLBACK_SENDER_EMAIL);
    expect(DNS_MAX_SCHEDULED_DNS_RETRIES).toBe(MAX_SCHEDULED_DNS_RETRIES);
    expect(DNS_MAX_SCHEDULED_RESEND_RETRIES).toBe(MAX_SCHEDULED_RESEND_RETRIES);
    const convexDkimSrc = readFileSync(
      resolve(WEB_ROOT, "../../convex/lib/dkim_shared.ts"),
      "utf8"
    );
    expect(convexDkimSrc).toContain(
      `export const MAX_SCHEDULED_DNS_RETRIES = ${DNS_MAX_SCHEDULED_DNS_RETRIES};`
    );
    expect(convexDkimSrc).toContain(
      `export const MAX_SCHEDULED_RESEND_RETRIES = ${DNS_MAX_SCHEDULED_RESEND_RETRIES};`
    );
    expect(DNS_PROVIDER_PLAYBOOKS).toHaveLength(4);
    expect(DNS_MIGRATION_STEPS).toHaveLength(6);
    expect(DNS_TROUBLESHOOTING_MATRIX).toHaveLength(6);
    expect(DNS_DOCS_FAQS).toHaveLength(5);
  });

  test("enforces closed 2-label RFC-2606 domain allowlist and prototype-safe normalization across all 4 axes", () => {
    expect(DNS_DOMAIN_PRESETS).toEqual([
      "example.com",
      "acme-studio.example",
      "example.org",
    ]);
    expect(Object.isFrozen(DNS_DOMAIN_PRESETS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_DNS_FORMATTER_SELECTION)).toBe(true);

    const untrusted = [
      "__proto__",
      "constructor",
      "toString",
      "hasOwnProperty",
      "mycompany.com",
      "ops.example.org",
      "evil.example.com",
      "",
      null,
      undefined,
      123,
    ];
    for (const bad of untrusted) {
      expect(normalizeDnsDomainPreset(bad)).toBe("example.com");
      expect(normalizeDnsProvider(bad)).toBe("cloudflare");
      expect(getDnsProviderOption(bad)).toBeUndefined();
      expect(normalizeDnsDkimFormat(bad)).toBe("split-255");
      expect(normalizeDnsDmarcPhase(bad)).toBe("none");
      expect(getProviderAdvisory(bad, bad)).toBeDefined();
    }
  });

  test("RFC 1035 §3.3.14 255-octet DKIM splitter preserves <=255 UTF-8 octets, lossless round-trip, control-char safety, and domains.ts parity", () => {
    // Exact 410-octet synthetic placeholder matching 2048-bit RSA SPKI base64 length (255 + 155)
    expect(DNS_ILLUSTRATIVE_DKIM_VALUE.length).toBe(410);
    expect(getUtf8OctetLength(DNS_ILLUSTRATIVE_DKIM_VALUE)).toBe(410);
    expect(DNS_ILLUSTRATIVE_DKIM_VALUE).not.toMatch(/-----BEGIN/i);
    expect(DNS_ILLUSTRATIVE_DKIM_VALUE).not.toMatch(
      /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*/
    );

    const dkimChunks = splitDnsTxtOctets(DNS_ILLUSTRATIVE_DKIM_VALUE, 255);
    expect(dkimChunks).toHaveLength(2);
    expect(dkimChunks.map((c) => getUtf8OctetLength(c))).toEqual([255, 155]);
    expect(dkimChunks.join("")).toBe(DNS_ILLUSTRATIVE_DKIM_VALUE);

    // 1:1 parity with apps/web/lib/domains.ts on ASCII values
    expect(dkimChunks).toEqual(
      splitDnsTxtChunks(DNS_ILLUSTRATIVE_DKIM_VALUE, 255)
    );
    const quotedDkim = formatQuotedDnsTxtValue(DNS_ILLUSTRATIVE_DKIM_VALUE, 255);
    expect(quotedDkim).toBe(
      formatZoneFileTxtValue(DNS_ILLUSTRATIVE_DKIM_VALUE, 255)
    );
    expect(parseQuotedDnsTxtValue(quotedDkim)).toBe(DNS_ILLUSTRATIVE_DKIM_VALUE);

    // Multi-byte UTF-8 safety: never exceeds 255 octets and never splits surrogate pairs
    const multiByte = `${"é".repeat(120)}${"🚀".repeat(40)}${"漢".repeat(60)}`;
    const mbChunks = splitDnsTxtOctets(multiByte, 255);
    expect(mbChunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of mbChunks) {
      expect(getUtf8OctetLength(chunk)).toBeLessThanOrEqual(255);
      expect(chunk).toBe(chunk.toWellFormed ? chunk.toWellFormed() : chunk);
    }
    expect(mbChunks.join("")).toBe(multiByte);
    expect(parseQuotedDnsTxtValue(formatQuotedDnsTxtValue(multiByte, 255))).toBe(
      multiByte
    );

    // Escaped quotes/backslashes + control-char stripping
    const withEscapesAndCtrl = 'v=TXT1; note="hello\\world"\r\nINJECTED\u0000';
    const quotedEscaped = formatQuotedDnsTxtValue(withEscapesAndCtrl, 255);
    expect(quotedEscaped).not.toMatch(/[\r\n\u0000]/);
    expect(parseQuotedDnsTxtValue(quotedEscaped)).toBe(
      stripDnsControlChars(withEscapesAndCtrl)
    );

    // Guards against infinite loop when single code point exceeds maxOctets
    expect(() => splitDnsTxtOctets("🚀", 3)).toThrow(RangeError);
    expect(splitDnsTxtOctets("", 255)).toEqual([]);

    // formatFullDnsHost parity against apps/web/lib/domains.ts
    for (const [host, dom] of [
      ["@", "example.com"],
      ["", "example.com"],
      ["mail", "example.com"],
      ["hustlemail._domainkey", "acme-studio.example"],
      ["mail.example.org.", "example.org"],
    ]) {
      expect(formatPlaybookFullDnsHost(host, dom)).toBe(
        formatFullDnsHost(host, dom)
      );
    }
  });

  test("covers all 72 formatter states (4 providers × 3 domains × 2 DKIM × 3 DMARC) with 10-line BIND zone trailing dots and <=145-char advisories", () => {
    expect(ALL_PROVIDER_ADVISORIES).toHaveLength(8);
    for (const adv of ALL_PROVIDER_ADVISORIES) {
      expect(adv.message.length).toBeLessThanOrEqual(145);
    }

    const bindLineCounts = new Set();
    let totalStates = 0;

    for (const provider of DNS_PROVIDER_IDS) {
      for (const domain of DNS_DOMAIN_PRESETS) {
        for (const dkimFormat of DNS_DKIM_FORMATS) {
          for (const dmarcPhase of DNS_DMARC_PHASES) {
            totalStates += 1;
            const records = buildDnsRecordsForSelection({
              provider,
              domain,
              dkimFormat,
              dmarcPhase,
            });
            expect(records).toHaveLength(6);
            expect(records.map((r) => r.id)).toEqual([
              "mx",
              "a",
              "spf",
              "dkim",
              "dmarc",
              "cname",
            ]);

            const byId = new Map(records.map((r) => [r.id, r]));
            const mx = byId.get("mx");
            const aRec = byId.get("a");
            const spf = byId.get("spf");
            const dkim = byId.get("dkim");
            const dmarc = byId.get("dmarc");
            const cname = byId.get("cname");

            expect(aRec.value).toBe("203.0.113.10");
            expect(cname.value).toBe("mail.hustlelaunch.com");
            expect(dmarc.value).toContain(buildDmarcValue(domain, dmarcPhase));

            if (provider === "route53") {
              expect(mx.host).toBe(domain);
              expect(mx.value).toBe(`10 mail.${domain}`);
              expect(dkim.host).toBe(`hustlemail._domainkey.${domain}`);
              expect(spf.value.startsWith('"') && spf.value.endsWith('"')).toBe(
                true
              );
              expect(
                dmarc.value.startsWith('"') && dmarc.value.endsWith('"')
              ).toBe(true);
              expect(dkim.value).not.toContain("(");
              expect(dkim.value).not.toContain(")");
            } else {
              expect(mx.host).toBe("@");
              expect(mx.value).toBe(`mail.${domain}`);
              expect(dkim.host).toBe("hustlemail._domainkey");
              expect(spf.value).toBe("v=spf1 include:_spf.resend.com ~all");
              expect(dmarc.value).toBe(buildDmarcValue(domain, dmarcPhase));
            }

            if (dkimFormat === "split-255") {
              expect(dkim.value).toContain('" "');
              expect(parseQuotedDnsTxtValue(dkim.value)).toBe(
                DNS_ILLUSTRATIVE_DKIM_VALUE
              );
            } else {
              expect(dkim.value).not.toContain('" "');
            }

            const zone = buildBindZoneSnippet({
              provider,
              domain,
              dkimFormat,
              dmarcPhase,
            });
            const lines = zone.split("\n");
            bindLineCounts.add(lines.length);
            expect(zone).toContain(`$ORIGIN ${domain}.`);
            expect(zone).toContain(`10 mail.${domain}.`);
            expect(zone).toContain("mail.hustlelaunch.com.");
            expect(zone).toContain(
              `"v=DMARC1; p=${dmarcPhase}; rua=mailto:dmarc@${domain}"`
            );
            // BIND master files ALWAYS enforce RFC 1035 §3.3.14 <=255-octet chunks
            const bindDkimLine = lines.find((l) =>
              l.startsWith("hustlemail._domainkey")
            );
            expect(bindDkimLine).toBeDefined();
            const bindDkimRdata = bindDkimLine
              .replace(/^hustlemail\._domainkey\s+IN\s+TXT\s+/, "")
              .trim();
            expect(bindDkimRdata).toContain('" "');
            const bindChunks = [...bindDkimRdata.matchAll(/"([^"]*)"/g)].map(
              (m) => m[1]
            );
            expect(bindChunks.length).toBeGreaterThanOrEqual(2);
            for (const c of bindChunks) {
              expect(getUtf8OctetLength(c)).toBeLessThanOrEqual(255);
            }
            expect(parseQuotedDnsTxtValue(bindDkimRdata)).toBe(
              DNS_ILLUSTRATIVE_DKIM_VALUE
            );
          }
        }
      }
    }

    expect(totalStates).toBe(72);
    expect(Array.from(bindLineCounts)).toEqual([10]);
  });

  test("pure-client /docs/dns scenario deep-link helpers round-trip all 72 states, reject HPP/prototype/control-char/arbitrary domains, and stay disjoint across all 10 prefixes", () => {
    expect(DNS_SHARE_ORIGIN).toBe(SITE_URL);
    expect(DNS_DOCS_CANONICAL_PATH).toBe("/docs/dns");
    expect(DNS_FORMATTER_ANCHOR_ID).toBe("formatter");
    expect(MAX_DNS_SEARCH_LENGTH).toBe(512);
    expect(MAX_DNS_TOKEN_LENGTH).toBe(48);

    const defaultUrl = buildDnsFormatterShareUrl(DEFAULT_DNS_FORMATTER_SELECTION);
    expect(defaultUrl).toBe(
      `${SITE_URL}/docs/dns#${DNS_FORMATTER_ANCHOR_ID}`
    );
    expect(buildDnsFormatterShareUrl()).toBe(defaultUrl);
    expect(buildDnsFormatterShareUrl(null)).toBe(defaultUrl);
    expect(buildDnsFormatterShareUrl("not-an-object")).toBe(defaultUrl);
    expect(
      buildDnsFormatterShareUrl({
        domain: "__proto__",
        provider: "constructor",
        dkimFormat: "toString",
        dmarcPhase: "valueOf",
      })
    ).toBe(defaultUrl);

    // Exhaustive round-trip across all 72 formatter states (3 × 4 × 2 × 3)
    let count = 0;
    for (const domain of DNS_DOMAIN_PRESETS) {
      for (const provider of DNS_PROVIDER_IDS) {
        for (const dkimFormat of DNS_DKIM_FORMATS) {
          for (const dmarcPhase of DNS_DMARC_PHASES) {
            count += 1;
            const expected = { domain, provider, dkimFormat, dmarcPhase };
            const built = buildDnsFormatterShareUrl(expected);
            expect(built).toMatch(/^[A-Za-z0-9:/?&=._#-]+$/);
            const u = new URL(built);
            expect(u.origin).toBe(SITE_URL);
            expect(u.pathname).toBe("/docs/dns");
            expect(u.hash).toBe(`#${DNS_FORMATTER_ANCHOR_ID}`);
            const isDefault =
              domain === DEFAULT_DNS_FORMATTER_SELECTION.domain &&
              provider === DEFAULT_DNS_FORMATTER_SELECTION.provider &&
              dkimFormat === DEFAULT_DNS_FORMATTER_SELECTION.dkimFormat &&
              dmarcPhase === DEFAULT_DNS_FORMATTER_SELECTION.dmarcPhase;
            if (isDefault) {
              expect(u.search).toBe("");
            } else {
              expect(u.search.startsWith("?dns_")).toBe(true);
            }
            const parsed = parseDnsFormatterSearchParams(u.search);
            expect(Object.isFrozen(parsed)).toBe(true);
            expect(parsed).toEqual({
              ...expected,
              hasExplicitParams: !isDefault,
            });
          }
        }
      }
    }
    expect(count).toBe(72);

    // Hostile, HPP (identical & percent-encoded keys), control-char (repeated to verify stateless regex), prototype & arbitrary-domain queries fail closed
    const hostileQueries = [
      "",
      "?",
      "??dns_provider=route53",
      "?dns_provider=route53#injected",
      `?dns_provider=${"a".repeat(MAX_DNS_SEARCH_LENGTH + 1)}`,
      "?dns_provider=route53\n&dns_dmarc=reject",
      "?dns_provider=route53\r&dns_dmarc=reject",
      "?dns_provider=route53%00&dns_dmarc=reject",
      "?dns_provider=route53%0a&dns_dmarc=reject",
      "?dns_provider=route53%0a&dns_dmarc=quarantine",
      "?dns_provider=cloudflare&dns_provider=cloudflare",
      "?dns_domain=example.com&dns_domain=example.org",
      "?dns_provider=cloudflare&dns_provider=route53",
      "?dns_dkim=split-255&dns_dkim=single",
      "?dns_dmarc=none&dns_dmarc=reject",
      "?dns%5Fdomain=example.org&dns_domain=example.com",
      "?dns%5Fprovider=route53&dns_provider=vercel",
      "?dns_domain=__proto__&dns_provider=constructor&dns_dkim=toString&dns_dmarc=valueOf",
      "?dns_domain=evil.com&dns_provider=godaddy&dns_dkim=raw&dns_dmarc=strict",
      "?dns_domain=EXAMPLE.COM&dns_provider=ROUTE53",
      "?dns_domain=example.com.",
      "?dns_domain=sub.example.com",
      "?dns_domain=<script>alert(1)</script>&dns_provider=javascript:alert(1)",
      "?dns_domain=-----BEGIN%20PRIVATE%20KEY-----&dns_provider=whsec_fakeSecret123",
    ];
    for (const bad of hostileQueries) {
      const parsed = parseDnsFormatterSearchParams(bad);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(parsed).toEqual({
        ...DEFAULT_DNS_FORMATTER_SELECTION,
        hasExplicitParams: false,
      });
      const built = buildDnsFormatterShareUrl(parsed);
      expect(built).toBe(defaultUrl);
      expect(built).not.toMatch(
        /evil\.com|godaddy|BEGIN|whsec_|script|__proto__|constructor/i
      );
    }

    // Invalid trailing-dot domain is ignored without echo while valid sibling param parses cleanly
    expect(
      parseDnsFormatterSearchParams("?dns_domain=example.com.&dns_provider=route53")
    ).toEqual({
      ...DEFAULT_DNS_FORMATTER_SELECTION,
      provider: "route53",
      hasExplicitParams: true,
    });

    // Bidirectional 10-way cross-prefix non-collision (estimator, sh_*, cli_*, dlv_*, api_*, sec_*, sr_*, dns_*, pg_*, chk_*)
    const foreignOnlyQuery =
      "?preset=agency-multi-domain&domains=4&mailboxes=30&mode=managed&rate=6&sh_preset=solo&cli_cmd=deploy&dlv_scenario=hard-bounce-suppressed&api_ep=post-api-send&sec_scenario=dkim-fault&sr_scenario=catchall-digest&sr_spam=strict&pg_preset=support-ops-team&chk_mode=byo&chk_steps=dns-access";
    expect(parseDnsFormatterSearchParams(foreignOnlyQuery)).toEqual({
      ...DEFAULT_DNS_FORMATTER_SELECTION,
      hasExplicitParams: false,
    });
    // Mixed native dns_* + duplicate foreign keys across all 9 other prefixes parses dns_* cleanly
    expect(
      parseDnsFormatterSearchParams(
        "?preset=solo-founder&preset=growing-team&sh_domains=1&sh_domains=2&cli_tab=command&cli_tab=config&dlv_mode=queued&dlv_mode=direct&api_ep=post-api-send&api_ep=get-api-dns-domain&sec_role=owner&sec_role=readonly&sr_spam=strict&sr_spam=relaxed&pg_preset=founder-starter&pg_preset=support-ops-team&chk_mode=pro&chk_mode=byo&dns_domain=acme-studio.example&dns_provider=route53&dns_dkim=single&dns_dmarc=reject"
      )
    ).toEqual({
      domain: "acme-studio.example",
      provider: "route53",
      dkimFormat: "single",
      dmarcPhase: "reject",
      hasExplicitParams: true,
    });
    // Foreign dns_* query must not perturb any of the other 9 parsers
    const dnsOnlyQuery =
      "?dns_domain=example.org&dns_provider=vercel&dns_dkim=single&dns_dmarc=quarantine";
    expect(
      parseMailboxEstimatorSearchParams(dnsOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(
      parseSelfHostingPlannerSearchParams(dnsOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseCliBuilderSearchParams(dnsOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseDeliverabilitySearchParams(dnsOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseApiBuilderSearchParams(dnsOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseSecurityInspectorSearchParams(dnsOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseSpamRoutingSearchParams(dnsOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(parsePlaygroundSearchParams(dnsOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseDomainReadinessSearchParams(dnsOnlyQuery).hasExplicitParams
    ).toBe(false);

    // Reverse 10-way HPP-DoS check: duplicate dns_* keys do not DoS other parsers
    const dupDnsPrefix =
      "dns_domain=example.com&dns_domain=example.org&dns_provider=cloudflare&dns_provider=route53";
    expect(
      parseMailboxEstimatorSearchParams(`?${dupDnsPrefix}&preset=growing-team`)
        .hasExplicitParams
    ).toBe(true);
    expect(
      parseSpamRoutingSearchParams(`?${dupDnsPrefix}&sr_list=allowlist`)
        .listOverride
    ).toBe("allowlist");
    expect(
      parsePlaygroundSearchParams(`?${dupDnsPrefix}&pg_catchall=1`)
        .catchAllEnabled
    ).toBe(true);
    expect(
      parseDomainReadinessSearchParams(`?${dupDnsPrefix}&chk_mode=byo`).mode
    ).toBe("byo");
  });

  test("formatDnsFormatterMarkdown outputs deterministic zero-PII Markdown specs across all 72 states with DNS/BIND/pricing parity and neutralizes poisoned inputs & shareUrl injection", () => {
    const SECRET_OR_PII_RE =
      /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|-----BEGIN|\beyJ[A-Za-z0-9_-]{8,}\.|\bapiKey\b|(?:RESEND|OPENROUTER)_API_KEY\s*=/;
    const CONTROL_OR_HTML_RE =
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|<(?:script|img|iframe|svg|a\b|div\b|span\b)/i;
    const FORBIDDEN_COMPETITOR_OR_COMPLIANCE_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|zoho\s+mail|proton\s*mail|SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i;

    const freeTier = getPricingTier("free");
    const proTier = getPricingTier("pro");
    const managedTier = getPricingTier("managed");
    const selfHostedTier = getPricingTier("self-hosted");

    let count = 0;
    for (const domain of DNS_DOMAIN_PRESETS) {
      for (const provider of DNS_PROVIDER_IDS) {
        for (const dkimFormat of DNS_DKIM_FORMATS) {
          for (const dmarcPhase of DNS_DMARC_PHASES) {
            count += 1;
            const sel = { domain, provider, dkimFormat, dmarcPhase };
            const md = formatDnsFormatterMarkdown(sel);
            expect(formatDnsFormatterMarkdown(sel)).toBe(md);

            // Exact 1 fenced dns block (2 triple-backtick delimiters — zero fence breakout)
            expect((md.match(/```/g) ?? []).length).toBe(2);
            expect(CONTROL_OR_HTML_RE.test(md)).toBe(false);
            expect(SECRET_OR_PII_RE.test(md)).toBe(false);
            expect(FORBIDDEN_COMPETITOR_OR_COMPLIANCE_RE.test(md)).toBe(false);

            // Bare canonical reopen URL matches buildDnsFormatterShareUrl verbatim (no <...>)
            const expectedUrl = buildDnsFormatterShareUrl(sel);
            expect(md).toContain(`- **Reopen in DNS Formatter:** ${expectedUrl}`);
            expect(md).not.toContain(`<${expectedUrl}>`);

            // Provider advisory parity
            const advisory = getProviderAdvisory(provider, dkimFormat);
            expect(md).toContain(
              `- **Provider Advisory (${advisory.badge}):** ${advisory.message}`
            );

            // 6-row DNS records table parity (strictly 5 columns / 6 pipes, zero unescaped pipes)
            const records = buildDnsRecordsForSelection(sel);
            expect(records).toHaveLength(6);
            for (const rec of records) {
              const row = `| \`${rec.type}\` | ${rec.purpose} | \`${rec.host}\` | \`${rec.value}\` | ${rec.metaBadge} |`;
              expect(md).toContain(row);
              expect(row.split("|")).toHaveLength(7);
            }
            if (dkimFormat === "split-255") {
              expect(md).toContain('" "');
            }

            // Exact 10-line BIND zone snippet with trailing dots embedded verbatim
            const bindZone = buildBindZoneSnippet(sel);
            expect(bindZone.split("\n")).toHaveLength(10);
            expect(bindZone).toContain(`$ORIGIN ${domain}.`);
            expect(bindZone).toContain(`10 mail.${domain}.`);
            expect(md).toContain(`\`\`\`dns\n${bindZone}\n\`\`\``);

            // Published pricing parity strictly from lib/pricing-tiers.ts (only $0, $8, $80)
            expect(md).toContain(
              `| ${freeTier.name} | ${freeTier.price}${freeTier.period} |`
            );
            expect(md).toContain(
              `| ${proTier.name} | ${proTier.price}${proTier.period} |`
            );
            expect(md).toContain(
              `| ${managedTier.name} | ${managedTier.price}${managedTier.period} |`
            );
            expect(md).toContain(
              `| ${selfHostedTier.name} | ${selfHostedTier.price} (${selfHostedTier.period}) |`
            );
            expect(md).toContain(`> ${OUTBOUND_DELIVERY_NOTE_SHORT}`);
            for (const lit of md.match(/(?<!\\)\$\d[\d,.]*/g) ?? []) {
              expect(["$0", "$8", "$80"]).toContain(lit);
            }
          }
        }
      }
    }
    expect(count).toBe(72);

    // Untrusted shareUrl injection fails closed cleanly
    const baseline = formatDnsFormatterMarkdown({
      domain: "acme-studio.example",
      provider: "route53",
      dkimFormat: "split-255",
      dmarcPhase: "reject",
    });
    const adversarialUrls = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "https://evil.example/docs/dns?dns_domain=corp.com#formatter",
      "https://mail.hustlelaunch.com/docs/dns#formatter\r\n<img src=x onerror=alert(1)>",
      "https://mail.hustlelaunch.com/docs/dns#formatter\n```\nEVIL",
    ];
    for (const evilUrl of adversarialUrls) {
      expect(
        formatDnsFormatterMarkdown(
          {
            domain: "acme-studio.example",
            provider: "route53",
            dkimFormat: "split-255",
            dmarcPhase: "reject",
          },
          evilUrl
        )
      ).toBe(baseline);
    }

    // Null/undefined/primitive/array, Object.create(null), inherited-prototype poisoning & prototype keys
    const defaultMd = formatDnsFormatterMarkdown(
      DEFAULT_DNS_FORMATTER_SELECTION
    );
    expect(formatDnsFormatterMarkdown()).toBe(defaultMd);
    expect(formatDnsFormatterMarkdown(null)).toBe(defaultMd);
    expect(formatDnsFormatterMarkdown("bad-string")).toBe(defaultMd);
    expect(formatDnsFormatterMarkdown(["example.org"])).toBe(defaultMd);

    const nullProtoValid = Object.assign(Object.create(null), {
      domain: "example.org",
      provider: "vercel",
      dkimFormat: "single",
      dmarcPhase: "quarantine",
    });
    expect(normalizeDnsFormatterSelection(nullProtoValid)).toEqual({
      domain: "example.org",
      provider: "vercel",
      dkimFormat: "single",
      dmarcPhase: "quarantine",
    });
    expect(Object.isFrozen(normalizeDnsFormatterSelection(nullProtoValid))).toBe(
      true
    );
    expect(formatDnsFormatterMarkdown(nullProtoValid)).toContain(
      "dns_domain=example.org&dns_provider=vercel&dns_dkim=single&dns_dmarc=quarantine#formatter"
    );

    const inheritedPoison = Object.create({
      domain: "example.org",
      provider: "route53",
      dkimFormat: "single",
      dmarcPhase: "reject",
    });
    expect(normalizeDnsFormatterSelection(inheritedPoison)).toEqual(
      DEFAULT_DNS_FORMATTER_SELECTION
    );
    expect(formatDnsFormatterMarkdown(inheritedPoison)).toBe(defaultMd);
    expect(buildDnsRecordsForSelection(inheritedPoison)).toEqual(
      buildDnsRecordsForSelection(DEFAULT_DNS_FORMATTER_SELECTION)
    );
    expect(buildBindZoneSnippet(inheritedPoison)).toBe(
      buildBindZoneSnippet(DEFAULT_DNS_FORMATTER_SELECTION)
    );
    expect(
      formatDnsFormatterMarkdown({
        domain: "__proto__",
        provider: "constructor",
        dkimFormat: "toString",
        dmarcPhase: "valueOf",
      })
    ).toBe(defaultMd);
  });

  test("/docs/dns modules enforce zero network, zero storage, zero history mutations, zero free-text PII, zero @/lib/domains imports, and clean cross-links", () => {
    const files = [
      "lib/dns-playbook.ts",
      "components/marketing/dns-record-formatter.tsx",
      "app/docs/dns/page.tsx",
      "app/docs/dns/opengraph-image.tsx",
      "app/docs/dns/twitter-image.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/\bfetch\s*\(/);
      expect(codeOnly).not.toMatch(/\bXMLHttpRequest\b/);
      expect(codeOnly).not.toMatch(/\bWebSocket\b/);
      expect(codeOnly).not.toMatch(/\bEventSource\b/);
      expect(codeOnly).not.toMatch(/\bsendBeacon\b/);
      expect(codeOnly).not.toMatch(/\blocalStorage\b/);
      expect(codeOnly).not.toMatch(/\bsessionStorage\b/);
      expect(codeOnly).not.toMatch(/\bindexedDB\b/);
      expect(codeOnly).not.toMatch(/\bcaches\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.cookie\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.write\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.location\b/);
      expect(codeOnly).not.toMatch(/\binnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bdangerouslySetInnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bexecCommand\b/);
      expect(codeOnly).not.toMatch(/\beval\s*\(/);
      expect(codeOnly).not.toMatch(/\bnew\s+Function\b/);
      expect(codeOnly).not.toMatch(/\blocation\.(?:hash|href)\b/);
      expect(codeOnly).not.toMatch(/\bwindow\.history\b/);
      expect(codeOnly).not.toMatch(/\buseSearchParams\b/);
      expect(codeOnly).not.toMatch(/\b(?:pushState|replaceState)\b/);
      expect(codeOnly).not.toMatch(/<form\b/i);
      expect(codeOnly).not.toMatch(/<select\b/i);
      expect(codeOnly).not.toMatch(/\bcontentEditable\b/i);
      expect(codeOnly).not.toMatch(
        /type\s*=\s*["'](?:email|url|search|tel|password)["']/
      );
      expect(codeOnly).not.toMatch(/from\s*["']next\/link["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/navigation["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/headers["']/);
      expect(codeOnly).not.toMatch(/from\s*["']node:/);
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']@hustlemail\/config["']/m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']\.\.\/\.\.\/packages\//m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']@\/lib\/domains["']/m
      );

      if (rel === "lib/dns-playbook.ts") {
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
        expect(codeOnly).not.toMatch(
          /\bDate\.now\b|\bnew\s+Date\b|\bMath\.random\b|\bcrypto\./
        );
      } else if (rel === "components/marketing/dns-record-formatter.tsx") {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).toContain("window.location.search");
        expect(codeOnly).not.toMatch(/window\.location\.(?!search\b)/);
        expect(codeOnly).not.toMatch(/window\.location\s*\[/);
        expect(codeOnly).not.toMatch(/window\.location(?:\.search)?\s*=/);
        expect(codeOnly).toContain("onBlur={handleLinkFallbackBlur}");
        expect(codeOnly).toContain("onMouseDown={handleLinkFallbackMouseDown}");
        expect(codeOnly).toContain("onBlur={handleMarkdownFallbackBlur}");
        expect(codeOnly).toContain(
          "onMouseDown={handleMarkdownFallbackMouseDown}"
        );
        expect(codeOnly).toContain("onKeyDown={handleMarkdownFallbackKeyDown}");
        expect(codeOnly).toContain("e.currentTarget.contains(nextFocused)");
        expect(codeOnly).toContain("document.hasFocus()");
        expect(codeOnly).toContain('aria-live="polite"');
        expect(codeOnly).toContain('aria-atomic="true"');
        expect(codeOnly).toContain("dns-copy-link");
        expect(codeOnly).toContain("dns-copy-markdown");
        expect(codeOnly).toContain("dns-link-fallback-input");
        expect(codeOnly).toContain("dns-markdown-fallback-textarea");
        expect(codeOnly).toContain("copyTimerRef");
        expect(codeOnly).toContain("linkCopyTimerRef");
        expect(codeOnly).toContain("markdownCopyTimerRef");

        const inputTags = extractJsxSelfClosingTags(codeOnly, "input");
        expect(inputTags).toHaveLength(1);
        expect(inputTags[0]).toMatch(/\btype\s*=\s*["']text["']/);
        expect(inputTags[0]).toMatch(/\breadOnly\b/);
        expect(inputTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(inputTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );

        const textareaTags = extractJsxSelfClosingTags(codeOnly, "textarea");
        expect(textareaTags).toHaveLength(1);
        expect(codeOnly).not.toMatch(/<\/textarea>/i);
        expect(textareaTags[0]).toMatch(/\bvalue=\{/);
        expect(textareaTags[0]).toMatch(/\breadOnly\b/);
        expect(textareaTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(textareaTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );
      } else {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
      }
    }

    for (const cta of [
      ...DNS_DOCS_HERO_CTAS,
      ...DNS_DOCS_BOTTOM_PRIMARY_CTAS,
      ...DNS_DOCS_BOTTOM_SECONDARY_LINKS,
      ...DNS_FORMATTER_CTAS,
    ]) {
      expect(isSafeHref(cta.href)).toBe(true);
      expect(cta.external).toBe(cta.href.startsWith("https://"));
    }
    for (const anchor of DNS_DOCS_ANCHOR_LINKS) {
      expect(isSafeHref(anchor.href)).toBe(true);
      expect(anchor.href.startsWith("#")).toBe(true);
    }

    // Cross-link presence checks across /docs, /demo, acquisition guides, PublicFooter & homepage footer
    expect(readFileSync(join(WEB_ROOT, "app/docs/page.tsx"), "utf8")).toContain(
      'href="/docs/dns#formatter"'
    );
    expect(
      DOCS_BOTTOM_SECONDARY_LINKS.some((link) => link.href === "/docs/dns")
    ).toBe(true);
    const demoSrc = readFileSync(join(WEB_ROOT, "app/demo/page.tsx"), "utf8");
    expect(demoSrc).toContain('href="/docs/dns"');
    expect(demoSrc).toContain('href="/docs/dns#formatter"');
    expect(
      getUseCasePage("agency-multi-domain-email-ops")?.relatedLinks.some(
        (link) => link.href === "/docs/dns"
      )
    ).toBe(true);
    expect(
      getComparePage("byo-keys-vs-managed-pro")?.relatedLinks.some(
        (link) => link.href === "/docs/dns"
      )
    ).toBe(true);
    expect(
      readFileSync(join(WEB_ROOT, "components/marketing/public-shell.tsx"), "utf8")
    ).toContain('href="/docs/dns"');
    expect(
      readFileSync(join(WEB_ROOT, "components/marketing/landing-page.tsx"), "utf8")
    ).toContain('href="/docs/dns"');
  });
});

describe("pure-client DomainReadinessChecklist state, schema parity & zero-PII invariants", () => {
  test("supports all 3 setup modes with Map-safe lookups, equal 5-step / 27-line zero-CLS parity, and @hustlemail/config validation", () => {
    expect(SETUP_MODES).toEqual(["pro", "byo", "self-hosted"]);
    expect(Object.isFrozen(SETUP_MODE_DEFINITIONS)).toBe(true);
    expect(ILLUSTRATIVE_DOMAIN).toBe("example.com");

    for (const bad of ["__proto__", "constructor", "toString", "unknown"]) {
      expect(getSetupModeDefinition(bad)).toBeUndefined();
      expect(normalizeSetupMode(bad)).toBe("pro");
    }

    const lineCounts = new Set();
    for (const mode of SETUP_MODES) {
      const def = getSetupModeDefinition(mode);
      expect(def).toBeDefined();
      expect(Object.isFrozen(def)).toBe(true);
      expect(def.steps).toHaveLength(5);

      for (const step of def.steps) {
        expect(step.title.length).toBeLessThanOrEqual(36);
        expect(step.detail.length).toBeLessThanOrEqual(78);
      }

      // CTA length & external parity
      for (const cta of [def.primaryCta, def.secondaryCta]) {
        expect(cta.label.length).toBeLessThanOrEqual(24);
        expect(isSafeHref(cta.href)).toBe(true);
        if (cta.href.startsWith("https://")) {
          expect(cta.external).toBe(true);
        } else {
          expect(cta.external).toBe(false);
        }
      }

      // Validate config object against @hustlemail/config Zod schema & strict MailConfig fields
      const parsed = parseMailConfig(def.mailConfigObject);
      expect(parsed.domain).toBe("example.com");
      expect(parsed.spam?.model).toBe("meta-llama/llama-3.2-3b-instruct:free");
      expect(parsed.outbound?.provider).toBe("resend");
      if (mode === "byo") {
        expect(parsed.attachments?.largeFileStrategy).toBe("byo");
        expect(parsed.attachments?.storageProvider).toBe("uploadthing");
      }

      // Formatted snippet parity: equal line count, RFC 2606 example.com only, zero secret tokens
      const snippet = buildIllustrativeMailConfig(mode);
      lineCounts.add(snippet.split("\n").length);
      expect(snippet).toContain('domain: "example.com"');
      expect(snippet).not.toMatch(
        /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|\bapiKey\b|\bauth\s*:/
      );
    }

    expect(Array.from(lineCounts)).toEqual([27]);

    // Mode-specific CTA routing
    expect(getSetupModeDefinition("pro").primaryCta.href).toBe(PRO_SIGNUP_HREF);
    expect(getSetupModeDefinition("pro").secondaryCta.href).toBe(
      MANAGED_CONTACT_HREF
    );
    expect(getSetupModeDefinition("byo").primaryCta.href).toBe(FREE_SIGNUP_HREF);
    expect(getSetupModeDefinition("self-hosted").primaryCta.href).toBe(
      GITHUB_REPO_URL
    );

    // Independent per-mode checklist toggling, progress & reset
    let state = createInitialChecklistSelections();
    expect(getReadinessProgress("pro", state.pro).completedCount).toBe(0);
    expect(getReadinessProgress("pro", state.pro).percent).toBe(0);

    state = toggleChecklistStep(state, "pro", "dns-access");
    state = toggleChecklistStep(state, "pro", "mx-spf");
    expect(getReadinessProgress("pro", state.pro).completedCount).toBe(2);
    expect(getReadinessProgress("pro", state.pro).percent).toBe(40);
    expect(getReadinessProgress("byo", state.byo).completedCount).toBe(0);

    // Unknown step ID is a no-op
    const unchanged = toggleChecklistStep(state, "pro", "__proto__");
    expect(unchanged).toBe(state);

    for (const step of getSetupModeDefinition("pro").steps) {
      if (!state.pro[step.id]) {
        state = toggleChecklistStep(state, "pro", step.id);
      }
    }
    const complete = getReadinessProgress("pro", state.pro);
    expect(complete.completedCount).toBe(5);
    expect(complete.percent).toBe(100);
    expect(complete.isComplete).toBe(true);

    state = resetChecklistMode(state, "pro");
    expect(getReadinessProgress("pro", state.pro).completedCount).toBe(0);
  });

  test("pure-client /demo#dns-checklist scenario deep-link helpers round-trip all 96 states, enforce parent-param gating & HPP rejection, and stay disjoint across all 10 prefixes", () => {
    expect(READINESS_SHARE_ORIGIN).toBe(SITE_URL);
    expect(READINESS_CANONICAL_PATH).toBe("/demo");
    expect(READINESS_ANCHOR_ID).toBe("dns-checklist");
    expect(MAX_READINESS_SEARCH_LENGTH).toBe(512);
    expect(MAX_READINESS_TOKEN_LENGTH).toBe(96);

    const defaultUrl = buildDomainReadinessShareUrl(
      DEFAULT_DOMAIN_READINESS_SHARE_STATE
    );
    expect(defaultUrl).toBe(`${SITE_URL}/demo#${READINESS_ANCHOR_ID}`);
    expect(buildDomainReadinessShareUrl()).toBe(defaultUrl);
    expect(buildDomainReadinessShareUrl(null)).toBe(defaultUrl);
    expect(buildDomainReadinessShareUrl("not-an-object")).toBe(defaultUrl);
    expect(buildDomainReadinessShareUrl(["byo"])).toBe(defaultUrl);
    expect(
      buildDomainReadinessShareUrl({
        mode: "__proto__",
        checkedStepIds: ["constructor", "evil-step", 123],
      })
    ).toBe(defaultUrl);
    // Cross-mode step IDs and unordered duplicates are sanitized & canonicalized
    expect(
      buildDomainReadinessShareUrl({
        mode: "byo",
        checkedStepIds: ["validate-config", "resend-sync", "dns-access", "dns-access"],
      })
    ).toBe(`${SITE_URL}/demo?chk_mode=byo&chk_steps=dns-access,validate-config#dns-checklist`);

    // Exhaustive round-trip across ALL 96 valid states (3 modes × 2^5 step subsets)
    let stateCount = 0;
    for (const mode of SETUP_MODES) {
      const def = getSetupModeDefinition(mode);
      const stepIds = def.steps.map((s) => s.id);
      for (let mask = 0; mask < 1 << stepIds.length; mask += 1) {
        stateCount += 1;
        const selected = stepIds.filter((_, idx) => Boolean(mask & (1 << idx)));
        const built = buildDomainReadinessShareUrl({
          mode,
          checkedStepIds: selected,
        });
        expect(built).toMatch(/^[A-Za-z0-9:/?&=.,_-]+#dns-checklist$/);
        const u = new URL(built);
        expect(u.origin).toBe(SITE_URL);
        expect(u.pathname).toBe("/demo");
        expect(u.hash).toBe(`#${READINESS_ANCHOR_ID}`);

        const isDefault = mode === "pro" && selected.length === 0;
        if (isDefault) {
          expect(u.search).toBe("");
        } else {
          expect(u.search.startsWith("?chk_")).toBe(true);
        }

        const parsed = parseDomainReadinessSearchParams(u.search);
        expect(Object.isFrozen(parsed)).toBe(true);
        expect(Object.isFrozen(parsed.checkedStepIds)).toBe(true);
        expect(parsed).toEqual({
          mode,
          checkedStepIds: selected,
          hasExplicitParams: !isDefault,
        });
      }
    }
    expect(stateCount).toBe(96);

    // Unordered valid steps canonicalize to mode step order
    expect(
      parseDomainReadinessSearchParams(
        "?chk_mode=self-hosted&chk_steps=deploy-stack,dns-access,smtp-host"
      )
    ).toEqual({
      mode: "self-hosted",
      checkedStepIds: ["dns-access", "smtp-host", "deploy-stack"],
      hasExplicitParams: true,
    });

    // Hostile, HPP (identical & percent-encoded keys), control-char (consecutive checks for stateless regex),
    // parent-param partial-confusion, cross-mode steps, empty/duplicate comma lists, and prototype queries fail closed
    const hostileQueries = [
      "",
      "?",
      "??chk_mode=byo",
      "?chk_mode=byo#injected",
      `?chk_mode=${"a".repeat(MAX_READINESS_SEARCH_LENGTH + 1)}`,
      "?chk_mode=byo\n&chk_steps=dns-access",
      "?chk_mode=byo\r&chk_steps=dns-access",
      "?chk_mode=byo%00&chk_steps=dns-access",
      "?chk_mode=byo%0a&chk_steps=dns-access",
      "?chk_mode=byo%0a&chk_steps=mx-spf",
      "?chk_mode=pro&chk_mode=pro",
      "?chk_mode=pro&chk_mode=byo",
      "?chk_steps=dns-access&chk_steps=mx-spf",
      "?chk%5Fmode=byo&chk_mode=pro",
      "?chk%5Fsteps=dns-access&chk_steps=mx-spf",
      // Parent-param partial-confusion guard: invalid chk_mode MUST NOT apply shared steps onto "pro"
      "?chk_mode=bogus&chk_steps=dns-access",
      "?chk_mode=__proto__&chk_steps=dns-access,mx-spf",
      "?chk_mode=PRO&chk_steps=dns-access",
      "?chk_mode=&chk_steps=dns-access",
      // Cross-mode step IDs & malformed step lists on default mode
      "?chk_steps=",
      "?chk_steps=byo-keys",
      "?chk_steps=smtp-host",
      "?chk_steps=dns-access,dns-access",
      "?chk_steps=dns-access,evil-step",
      "?chk_steps=,dns-access",
      "?chk_steps=dns-access,",
      "?chk_steps=dns-access,,mx-spf",
      "?chk_steps=dns-access,mx-spf,dkim-dmarc,resend-sync,test-send,extra",
      "?chk_steps=__proto__",
      "?chk_mode=constructor&chk_steps=toString",
      "?chk_mode=<script>alert(1)</script>&chk_steps=whsec_fakeSecret123",
    ];
    for (const bad of hostileQueries) {
      const parsed = parseDomainReadinessSearchParams(bad);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(Object.isFrozen(parsed.checkedStepIds)).toBe(true);
      expect(parsed).toEqual({
        ...DEFAULT_DOMAIN_READINESS_SHARE_STATE,
        hasExplicitParams: false,
      });
      const built = buildDomainReadinessShareUrl(parsed);
      expect(built).toBe(defaultUrl);
      expect(built).not.toMatch(/bogus|evil|byo-keys|whsec_|script|__proto__/i);
    }

    // Valid chk_mode + invalid chk_steps ignores chk_steps without echo while keeping mode
    expect(
      parseDomainReadinessSearchParams("?chk_mode=byo&chk_steps=resend-sync")
    ).toEqual({
      mode: "byo",
      checkedStepIds: [],
      hasExplicitParams: true,
    });
    expect(
      parseDomainReadinessSearchParams("?chk_mode=byo&chk_steps=dns-access,evil")
    ).toEqual({
      mode: "byo",
      checkedStepIds: [],
      hasExplicitParams: true,
    });

    // Bidirectional 10-way cross-prefix non-collision (estimator, sh_*, cli_*, dlv_*, api_*, sec_*, dns_*, sr_*, pg_*, chk_*)
    const foreignOnlyQuery =
      "?preset=agency-multi-domain&domains=4&mailboxes=30&mode=managed&rate=6&sh_preset=solo&cli_cmd=deploy&dlv_scenario=hard-bounce-suppressed&api_ep=post-api-send&sec_scenario=dkim-fault&dns_provider=route53&sr_scenario=catchall-digest&pg_preset=support-ops-team&pg_catchall=1";
    expect(parseDomainReadinessSearchParams(foreignOnlyQuery)).toEqual({
      ...DEFAULT_DOMAIN_READINESS_SHARE_STATE,
      hasExplicitParams: false,
    });

    // Mixed native chk_* + duplicate foreign keys across all 9 other prefixes parses chk_* cleanly
    expect(
      parseDomainReadinessSearchParams(
        "?preset=solo-founder&preset=growing-team&sh_domains=1&sh_domains=2&cli_tab=command&cli_tab=config&dlv_mode=queued&dlv_mode=direct&api_ep=post-api-send&api_ep=get-api-dns-domain&sec_role=owner&sec_role=readonly&dns_provider=cloudflare&dns_provider=route53&sr_spam=strict&sr_spam=relaxed&pg_preset=founder-starter&pg_preset=support-ops-team&chk_mode=byo&chk_steps=dns-access,byo-keys"
      )
    ).toEqual({
      mode: "byo",
      checkedStepIds: ["dns-access", "byo-keys"],
      hasExplicitParams: true,
    });

    // Foreign chk_* query must not perturb any of the other 9 parsers
    const chkOnlyQuery = "?chk_mode=self-hosted&chk_steps=dns-access,smtp-host";
    expect(
      parseMailboxEstimatorSearchParams(chkOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(
      parseSelfHostingPlannerSearchParams(chkOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseCliBuilderSearchParams(chkOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseDeliverabilitySearchParams(chkOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseApiBuilderSearchParams(chkOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseSecurityInspectorSearchParams(chkOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseDnsFormatterSearchParams(chkOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(parseSpamRoutingSearchParams(chkOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(parsePlaygroundSearchParams(chkOnlyQuery).hasExplicitParams).toBe(
      false
    );

    // Reverse 10-way HPP-DoS check: duplicate chk_* keys do not DoS other parsers
    const dupChkPrefix = "chk_mode=pro&chk_mode=byo&chk_steps=dns-access&chk_steps=mx-spf";
    expect(
      parseMailboxEstimatorSearchParams(`?${dupChkPrefix}&preset=growing-team`)
        .hasExplicitParams
    ).toBe(true);
    expect(
      parseDnsFormatterSearchParams(`?${dupChkPrefix}&dns_provider=route53`)
        .provider
    ).toBe("route53");
    expect(
      parseSpamRoutingSearchParams(`?${dupChkPrefix}&sr_spam=strict`).spamMode
    ).toBe("strict");
    expect(
      parsePlaygroundSearchParams(`?${dupChkPrefix}&pg_preset=support-ops-team`)
        .presetId
    ).toBe("support-ops-team");
  });

  test("formatDomainReadinessMarkdown outputs deterministic zero-PII GFM checklists across all modes/progress states and neutralizes poisoned inputs & shareUrl injection", () => {
    const SECRET_OR_PII_RE =
      /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|-----BEGIN|\beyJ[A-Za-z0-9_-]{8,}\.|\bapiKey\b|RESEND_API_KEY\s*=/;
    const CONTROL_OR_HTML_RE =
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|<(?:script|img|iframe|svg|a\b|div\b|span\b)/i;

    for (const mode of SETUP_MODES) {
      const def = getSetupModeDefinition(mode);
      const allIds = def.steps.map((s) => s.id);
      const subsets = [[], [allIds[0], allIds[3]], allIds];

      for (const checkedStepIds of subsets) {
        const md = formatDomainReadinessMarkdown({ mode, checkedStepIds });
        expect(formatDomainReadinessMarkdown({ mode, checkedStepIds })).toBe(md);

        // Exact 1 fenced ts block (2 triple-backtick delimiters — zero fence breakout)
        expect((md.match(/```/g) ?? []).length).toBe(2);
        expect(CONTROL_OR_HTML_RE.test(md)).toBe(false);
        expect(SECRET_OR_PII_RE.test(md)).toBe(false);

        // Bare canonical reopen URL matches buildDomainReadinessShareUrl verbatim (no <...>)
        const expectedUrl = buildDomainReadinessShareUrl({ mode, checkedStepIds });
        expect(md).toContain(`- **Reopen in DNS Checklist:** ${expectedUrl}`);
        expect(md).not.toContain(`<${expectedUrl}>`);

        // Exact 5 GFM checkboxes matching selected mode & subset
        const checkedLines = md.match(/^- \[x\] /gm) ?? [];
        const uncheckedLines = md.match(/^- \[ \] /gm) ?? [];
        expect(checkedLines).toHaveLength(checkedStepIds.length);
        expect(uncheckedLines).toHaveLength(5 - checkedStepIds.length);
        expect(md).toContain(`## Pre-Flight Checks (${checkedStepIds.length}/5)`);
        for (const step of def.steps) {
          const prefix = checkedStepIds.includes(step.id) ? "- [x] " : "- [ ] ";
          expect(md).toContain(`${prefix}**${step.title}** — ${step.detail}`);
        }

        // Exact 27-line illustrative mail.config.ts snippet embedded verbatim (RFC-2606 example.com only)
        const snippet = buildIllustrativeMailConfig(mode);
        expect(snippet.split("\n")).toHaveLength(27);
        expect(md).toContain(`\`\`\`ts\n${snippet}\n\`\`\``);
        expect(md).toContain('domain: "example.com"');

        // Published pricing parity strictly from lib/pricing-tiers.ts (only $0, $8, $80)
        expect(md).toContain("$0/mo — forever");
        expect(md).toContain("$8/month");
        expect(md).toContain("$80/domain/month");
        expect(md).toContain("Free (OSS)");
        expect(md).toContain(OUTBOUND_DELIVERY_NOTE_SHORT);
        for (const lit of md.match(/(?<!\\)\$\d[\d,.]*/g) ?? []) {
          expect(["$0", "$8", "$80"]).toContain(lit);
        }
      }
    }

    // Untrusted shareUrl injection & prototype/null/cross-mode inputs fail closed cleanly
    const baseline = formatDomainReadinessMarkdown({
      mode: "byo",
      checkedStepIds: ["dns-access", "byo-keys"],
    });
    const adversarialUrls = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "https://evil.example/demo?email=victim@corp.com#dns-checklist",
      "https://mail.hustlelaunch.com/demo#dns-checklist\r\n<img src=x onerror=alert(1)>",
      "https://mail.hustlelaunch.com/demo#dns-checklist\n```\nEVIL",
    ];
    for (const evilUrl of adversarialUrls) {
      expect(
        formatDomainReadinessMarkdown(
          { mode: "byo", checkedStepIds: ["dns-access", "byo-keys"] },
          evilUrl
        )
      ).toBe(baseline);
    }

    const defaultMd = formatDomainReadinessMarkdown(
      DEFAULT_DOMAIN_READINESS_SHARE_STATE
    );
    expect(formatDomainReadinessMarkdown()).toBe(defaultMd);
    expect(formatDomainReadinessMarkdown(null)).toBe(defaultMd);
    expect(formatDomainReadinessMarkdown("bad-string")).toBe(defaultMd);
    expect(formatDomainReadinessMarkdown(["byo"])).toBe(defaultMd);
    const nullProtoInput = Object.assign(Object.create(null), {
      mode: "pro",
      checkedStepIds: ["dns-access", "smtp-host", "__proto__", "constructor", "toString"],
    });
    const normalizedNullProto = normalizeDomainReadinessShareState(nullProtoInput);
    expect(normalizedNullProto).toEqual({
      mode: "pro",
      checkedStepIds: ["dns-access"],
    });
    const crossModeMd = formatDomainReadinessMarkdown(nullProtoInput);
    expect(crossModeMd).toContain("## Pre-Flight Checks (1/5)");
    expect(crossModeMd).not.toMatch(/smtp-host|__proto__|constructor/);
  });

  test("checklist modules enforce zero network, zero storage, zero history mutations, strict input invariants, and Vercel isolation", () => {
    const files = [
      "lib/domain-readiness.ts",
      "components/marketing/domain-readiness-checklist.tsx",
      "app/demo/page.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/\bfetch\s*\(/);
      expect(codeOnly).not.toMatch(/\bXMLHttpRequest\b/);
      expect(codeOnly).not.toMatch(/\bWebSocket\b/);
      expect(codeOnly).not.toMatch(/\bEventSource\b/);
      expect(codeOnly).not.toMatch(/\bsendBeacon\b/);
      expect(codeOnly).not.toMatch(/\blocalStorage\b/);
      expect(codeOnly).not.toMatch(/\bsessionStorage\b/);
      expect(codeOnly).not.toMatch(/\bindexedDB\b/);
      expect(codeOnly).not.toMatch(/\bcaches\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.cookie\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.write\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.location\b/);
      expect(codeOnly).not.toMatch(/\binnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bdangerouslySetInnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bexecCommand\b/);
      expect(codeOnly).not.toMatch(/\beval\s*\(/);
      expect(codeOnly).not.toMatch(/\bnew\s+Function\b/);
      expect(codeOnly).not.toMatch(/\blocation\.(?:hash|href)\b/);
      expect(codeOnly).not.toMatch(/\bwindow\.history\b/);
      expect(codeOnly).not.toMatch(/\buseSearchParams\b/);
      expect(codeOnly).not.toMatch(/\b(?:pushState|replaceState)\b/);
      expect(codeOnly).not.toMatch(/<form\b/i);
      expect(codeOnly).not.toMatch(/<select\b/i);
      expect(codeOnly).not.toMatch(/\bcontentEditable\b/i);
      expect(codeOnly).not.toMatch(
        /type\s*=\s*["'](?:email|url|search|tel|password)["']/
      );
      expect(codeOnly).not.toMatch(/from\s*["']next\/link["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/navigation["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/headers["']/);
      expect(codeOnly).not.toMatch(/from\s*["']node:/);
      expect(codeOnly).not.toMatch(/^\s*(?:import|export)\s+.*["']@clerk\//m);
      expect(codeOnly).not.toMatch(/^\s*(?:import|export)\s+.*["']convex\//m);
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']@hustlemail\/config["']/m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']\.\.\/\.\.\/packages\//m
      );

      if (rel === "lib/domain-readiness.ts") {
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
        expect(codeOnly).not.toMatch(
          /\bDate\.now\b|\bnew\s+Date\b|\bMath\.random\b|\bcrypto\./
        );
      } else if (rel === "components/marketing/domain-readiness-checklist.tsx") {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).toContain("window.location.search");
        expect(codeOnly).not.toMatch(/window\.location\.(?!search\b)/);
        expect(codeOnly).not.toMatch(/window\.location\s*\[/);
        expect(codeOnly).not.toMatch(/window\.location(?:\.search)?\s*=/);
        expect(codeOnly).toContain("onBlur={handleLinkFallbackBlur}");
        expect(codeOnly).toContain("onMouseDown={handleLinkFallbackMouseDown}");
        expect(codeOnly).toContain("onBlur={handleMarkdownFallbackBlur}");
        expect(codeOnly).toContain(
          "onMouseDown={handleMarkdownFallbackMouseDown}"
        );
        expect(codeOnly).toContain("onKeyDown={handleMarkdownFallbackKeyDown}");
        expect(codeOnly).toContain("e.currentTarget.contains(nextFocused)");
        expect(codeOnly).toContain("document.hasFocus()");
        expect(codeOnly).toContain('aria-live="polite"');
        expect(codeOnly).toContain('aria-atomic="true"');
        expect(codeOnly).toContain("readiness-copy-link");
        expect(codeOnly).toContain("readiness-copy-markdown");
        expect(codeOnly).toContain("readiness-link-fallback-input");
        expect(codeOnly).toContain("readiness-markdown-fallback-textarea");
        expect(codeOnly).toContain("copyResetTimerRef");
        expect(codeOnly).toContain("linkCopyTimerRef");
        expect(codeOnly).toContain("markdownCopyTimerRef");

        const inputTags = extractJsxSelfClosingTags(codeOnly, "input");
        expect(inputTags).toHaveLength(2);
        const checkboxInputs = inputTags.filter((tag) =>
          /\btype\s*=\s*["']checkbox["']/.test(tag)
        );
        const textInputs = inputTags.filter((tag) =>
          /\btype\s*=\s*["']text["']/.test(tag)
        );
        expect(checkboxInputs).toHaveLength(1);
        expect(textInputs).toHaveLength(1);
        expect(textInputs[0]).toMatch(/\breadOnly\b/);
        expect(textInputs[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(textInputs[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );

        const textareaTags = extractJsxSelfClosingTags(codeOnly, "textarea");
        expect(textareaTags).toHaveLength(1);
        expect(codeOnly).not.toMatch(/<\/textarea>/i);
        expect(textareaTags[0]).toMatch(/\bvalue=\{/);
        expect(textareaTags[0]).toMatch(/\breadOnly\b/);
        expect(textareaTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(textareaTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );
      } else {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
      }
    }
  });
});

describe("pure-client MailConfigPlayground (@hustlemail/config parity, zero-PII & /docs content)", () => {
  const SECRET_OR_NON_SCHEMA_RE =
    /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|\bapiKey\b|\bauth\s*:/;

  test("all 3 presets, full toggle matrix, and 0-box invalid state match @hustlemail/config 1:1 with <=27 lines and fixed 5-row route output", () => {
    expect(PLAYGROUND_DOMAIN).toBe("example.com");
    expect(PLAYGROUND_PRESET_IDS).toEqual([
      "founder-starter",
      "support-ops-team",
      "multi-brand-portfolio",
    ]);
    expect(Object.isFrozen(PLAYGROUND_PRESETS)).toBe(true);
    expect(DOCS_OG_CARD.badges.length).toBeLessThanOrEqual(3);
    expect(DOCS_SCHEMA_FIELDS.map((f) => f.field)).toEqual([
      "domain",
      "boxes",
      "routes",
      "users",
      "spam",
      "attachments",
      "outbound",
      "catchAll",
    ]);

    for (const bad of ["__proto__", "constructor", "toString", "unknown"]) {
      expect(getPlaygroundPreset(bad)).toBeUndefined();
    }

    for (const presetId of PLAYGROUND_PRESET_IDS) {
      const def = getPlaygroundPreset(presetId);
      expect(def).toBeDefined();
      expect(Object.isFrozen(def)).toBe(true);
      expect(def.summary.length).toBeLessThanOrEqual(130);

      const state = createPlaygroundStateFromPreset(presetId);
      const raw = buildPlaygroundMailConfigObject(state);
      const localRes = validatePlaygroundMailConfig(raw);
      const zodRes = validateMailConfig(raw);
      expect(localRes.success).toBe(true);
      expect(zodRes.success).toBe(true);
      expect(localRes.data).toEqual(parseMailConfig(raw));

      // Verify route resolution parity for every probe
      for (const probe of ["founder", "support", "billing", "security", "unknown"]) {
        expect(resolvePlaygroundRouteRecipients(localRes.data, probe)).toEqual(
          getRouteRecipients(zodRes.data, probe)
        );
      }

      const rows = buildRouteResolutionRows(localRes);
      expect(rows).toHaveLength(5);

      const ts = formatPlaygroundMailConfigTs(state);
      expect(ts.split("\n").length).toBeLessThanOrEqual(27);
      expect(ts).toContain('domain: "example.com"');
      expect(ts).toContain('outbound: { provider: "resend" }');
      expect(ts).not.toMatch(SECRET_OR_NON_SCHEMA_RE);
    }

    // Worst-case max-enabled state: all 6 boxes + all 3 routes + catch-all still <= 27 lines
    let maxed = createPlaygroundStateFromPreset("founder-starter");
    for (const boxId of PLAYGROUND_BOX_IDS) {
      if (!maxed.enabledBoxes.includes(boxId)) {
        maxed = togglePlaygroundBox(maxed, boxId);
      }
    }
    for (const routeId of PLAYGROUND_ROUTE_IDS) {
      if (!maxed.enabledRoutes.includes(routeId)) {
        maxed = togglePlaygroundRoute(maxed, routeId);
      }
    }
    maxed = setPlaygroundCatchAll(maxed, true);
    for (const provider of PLAYGROUND_SPAM_PROVIDERS) {
      for (const threshold of PLAYGROUND_SPAM_THRESHOLDS) {
        for (const strategy of PLAYGROUND_LARGE_FILE_STRATEGIES) {
          for (const storage of PLAYGROUND_STORAGE_PROVIDERS) {
            const mutated = setPlaygroundStorageProvider(
              setPlaygroundLargeFileStrategy(
                setPlaygroundSpamThreshold(
                  setPlaygroundSpamProvider(maxed, provider),
                  threshold
                ),
                strategy
              ),
              storage
            );
            const raw = buildPlaygroundMailConfigObject(mutated);
            const localRes = validatePlaygroundMailConfig(raw);
            const zodRes = validateMailConfig(raw);
            expect(localRes.success).toBe(true);
            expect(zodRes.success).toBe(true);
            expect(localRes.data).toEqual(zodRes.data);
            const ts = formatPlaygroundMailConfigTs(mutated);
            expect(ts.split("\n").length).toBeLessThanOrEqual(27);
            expect(ts).not.toMatch(SECRET_OR_NON_SCHEMA_RE);
          }
        }
      }
    }

    // Toggling off all boxes produces live Invalid state matching @hustlemail/config 1:1
    let emptyBoxes = createPlaygroundStateFromPreset("founder-starter");
    for (const boxId of [...emptyBoxes.enabledBoxes]) {
      emptyBoxes = togglePlaygroundBox(emptyBoxes, boxId);
    }
    expect(emptyBoxes.enabledBoxes).toHaveLength(0);
    const emptyRaw = buildPlaygroundMailConfigObject(emptyBoxes);
    const emptyLocal = validatePlaygroundMailConfig(emptyRaw);
    const emptyZod = validateMailConfig(emptyRaw);
    expect(emptyLocal.success).toBe(false);
    expect(emptyZod.success).toBe(false);
    expect(emptyLocal.issues[0].message).toBe(
      "Either 'boxes' or 'mailboxes' (deprecated) must be provided"
    );
    expect(emptyZod.errors.issues[0].message).toBe(emptyLocal.issues[0].message);
    expect(buildRouteResolutionRows(emptyLocal)).toHaveLength(5);
    expect(formatPlaygroundMailConfigTs(emptyBoxes)).toContain("boxes omitted");

    // Prototype/invalid option mutations are safe no-ops
    const base = createPlaygroundStateFromPreset("founder-starter");
    expect(togglePlaygroundBox(base, "__proto__")).toBe(base);
    expect(togglePlaygroundRoute(base, "constructor")).toBe(base);
    expect(setPlaygroundSpamProvider(base, "invalid")).toBe(base);
    expect(setPlaygroundSpamThreshold(base, Number.NaN)).toBe(base);
    expect(setPlaygroundSpamThreshold(base, 0.99)).toBe(base);
    expect(setPlaygroundLargeFileStrategy(base, "drop")).toBe(base);
    expect(setPlaygroundStorageProvider(base, "gcs")).toBe(base);

    // Allowlist enforcement: untrusted enabledBoxes values cannot leak into catchAll or routes
    const poisonedCatchAllState = {
      ...base,
      enabledBoxes: ["__proto__"],
      catchAllEnabled: true,
    };
    const poisonedCatchAllObj = buildPlaygroundMailConfigObject(poisonedCatchAllState);
    expect(poisonedCatchAllObj.boxes).toBeUndefined();
    expect(poisonedCatchAllObj.catchAll).toBeUndefined();
    expect(formatPlaygroundMailConfigTs(poisonedCatchAllState)).not.toContain("__proto__");

    const poisonedRouteState = {
      ...base,
      enabledBoxes: ["evil-box", "billing"],
      enabledRoutes: ["security"],
      catchAllEnabled: false,
    };
    const poisonedRouteObj = buildPlaygroundMailConfigObject(poisonedRouteState);
    expect(poisonedRouteObj.routes).toEqual({ security: ["billing"] });
    expect(formatPlaygroundMailConfigTs(poisonedRouteState)).not.toContain("evil-box");
  });

  test("validatePlaygroundMailConfig, normalizePlaygroundBox, and resolvePlaygroundRouteRecipients match @hustlemail/config edge cases 1:1", () => {
    const edgeCases = [
      // Valid: empty boxes array (truthy in Zod refine), whitespace domain (min(1) without trim), deprecated mailboxes, unknown keys stripped
      { domain: "example.com", boxes: [] },
      { domain: " ", boxes: ["founder"] },
      { domain: "example.com", mailboxes: ["founder"], extraIgnored: true },
      {
        domain: "example.com",
        boxes: [{ name: "support" }],
        spam: { threshold: 0 },
        attachments: { maxSize: 1024 },
        outbound: {},
        users: [{ email: "dev@example.com", name: "Dev", boxes: ["support"] }],
        catchAll: "support",
      },
      // Invalid cases
      null,
      { domain: "", boxes: ["founder"] },
      { domain: "example.com" },
      { domain: "example.com", boxes: ["founder"], spam: { threshold: 1.5 } },
      { domain: "example.com", boxes: ["founder"], spam: { threshold: -0.1 } },
      { domain: "example.com", boxes: ["founder"], spam: { threshold: Number.NaN } },
      { domain: "example.com", boxes: ["founder"], spam: { provider: "custom" } },
      { domain: "example.com", boxes: ["founder"], attachments: { largeFileStrategy: "drop" } },
      { domain: "example.com", boxes: ["founder"], attachments: { storageProvider: "r2" } },
      { domain: "example.com", boxes: ["founder"], outbound: { provider: "postmark" } },
      { domain: "example.com", boxes: ["founder"], users: [{ email: "not-an-email", name: "Bad" }] },
      { domain: "", spam: { threshold: 2 } },
    ];

    for (const sample of edgeCases) {
      const localRes = validatePlaygroundMailConfig(sample);
      const zodRes = validateMailConfig(sample);
      expect(localRes.success).toBe(zodRes.success);
      if (localRes.success && zodRes.success) {
        expect(localRes.data).toEqual(zodRes.data);
      }
    }

    // Negative zero threshold is accepted and normalized away from -0
    const negZeroRes = validatePlaygroundMailConfig({
      domain: "example.com",
      boxes: ["founder"],
      spam: { threshold: -0 },
    });
    expect(negZeroRes.success).toBe(true);
    expect(Object.is(negZeroRes.data.spam.threshold, -0)).toBe(false);
    expect(negZeroRes.data.spam.threshold).toBe(0);

    // normalizeBox parity
    for (const box of [
      "founder",
      { name: "support", type: "shared" },
      { name: "hello", type: "alias", forwardTo: ["founder"] },
      { name: "team", displayName: "Team", type: "personal" },
    ]) {
      expect(normalizePlaygroundBox(box)).toEqual(normalizeBox(box));
    }

    // getRouteRecipients parity when routes absent even with catchAll set, plus prototype-key safety
    const noRoutesConfig = parseMailConfig({
      domain: "example.com",
      boxes: ["founder"],
      catchAll: "founder",
    });
    expect(resolvePlaygroundRouteRecipients(noRoutesConfig, "unknown")).toEqual(
      getRouteRecipients(noRoutesConfig, "unknown")
    );
    expect(resolvePlaygroundRouteRecipients(noRoutesConfig, "unknown")).toEqual([
      "unknown",
    ]);

    const routedConfig = parseMailConfig({
      domain: "example.com",
      boxes: ["founder", "support"],
      routes: { support: ["founder", "support"], "*": ["founder"] },
    });
    expect(resolvePlaygroundRouteRecipients(routedConfig, "support")).toEqual([
      "founder",
      "support",
    ]);
    expect(resolvePlaygroundRouteRecipients(routedConfig, "other")).toEqual([
      "founder",
    ]);
    // Prototype-key safety: never returns Object.prototype methods
    expect(resolvePlaygroundRouteRecipients(routedConfig, "__proto__")).toEqual([
      "founder",
    ]);
    expect(
      resolvePlaygroundRouteRecipients(routedConfig, "constructor")
    ).toEqual(["founder"]);
    // Empty-string route values match @hustlemail/config truthiness fallback to "*" / [mailbox]
    const emptyStrRouteCfg = parseMailConfig({
      domain: "example.com",
      boxes: ["founder"],
      routes: { support: "", "*": ["founder"] },
    });
    expect(resolvePlaygroundRouteRecipients(emptyStrRouteCfg, "support")).toEqual(
      getRouteRecipients(emptyStrRouteCfg, "support")
    );
    expect(resolvePlaygroundRouteRecipients(emptyStrRouteCfg, "support")).toEqual([
      "founder",
    ]);

    // Prototype mutation defense: JSON.parse('{"__proto__": ["evil"]}') must never mutate routes prototype
    const protoRoutesInput = {
      domain: "example.com",
      boxes: ["founder"],
      routes: JSON.parse('{"__proto__": ["evil"]}'),
    };
    const protoRoutesRes = validatePlaygroundMailConfig(protoRoutesInput);
    expect(protoRoutesRes.success).toBe(true);
    expect(Object.getPrototypeOf(protoRoutesRes.data.routes)).toBe(Object.prototype);
    expect(
      Object.prototype.hasOwnProperty.call(protoRoutesRes.data.routes, "__proto__")
    ).toBe(true);
    expect(protoRoutesRes.data.routes["__proto__"]).toEqual(["evil"]);
  });

  test("pure-client /docs#playground scenario deep-link helpers round-trip presets & overrides, reject HPP/parent-confusion/poisoned arrays, and stay disjoint across all 10 prefixes", () => {
    expect(PLAYGROUND_SHARE_ORIGIN).toBe(SITE_URL);
    expect(PLAYGROUND_CANONICAL_PATH).toBe("/docs");
    expect(PLAYGROUND_ANCHOR_ID).toBe("playground");
    expect(MAX_PLAYGROUND_SEARCH_LENGTH).toBe(512);
    expect(MAX_PLAYGROUND_TOKEN_LENGTH).toBe(64);

    const defaultUrl = buildPlaygroundShareUrl(DEFAULT_PLAYGROUND_STATE);
    expect(defaultUrl).toBe(`${SITE_URL}/docs#${PLAYGROUND_ANCHOR_ID}`);
    expect(buildPlaygroundShareUrl()).toBe(defaultUrl);
    expect(buildPlaygroundShareUrl(null)).toBe(defaultUrl);
    expect(buildPlaygroundShareUrl("not-an-object")).toBe(defaultUrl);
    expect(buildPlaygroundShareUrl(["support-ops-team"])).toBe(defaultUrl);
    // Preset-seeded builder: omitting other fields produces compact preset-only URL
    expect(
      buildPlaygroundShareUrl({ presetId: "multi-brand-portfolio" })
    ).toBe(`${SITE_URL}/docs?pg_preset=multi-brand-portfolio#playground`);
    // Poisoned non-empty arrays & wrong-type scalars fall back to preset defaults (never coerced or echoed)
    expect(
      buildPlaygroundShareUrl({
        presetId: "__proto__",
        enabledBoxes: ["__proto__", "evil", 123],
        enabledRoutes: ["constructor", "evil-route"],
        catchAllEnabled: "false",
        spamProvider: "custom",
        spamThreshold: "0.5",
        largeFileStrategy: "drop",
        storageProvider: "gcs",
      })
    ).toBe(defaultUrl);
    // Intentionally empty enabledBoxes: [] emits pg_boxes=none (live invalid schema state)
    expect(
      buildPlaygroundShareUrl({
        ...DEFAULT_PLAYGROUND_STATE,
        enabledBoxes: [],
      })
    ).toBe(`${SITE_URL}/docs?pg_boxes=none#playground`);
    // Click-order invariance: unordered enabledBoxes/enabledRoutes canonicalize identically
    expect(
      buildPlaygroundShareUrl({
        ...DEFAULT_PLAYGROUND_STATE,
        enabledBoxes: ["hello", "founder", "ops"],
        enabledRoutes: ["security", "support"],
      })
    ).toBe(
      `${SITE_URL}/docs?pg_boxes=founder,ops,hello&pg_routes=support,security#playground`
    );

    // Round-trip all 3 unmodified presets + key single-axis & multi-axis states
    const scenariosToRoundTrip = [
      createPlaygroundStateFromPreset("founder-starter"),
      createPlaygroundStateFromPreset("support-ops-team"),
      createPlaygroundStateFromPreset("multi-brand-portfolio"),
      // Explicit empty boxes (Invalid MailConfigSchema demo) & empty routes
      {
        ...createPlaygroundStateFromPreset("founder-starter"),
        enabledBoxes: [],
        enabledRoutes: [],
      },
      // Preset + explicit single override
      {
        ...createPlaygroundStateFromPreset("support-ops-team"),
        enabledBoxes: ["founder"],
        catchAllEnabled: true,
      },
      // All 6 boxes + all 3 routes + catch-all + spam none + threshold 0.5 + uploadthing
      {
        presetId: "founder-starter",
        enabledBoxes: [...PLAYGROUND_BOX_IDS],
        enabledRoutes: [...PLAYGROUND_ROUTE_IDS],
        catchAllEnabled: true,
        spamProvider: "none",
        spamThreshold: 0.5,
        largeFileStrategy: "store",
        storageProvider: "uploadthing",
      },
      // Multi-brand with relaxed defaults flipped back to bounce/convex/0.7/catchAll=false
      {
        presetId: "multi-brand-portfolio",
        enabledBoxes: ["founder", "security"],
        enabledRoutes: ["security"],
        catchAllEnabled: false,
        spamProvider: "none",
        spamThreshold: 0.7,
        largeFileStrategy: "bounce",
        storageProvider: "convex",
      },
    ];
    for (const scenario of scenariosToRoundTrip) {
      const built = buildPlaygroundShareUrl(scenario);
      expect(built).toMatch(/^[A-Za-z0-9:/?&=.,_-]+#playground$/);
      const u = new URL(built);
      expect(u.origin).toBe(SITE_URL);
      expect(u.pathname).toBe("/docs");
      expect(u.hash).toBe(`#${PLAYGROUND_ANCHOR_ID}`);
      const isDefault =
        scenario.presetId === DEFAULT_PLAYGROUND_STATE.presetId &&
        scenario.catchAllEnabled === DEFAULT_PLAYGROUND_STATE.catchAllEnabled &&
        scenario.spamProvider === DEFAULT_PLAYGROUND_STATE.spamProvider &&
        scenario.spamThreshold === DEFAULT_PLAYGROUND_STATE.spamThreshold &&
        scenario.largeFileStrategy ===
          DEFAULT_PLAYGROUND_STATE.largeFileStrategy &&
        scenario.storageProvider === DEFAULT_PLAYGROUND_STATE.storageProvider &&
        scenario.enabledBoxes.join(",") ===
          DEFAULT_PLAYGROUND_STATE.enabledBoxes.join(",") &&
        scenario.enabledRoutes.join(",") ===
          DEFAULT_PLAYGROUND_STATE.enabledRoutes.join(",");
      if (isDefault) {
        expect(u.search).toBe("");
      } else {
        expect(u.search.startsWith("?pg_")).toBe(true);
      }
      const parsed = parsePlaygroundSearchParams(u.search);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(Object.isFrozen(parsed.enabledBoxes)).toBe(true);
      expect(Object.isFrozen(parsed.enabledRoutes)).toBe(true);
      expect(parsed).toEqual({
        ...scenario,
        hasExplicitParams: !isDefault,
      });
      // Confirm formatPlaygroundMailConfigTs <= 27-line invariant holds on parsed state
      expect(
        formatPlaygroundMailConfigTs(parsed).split("\n").length
      ).toBeLessThanOrEqual(27);
    }

    // Verify all enum axes round-trip cleanly
    for (const spamProvider of PLAYGROUND_SPAM_PROVIDERS) {
      for (const spamThreshold of PLAYGROUND_SPAM_THRESHOLDS) {
        for (const largeFileStrategy of PLAYGROUND_LARGE_FILE_STRATEGIES) {
          for (const storageProvider of PLAYGROUND_STORAGE_PROVIDERS) {
            const state = {
              ...DEFAULT_PLAYGROUND_STATE,
              spamProvider,
              spamThreshold,
              largeFileStrategy,
              storageProvider,
            };
            const u = new URL(buildPlaygroundShareUrl(state));
            const parsed = parsePlaygroundSearchParams(u.search);
            expect({
              presetId: parsed.presetId,
              enabledBoxes: parsed.enabledBoxes,
              enabledRoutes: parsed.enabledRoutes,
              catchAllEnabled: parsed.catchAllEnabled,
              spamProvider: parsed.spamProvider,
              spamThreshold: parsed.spamThreshold,
              largeFileStrategy: parsed.largeFileStrategy,
              storageProvider: parsed.storageProvider,
            }).toEqual(state);
          }
        }
      }
    }

    // Explicit override on non-default preset
    expect(
      parsePlaygroundSearchParams(
        "?pg_preset=support-ops-team&pg_boxes=founder"
      )
    ).toEqual({
      ...createPlaygroundStateFromPreset("support-ops-team"),
      enabledBoxes: ["founder"],
      hasExplicitParams: true,
    });

    // Hostile, HPP (identical & percent-encoded across all 8 keys), control-char (consecutive for stateless regex),
    // parent-param partial-confusion, list malformations, threshold format tricks, prototype & secret queries fail closed
    const hostileQueries = [
      "",
      "?",
      "??pg_spam=none",
      "?pg_spam=none#injected",
      `?pg_preset=${"a".repeat(MAX_PLAYGROUND_SEARCH_LENGTH + 1)}`,
      "?pg_spam=none\n&pg_catchall=1",
      "?pg_spam=none\r&pg_catchall=1",
      "?pg_spam=none%00&pg_catchall=1",
      "?pg_spam=none%0a&pg_catchall=1",
      "?pg_spam=none%0a&pg_storage=s3",
      "?pg_preset=founder-starter&pg_preset=founder-starter",
      "?pg_preset=founder-starter&pg_preset=support-ops-team",
      "?pg_boxes=founder&pg_boxes=support",
      "?pg_routes=support&pg_routes=billing",
      "?pg_catchall=0&pg_catchall=1",
      "?pg_spam=openrouter&pg_spam=none",
      "?pg_threshold=0.5&pg_threshold=0.85",
      "?pg_strategy=bounce&pg_strategy=store",
      "?pg_storage=convex&pg_storage=s3",
      "?pg%5Fpreset=support-ops-team&pg_preset=founder-starter",
      "?pg%5Fboxes=founder&pg_boxes=support",
      "?pg%5Fstorage=s3&pg_storage=convex",
      // Parent-param gating: invalid pg_preset fails closed even with valid overrides
      "?pg_preset=bogus&pg_storage=s3&pg_catchall=1",
      "?pg_preset=__proto__&pg_storage=s3",
      "?pg_preset=&pg_catchall=1",
      // Empty values, duplicate/poisoned/mixed lists & segment overflow
      "?pg_boxes=",
      "?pg_routes=",
      "?pg_boxes=founder,founder",
      "?pg_boxes=founder,evil",
      "?pg_boxes=none,founder",
      "?pg_boxes=,founder",
      "?pg_boxes=founder,",
      "?pg_boxes=founder,,support",
      "?pg_boxes=founder,support,billing,security,ops,hello,extra",
      "?pg_routes=support,support",
      "?pg_routes=none,support",
      "?pg_routes=support,billing,security,extra",
      // Strict scalar charsets
      "?pg_catchall=true",
      "?pg_catchall=yes",
      "?pg_catchall=2",
      "?pg_threshold=0.50",
      "?pg_threshold=.5",
      "?pg_threshold=5e-1",
      "?pg_threshold=+0.5",
      "?pg_threshold=0.99",
      "?pg_spam=custom&pg_strategy=drop&pg_storage=gcs",
      "?pg_boxes=__proto__&pg_routes=constructor&pg_storage=toString&pg_spam=valueOf",
      "?pg_boxes=<script>alert(1)</script>&pg_storage=whsec_fakeSecret123",
    ];
    for (const bad of hostileQueries) {
      const parsed = parsePlaygroundSearchParams(bad);
      expect(Object.isFrozen(parsed)).toBe(true);
      expect(Object.isFrozen(parsed.enabledBoxes)).toBe(true);
      expect(Object.isFrozen(parsed.enabledRoutes)).toBe(true);
      expect(parsed).toEqual({
        ...DEFAULT_PLAYGROUND_STATE,
        hasExplicitParams: false,
      });
      const built = buildPlaygroundShareUrl(parsed);
      expect(built).toBe(defaultUrl);
      expect(built).not.toMatch(/bogus|evil|gcs|whsec_|script|__proto__/i);
    }

    // Invalid non-parent param alongside valid sibling ignores invalid param without echo
    expect(
      parsePlaygroundSearchParams("?pg_storage=gcs&pg_catchall=1")
    ).toEqual({
      ...DEFAULT_PLAYGROUND_STATE,
      catchAllEnabled: true,
      hasExplicitParams: true,
    });

    // Bidirectional 10-way cross-prefix non-collision (estimator, sh_*, cli_*, dlv_*, api_*, sec_*, dns_*, sr_*, pg_*, chk_*)
    const foreignOnlyQuery =
      "?preset=agency-multi-domain&domains=4&mailboxes=30&mode=managed&rate=6&sh_preset=solo&cli_cmd=deploy&dlv_scenario=hard-bounce-suppressed&api_ep=post-api-send&sec_scenario=dkim-fault&dns_provider=route53&sr_scenario=catchall-digest&chk_mode=byo&chk_steps=dns-access";
    expect(parsePlaygroundSearchParams(foreignOnlyQuery)).toEqual({
      ...DEFAULT_PLAYGROUND_STATE,
      hasExplicitParams: false,
    });

    // Mixed native pg_* + duplicate foreign keys across all 9 other prefixes parses pg_* cleanly
    expect(
      parsePlaygroundSearchParams(
        "?preset=solo-founder&preset=growing-team&sh_domains=1&sh_domains=2&cli_tab=command&cli_tab=config&dlv_mode=queued&dlv_mode=direct&api_ep=post-api-send&api_ep=get-api-dns-domain&sec_role=owner&sec_role=readonly&dns_provider=cloudflare&dns_provider=route53&sr_spam=strict&sr_spam=relaxed&chk_mode=pro&chk_mode=byo&pg_preset=support-ops-team&pg_catchall=1&pg_storage=s3"
      )
    ).toEqual({
      ...createPlaygroundStateFromPreset("support-ops-team"),
      catchAllEnabled: true,
      storageProvider: "s3",
      hasExplicitParams: true,
    });

    // Foreign pg_* query must not perturb any of the other 9 parsers
    const pgOnlyQuery =
      "?pg_preset=multi-brand-portfolio&pg_boxes=founder,ops&pg_catchall=0&pg_spam=none&pg_threshold=0.5&pg_strategy=bounce&pg_storage=uploadthing";
    expect(
      parseMailboxEstimatorSearchParams(pgOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(
      parseSelfHostingPlannerSearchParams(pgOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseCliBuilderSearchParams(pgOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseDeliverabilitySearchParams(pgOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseApiBuilderSearchParams(pgOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseSecurityInspectorSearchParams(pgOnlyQuery).hasExplicitParams
    ).toBe(false);
    expect(parseDnsFormatterSearchParams(pgOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(parseSpamRoutingSearchParams(pgOnlyQuery).hasExplicitParams).toBe(
      false
    );
    expect(
      parseDomainReadinessSearchParams(pgOnlyQuery).hasExplicitParams
    ).toBe(false);

    // Reverse 10-way HPP-DoS check: duplicate pg_* keys do not DoS other parsers
    const dupPgPrefix = "pg_preset=founder-starter&pg_preset=support-ops-team&pg_spam=none&pg_spam=openrouter";
    expect(
      parseMailboxEstimatorSearchParams(`?${dupPgPrefix}&preset=growing-team`)
        .hasExplicitParams
    ).toBe(true);
    expect(
      parseDnsFormatterSearchParams(`?${dupPgPrefix}&dns_provider=vercel`)
        .provider
    ).toBe("vercel");
    expect(
      parseSpamRoutingSearchParams(`?${dupPgPrefix}&sr_list=allowlist`)
        .listOverride
    ).toBe("allowlist");
    expect(
      parseDomainReadinessSearchParams(`?${dupPgPrefix}&chk_mode=byo`).mode
    ).toBe("byo");
  });

  test("formatPlaygroundConfigMarkdown outputs deterministic zero-PII Markdown specs across presets, overrides & 0-box invalid states, preserves <=27-line TS, and neutralizes poisoned inputs & shareUrl injection", () => {
    const SECRET_OR_PII_RE =
      /\b(?:re|sk|pk|whsec|ghp|github_pat)_[A-Za-z0-9_-]*|sk-or-|-----BEGIN|\beyJ[A-Za-z0-9_-]{8,}\.|\bapiKey\b|RESEND_API_KEY\s*=/;
    const CONTROL_OR_HTML_RE =
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|<(?:script|img|iframe|svg|a\b|div\b|span\b)/i;

    const testStates = [
      createPlaygroundStateFromPreset("founder-starter"),
      createPlaygroundStateFromPreset("support-ops-team"),
      createPlaygroundStateFromPreset("multi-brand-portfolio"),
      // Invalid 0-box schema state
      {
        ...createPlaygroundStateFromPreset("founder-starter"),
        enabledBoxes: [],
        enabledRoutes: [],
      },
      // Spam disabled + custom routes/catch-all + uploadthing
      {
        presetId: "support-ops-team",
        enabledBoxes: ["founder", "security", "ops"],
        enabledRoutes: ["security"],
        catchAllEnabled: true,
        spamProvider: "none",
        spamThreshold: 0.5,
        largeFileStrategy: "byo",
        storageProvider: "uploadthing",
      },
      // All boxes + no explicit routes
      {
        presetId: "founder-starter",
        enabledBoxes: [...PLAYGROUND_BOX_IDS],
        enabledRoutes: [],
        catchAllEnabled: false,
        spamProvider: "openrouter",
        spamThreshold: 0.85,
        largeFileStrategy: "store",
        storageProvider: "s3",
      },
    ];

    for (const state of testStates) {
      const md = formatPlaygroundConfigMarkdown(state);
      expect(formatPlaygroundConfigMarkdown(state)).toBe(md);

      // Exact 1 fenced ts block (2 triple-backtick delimiters — zero fence breakout)
      expect((md.match(/```/g) ?? []).length).toBe(2);
      expect(CONTROL_OR_HTML_RE.test(md)).toBe(false);
      expect(SECRET_OR_PII_RE.test(md)).toBe(false);

      // Strictly reuses formatPlaygroundMailConfigTs (<= 27 lines preserved)
      const tsSnippet = formatPlaygroundMailConfigTs(state);
      expect(tsSnippet.split("\n").length).toBeLessThanOrEqual(27);
      expect(md).toContain(`\`\`\`ts\n${tsSnippet}\n\`\`\``);
      expect(md).toContain(`domain: "${PLAYGROUND_DOMAIN}"`);

      // Bare canonical reopen URL matches buildPlaygroundShareUrl verbatim (no <...>)
      const expectedUrl = buildPlaygroundShareUrl(state);
      expect(md).toContain(`- **Reopen in Playground:** ${expectedUrl}`);
      expect(md).not.toContain(`<${expectedUrl}>`);

      // Live route-probe resolution table parity with buildRouteResolutionRows
      const validation = validatePlaygroundMailConfig(
        buildPlaygroundMailConfigObject(state)
      );
      const rows = buildRouteResolutionRows(validation);
      expect(rows).toHaveLength(5);
      for (const row of rows) {
        expect(md).toContain(
          `| \`${row.address}\` | ${row.recipientsLabel} | \`${row.matchType}\` |`
        );
      }

      if (state.enabledBoxes.length === 0) {
        expect(validation.success).toBe(false);
        expect(md).toContain("Invalid — Either 'boxes' or 'mailboxes'");
        expect(md).not.toContain("Valid — passes");
      } else {
        expect(validation.success).toBe(true);
        expect(md).toContain(
          `Valid — passes \`@hustlemail/config\` \`MailConfigSchema\``
        );
      }

      if (state.spamProvider === "none") {
        expect(md).toContain("`none` (AI scoring disabled;");
      } else {
        expect(md).toContain("`openrouter`");
      }

      // Published pricing parity strictly from lib/pricing-tiers.ts (only $0, $8, $80)
      expect(md).toContain("$0/mo — forever");
      expect(md).toContain("$8/month");
      expect(md).toContain("$80/domain/month");
      expect(md).toContain("Free (OSS)");
      expect(md).toContain(OUTBOUND_DELIVERY_NOTE_SHORT);
      for (const lit of md.match(/(?<!\\)\$\d[\d,.]*/g) ?? []) {
        expect(["$0", "$8", "$80"]).toContain(lit);
      }
    }

    // Untrusted shareUrl injection & prototype/null inputs fail closed cleanly
    const targetState = createPlaygroundStateFromPreset("multi-brand-portfolio");
    const baseline = formatPlaygroundConfigMarkdown(targetState);
    const adversarialUrls = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "https://evil.example/docs?email=victim@corp.com#playground",
      "https://mail.hustlelaunch.com/docs#playground\r\n<img src=x onerror=alert(1)>",
      "https://mail.hustlelaunch.com/docs#playground\n```\nEVIL",
    ];
    for (const evilUrl of adversarialUrls) {
      expect(formatPlaygroundConfigMarkdown(targetState, evilUrl)).toBe(
        baseline
      );
    }

    const defaultMd = formatPlaygroundConfigMarkdown(DEFAULT_PLAYGROUND_STATE);
    expect(formatPlaygroundConfigMarkdown()).toBe(defaultMd);
    expect(formatPlaygroundConfigMarkdown(null)).toBe(defaultMd);
    expect(formatPlaygroundConfigMarkdown("not-an-object")).toBe(defaultMd);
    expect(formatPlaygroundConfigMarkdown(["founder-starter"])).toBe(defaultMd);
    const nullProtoState = Object.assign(Object.create(null), {
      presetId: "__proto__",
      enabledBoxes: ["__proto__", "evil", 123],
      enabledRoutes: "not-an-array",
      catchAllEnabled: "true",
      spamProvider: "evil",
      spamThreshold: "0.5",
      largeFileStrategy: "drop",
      storageProvider: "gcs",
    });
    expect(normalizePlaygroundState(nullProtoState)).toEqual(
      createPlaygroundStateFromPreset("founder-starter")
    );
    expect(formatPlaygroundConfigMarkdown(nullProtoState)).toBe(defaultMd);
  });

  test("playground and /docs runtime files enforce strict zero-PII, zero-network, zero-storage, zero-injection, and Vercel Root Directory isolation", () => {
    const files = [
      "lib/mail-config-playground.ts",
      "lib/docs-content.ts",
      "components/marketing/mail-config-playground.tsx",
      "app/docs/page.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/\bfetch\s*\(/);
      expect(codeOnly).not.toMatch(/\bXMLHttpRequest\b/);
      expect(codeOnly).not.toMatch(/\bWebSocket\b/);
      expect(codeOnly).not.toMatch(/\bEventSource\b/);
      expect(codeOnly).not.toMatch(/\bsendBeacon\b/);
      expect(codeOnly).not.toMatch(/\blocalStorage\b/);
      expect(codeOnly).not.toMatch(/\bsessionStorage\b/);
      expect(codeOnly).not.toMatch(/\bindexedDB\b/);
      expect(codeOnly).not.toMatch(/\bcaches\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.cookie\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.write\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.location\b/);
      expect(codeOnly).not.toMatch(/\binnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bdangerouslySetInnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bexecCommand\b/);
      expect(codeOnly).not.toMatch(/\beval\s*\(/);
      expect(codeOnly).not.toMatch(/\bnew\s+Function\b/);
      expect(codeOnly).not.toMatch(/\blocation\.(?:hash|href)\b/);
      expect(codeOnly).not.toMatch(/\bwindow\.history\b/);
      expect(codeOnly).not.toMatch(/\buseSearchParams\b/);
      expect(codeOnly).not.toMatch(/\b(?:pushState|replaceState)\b/);
      expect(codeOnly).not.toMatch(/<form\b/i);
      expect(codeOnly).not.toMatch(/<select\b/i);
      expect(codeOnly).not.toMatch(/\bcontentEditable\b/i);
      expect(codeOnly).not.toMatch(
        /type\s*=\s*["'](?:email|url|search|tel|password)["']/
      );
      expect(codeOnly).not.toMatch(/from\s*["']next\/link["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/navigation["']/);
      expect(codeOnly).not.toMatch(/from\s*["']next\/headers["']/);
      expect(codeOnly).not.toMatch(/from\s*["']node:/);
      expect(codeOnly).not.toMatch(/^\s*(?:import|export)\s+.*["']@clerk\//m);
      expect(codeOnly).not.toMatch(/^\s*(?:import|export)\s+.*["']convex\//m);
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']@hustlemail\/config["']/m
      );
      expect(codeOnly).not.toMatch(
        /^\s*(?:import|export)\s+.*["']\.\.\/\.\.\/packages\//m
      );

      if (rel === "lib/mail-config-playground.ts") {
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
        expect(codeOnly).not.toMatch(
          /\bDate\.now\b|\bnew\s+Date\b|\bMath\.random\b|\bcrypto\./
        );
      } else if (rel === "components/marketing/mail-config-playground.tsx") {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).toContain("window.location.search");
        expect(codeOnly).not.toMatch(/window\.location\.(?!search\b)/);
        expect(codeOnly).not.toMatch(/window\.location\s*\[/);
        expect(codeOnly).not.toMatch(/window\.location(?:\.search)?\s*=/);
        expect(codeOnly).toContain("onBlur={handleLinkFallbackBlur}");
        expect(codeOnly).toContain("onMouseDown={handleLinkFallbackMouseDown}");
        expect(codeOnly).toContain("onBlur={handleMarkdownFallbackBlur}");
        expect(codeOnly).toContain(
          "onMouseDown={handleMarkdownFallbackMouseDown}"
        );
        expect(codeOnly).toContain("onKeyDown={handleMarkdownFallbackKeyDown}");
        expect(codeOnly).toContain("e.currentTarget.contains(nextFocused)");
        expect(codeOnly).toContain("document.hasFocus()");
        expect(codeOnly).toContain('aria-live="polite"');
        expect(codeOnly).toContain('aria-atomic="true"');
        expect(codeOnly).toContain("playground-copy-link");
        expect(codeOnly).toContain("playground-copy-markdown");
        expect(codeOnly).toContain("playground-link-fallback-input");
        expect(codeOnly).toContain("playground-markdown-fallback-textarea");
        expect(codeOnly).toContain("copyResetTimerRef");
        expect(codeOnly).toContain("linkCopyTimerRef");
        expect(codeOnly).toContain("markdownCopyTimerRef");

        const inputTags = extractJsxSelfClosingTags(codeOnly, "input");
        expect(inputTags).toHaveLength(1);
        expect(inputTags[0]).toMatch(/\btype\s*=\s*["']text["']/);
        expect(inputTags[0]).toMatch(/\breadOnly\b/);
        expect(inputTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(inputTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );

        const textareaTags = extractJsxSelfClosingTags(codeOnly, "textarea");
        expect(textareaTags).toHaveLength(1);
        expect(codeOnly).not.toMatch(/<\/textarea>/i);
        expect(textareaTags[0]).toMatch(/\bvalue=\{/);
        expect(textareaTags[0]).toMatch(/\breadOnly\b/);
        expect(textareaTags[0]).toMatch(/\bspellCheck=\{false\}/);
        expect(textareaTags[0]).not.toMatch(
          /\b(?:onChange|onInput|defaultValue)\s*=/
        );
      } else {
        expect(codeOnly).not.toMatch(/\bURLSearchParams\b/);
        expect(codeOnly).not.toMatch(/window\.location|\blocation\.search\b/);
        expect(codeOnly).not.toMatch(/<input\b|<textarea\b/i);
      }
    }

    // /docs page derives pricing comparison directly from PRICING_TIERS
    const docsPageSrc = readFileSync(join(WEB_ROOT, "app/docs/page.tsx"), "utf8");
    expect(docsPageSrc).toContain('from "@/lib/pricing-tiers"');
    expect(docsPageSrc).toContain("PRICING_TIERS.map");

    // All exported CTA & anchor objects satisfy link hygiene
    for (const cta of [
      ...DOCS_HERO_CTAS,
      ...DOCS_BOTTOM_PRIMARY_CTAS,
      ...DOCS_BOTTOM_SECONDARY_LINKS,
      ...PLAYGROUND_CTAS,
    ]) {
      expect(isSafeHref(cta.href)).toBe(true);
      expect(cta.external).toBe(cta.href.startsWith("https://"));
    }
    for (const anchor of DOCS_ANCHOR_LINKS) {
      expect(isSafeHref(anchor.href)).toBe(true);
      expect(anchor.href.startsWith("#")).toBe(true);
    }
  });
});

describe("10/10 Interactive Markdown Tools Discovery Hub (anchor parity, static isolation & zero-PII)", () => {
  test("catalog lists all 10 verified tools with frozen immutability, live page/component anchor parity, and exact Markdown action labels", () => {
    expect(INTERACTIVE_TOOLS_HUB_ANCHOR_ID).toBe("interactive-tools");
    expect(Object.isFrozen(INTERACTIVE_MARKDOWN_TOOLS)).toBe(true);
    expect(INTERACTIVE_MARKDOWN_TOOLS).toHaveLength(10);

    const seenIds = new Set();
    const seenPaths = new Set();
    const seenHrefs = new Set();

    const expectedTargets = [
      {
        path: "/pricing",
        anchorId: "estimator",
        pageFile: "app/pricing/page.tsx",
        pageAnchorPattern: /<MailboxEstimator\b[^>]*\bid="estimator"/,
        componentFile: "components/marketing/mailbox-estimator.tsx",
        markdownActionLabel: "Copy estimate (.md)",
        constantAnchor: new URL(
          buildMailboxEstimatorShareUrl(DEFAULT_ESTIMATOR_STATE, "/pricing")
        ).hash.slice(1),
      },
      {
        path: "/demo",
        anchorId: READINESS_ANCHOR_ID,
        pageFile: "app/demo/page.tsx",
        pageAnchorPattern: /<DomainReadinessChecklist\b[^>]*\bid="dns-checklist"/,
        componentFile: "components/marketing/domain-readiness-checklist.tsx",
        markdownActionLabel: "Copy Markdown checklist",
        constantAnchor: READINESS_ANCHOR_ID,
      },
      {
        path: "/docs",
        anchorId: PLAYGROUND_ANCHOR_ID,
        pageFile: "app/docs/page.tsx",
        pageAnchorPattern: /<MailConfigPlayground\b[^>]*\bid="playground"/,
        componentFile: "components/marketing/mail-config-playground.tsx",
        markdownActionLabel: "Copy Markdown spec",
        constantAnchor: PLAYGROUND_ANCHOR_ID,
      },
      {
        path: "/docs/dns",
        anchorId: DNS_FORMATTER_ANCHOR_ID,
        pageFile: "app/docs/dns/page.tsx",
        pageAnchorPattern: /<DnsRecordFormatter\b[^>]*\bid="formatter"/,
        componentFile: "components/marketing/dns-record-formatter.tsx",
        markdownActionLabel: "Copy Markdown spec",
        constantAnchor: DNS_FORMATTER_ANCHOR_ID,
      },
      {
        path: "/docs/spam-and-routing",
        anchorId: SPAM_ROUTING_SIMULATOR_ANCHOR_ID,
        pageFile: "app/docs/spam-and-routing/page.tsx",
        pageAnchorPattern: /<RoutingSpamSimulator\b[^>]*\bid="simulator"/,
        componentFile: "components/marketing/routing-spam-simulator.tsx",
        markdownActionLabel: "Copy Markdown trace",
        constantAnchor: SPAM_ROUTING_SIMULATOR_ANCHOR_ID,
      },
      {
        path: "/docs/deliverability",
        anchorId: DELIVERABILITY_SIMULATOR_ANCHOR_ID,
        pageFile: "app/docs/deliverability/page.tsx",
        pageAnchorPattern:
          /<OutboundDeliverabilitySimulator\b[\s\S]*?\bid=\{DELIVERABILITY_SIMULATOR_ANCHOR_ID\}/,
        componentFile:
          "components/marketing/outbound-deliverability-simulator.tsx",
        markdownActionLabel: "Copy Markdown trace",
        constantAnchor: DELIVERABILITY_SIMULATOR_ANCHOR_ID,
      },
      {
        path: "/docs/security",
        anchorId: SECURITY_INSPECTOR_ANCHOR_ID,
        pageFile: "app/docs/security/page.tsx",
        pageAnchorPattern:
          /<SecurityArchitectureInspector\b[\s\S]*?\bid=\{SECURITY_INSPECTOR_ANCHOR_ID\}/,
        componentFile:
          "components/marketing/security-architecture-inspector.tsx",
        markdownActionLabel: "Copy Markdown brief",
        constantAnchor: SECURITY_INSPECTOR_ANCHOR_ID,
      },
      {
        path: "/docs/self-hosting",
        anchorId: SELF_HOSTING_PLANNER_ANCHOR_ID,
        pageFile: "app/docs/self-hosting/page.tsx",
        pageAnchorPattern:
          /<SelfHostingReadinessPlanner\b[\s\S]*?\bid=\{SELF_HOSTING_PLANNER_ANCHOR_ID\}/,
        componentFile:
          "components/marketing/self-hosting-readiness-planner.tsx",
        markdownActionLabel: "Copy Markdown",
        constantAnchor: SELF_HOSTING_PLANNER_ANCHOR_ID,
      },
      {
        path: "/docs/api",
        anchorId: API_DOCS_BUILDER_ANCHOR_ID,
        pageFile: "app/docs/api/page.tsx",
        pageAnchorPattern:
          /<ApiWebhookReferenceBuilder\b[\s\S]*?\bid=\{API_DOCS_BUILDER_ANCHOR_ID\}/,
        componentFile:
          "components/marketing/api-webhook-reference-builder.tsx",
        markdownActionLabel: "Copy Markdown",
        constantAnchor: API_DOCS_BUILDER_ANCHOR_ID,
      },
      {
        path: "/docs/cli",
        anchorId: CLI_DOCS_BUILDER_ANCHOR_ID,
        pageFile: "app/docs/cli/page.tsx",
        pageAnchorPattern:
          /<CliCommandBuilder\b[\s\S]*?\bid=\{CLI_DOCS_BUILDER_ANCHOR_ID\}/,
        componentFile: "components/marketing/cli-command-builder.tsx",
        markdownActionLabel: "Copy Markdown",
        constantAnchor: CLI_DOCS_BUILDER_ANCHOR_ID,
      },
    ];

    expect(expectedTargets).toHaveLength(10);

    INTERACTIVE_MARKDOWN_TOOLS.forEach((tool, idx) => {
      const target = expectedTargets[idx];
      expect(Object.isFrozen(tool)).toBe(true);
      expect(tool.indexLabel).toBe(String(idx + 1).padStart(2, "0"));
      expect(tool.path).toBe(target.path);
      expect(tool.anchorId).toBe(target.anchorId);
      expect(tool.anchorId).toBe(target.constantAnchor);
      expect(tool.href).toBe(`${target.path}#${target.anchorId}`);
      expect(tool.markdownActionLabel).toBe(target.markdownActionLabel);
      expect(isSafeHref(tool.href)).toBe(true);
      expect(
        unstable_doesMiddlewareMatch({ config: proxyConfig, url: tool.path })
      ).toBe(false);

      expect(seenIds.has(tool.id)).toBe(false);
      expect(seenPaths.has(tool.path)).toBe(false);
      expect(seenHrefs.has(tool.href)).toBe(false);
      seenIds.add(tool.id);
      seenPaths.add(tool.path);
      seenHrefs.add(tool.href);

      const pageSrc = readFileSync(join(WEB_ROOT, target.pageFile), "utf8");
      expect(pageSrc).toMatch(target.pageAnchorPattern);

      const compSrc = readFileSync(
        join(WEB_ROOT, target.componentFile),
        "utf8"
      );
      expect(compSrc).toMatch(/\bid=\{id\}/);
      expect(compSrc).toContain(target.markdownActionLabel);
    });

    // Verify tier price parity in #1 Cost Estimator and #8 Self-Hosting summaries
    const freeTier = getPricingTier("free");
    const proTier = getPricingTier("pro");
    const managedTier = getPricingTier("managed");
    expect(INTERACTIVE_MARKDOWN_TOOLS[0].summary).toContain(freeTier.price);
    expect(INTERACTIVE_MARKDOWN_TOOLS[0].summary).toContain(proTier.price);
    expect(INTERACTIVE_MARKDOWN_TOOLS[0].summary).toContain(managedTier.price);
    expect(INTERACTIVE_MARKDOWN_TOOLS[7].summary).toContain(proTier.price);
  });

  test("hub modules enforce pure Server Component isolation, zero forbidden imports, zero static dollar literals, and clean mounting on /docs, /compare & /use-cases", () => {
    const FORBIDDEN_HUB_IMPORTS = [
      "@clerk/",
      "convex/",
      "@hustlemail/config",
      "../../packages/",
      "../../convex/",
      "@/lib/domains",
      "@/lib/api/",
      "@/lib/billing",
      "@/lib/pro-gate",
      "@/lib/sent-receipt",
      "@/lib/resend-transition",
      "next/link",
      "next/headers",
    ];

    for (const rel of [
      "lib/interactive-tools-catalog.ts",
      "components/marketing/interactive-tools-hub.tsx",
      "app/page.tsx",
      "app/pricing/page.tsx",
      "app/docs/page.tsx",
      "app/compare/page.tsx",
      "app/use-cases/page.tsx",
      "components/marketing/acquisition-article.tsx",
    ]) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/["']use client["']/);
      expect(codeOnly).not.toMatch(
        /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|history\.(?:pushState|replaceState))\b/
      );
      expect(codeOnly).not.toMatch(/<input\b|<textarea\b|<form\b/i);
      // Zero static dollar literals anywhere (including JSDoc comments)
      expect(src).not.toMatch(/\$\d/);
      expect(src).not.toMatch(/michael/i);

      const transpiler = new Bun.Transpiler({
        loader: rel.endsWith(".tsx") ? "tsx" : "ts",
      });
      const imports = transpiler.scanImports(src).map((imp) => imp.path);
      for (const spec of imports) {
        for (const forbidden of FORBIDDEN_HUB_IMPORTS) {
          expect(spec.startsWith(forbidden) || spec === forbidden).toBe(false);
        }
      }
    }

    const hubSrc = readFileSync(
      join(WEB_ROOT, "components/marketing/interactive-tools-hub.tsx"),
      "utf8"
    );
    expect(hubSrc).toContain(
      'readonly currentPath?: "/docs" | "/compare" | "/use-cases";'
    );

    const docsSrc = readFileSync(join(WEB_ROOT, "app/docs/page.tsx"), "utf8");
    const compareSrc = readFileSync(
      join(WEB_ROOT, "app/compare/page.tsx"),
      "utf8"
    );
    const useCasesSrc = readFileSync(
      join(WEB_ROOT, "app/use-cases/page.tsx"),
      "utf8"
    );
    expect(docsPageRoute.dynamic).toBe("force-static");
    expect(compareHubRoute.dynamic).toBe("force-static");
    expect(useCasesHubRoute.dynamic).toBe("force-static");
    expect(docsSrc).toContain("<InteractiveToolsHub");
    expect(docsSrc).toContain('id="interactive-tools"');
    expect(docsSrc).toContain('currentPath="/docs"');
    expect(compareSrc).toContain("<InteractiveToolsHub");
    expect(compareSrc).toContain('id="interactive-tools"');
    expect(compareSrc).toContain('currentPath="/compare"');
    expect(useCasesSrc).toContain("<InteractiveToolsHub");
    expect(useCasesSrc).toContain('id="interactive-tools"');
    expect(useCasesSrc).toContain(
      'headingId="use-cases-interactive-tools-heading"'
    );
    expect(useCasesSrc).toContain('currentPath="/use-cases"');

    // Per-element WCAG 1.4.11 CTA border contrast, tap-target, focus-visible & overflow checks on /use-cases
    const useCasesAnchors = [...useCasesSrc.matchAll(/<a\b([\s\S]*?)>([\s\S]*?)<\/a>/g)];
    const findUseCaseAnchor = (needle) =>
      useCasesAnchors.find((m) => m[0].includes(needle));

    const homeBreadcrumbAnchor = findUseCaseAnchor('href="/"');
    expect(homeBreadcrumbAnchor).toBeDefined();
    expect(homeBreadcrumbAnchor[1]).toContain("min-h-[44px]");
    expect(homeBreadcrumbAnchor[1]).toContain("min-w-[44px]");
    expect(homeBreadcrumbAnchor[1]).toContain("focus-visible:outline-2");

    const compareModelsAnchor = findUseCaseAnchor('href="/compare"');
    expect(compareModelsAnchor).toBeDefined();
    expect(compareModelsAnchor[1]).toContain("border-zinc-500");
    expect(compareModelsAnchor[1]).toContain("min-h-[48px]");
    expect(compareModelsAnchor[1]).toContain("focus-visible:outline-2");

    const playbookCardAnchor = findUseCaseAnchor("href={`/use-cases/${page.slug}`}");
    expect(playbookCardAnchor).toBeDefined();
    expect(playbookCardAnchor[1]).toContain("border-zinc-500");
    expect(playbookCardAnchor[1]).toContain("hover:border-accent-400/70");
    expect(playbookCardAnchor[1]).toContain("min-h-[44px]");
    expect(playbookCardAnchor[1]).toContain("min-w-0");
    expect(playbookCardAnchor[1]).toContain("focus-visible:outline-2");

    const startFreeAnchor = findUseCaseAnchor("href={FREE_SIGNUP_HREF}");
    expect(startFreeAnchor).toBeDefined();
    expect(startFreeAnchor[1]).toContain("border-zinc-500");
    expect(startFreeAnchor[1]).toContain("min-h-[48px]");
    expect(startFreeAnchor[1]).toContain("focus-visible:outline-2");

    const startProAnchor = findUseCaseAnchor("href={PRO_SIGNUP_HREF}");
    expect(startProAnchor).toBeDefined();
    expect(startProAnchor[1]).toContain("min-h-[48px]");
    expect(startProAnchor[1]).toContain("focus-visible:outline-2");

    // Verify zero duplicate static id/headingId props on /use-cases/page.tsx
    const staticIds = [
      ...useCasesSrc.matchAll(/\b(?:id|headingId)="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(staticIds.length).toBeGreaterThanOrEqual(6);
    expect(new Set(staticIds).size).toBe(staticIds.length);

    // Render InteractiveToolsHub (currentPath="/use-cases") & full UseCasesHubPage to verify DOM ID uniqueness & tool link state
    const hubHtml = renderToStaticMarkup(
      createElement(InteractiveToolsHub, {
        id: "interactive-tools",
        headingId: "use-cases-interactive-tools-heading",
        currentPath: "/use-cases",
      })
    );
    expect(hubHtml.match(/Open tool/g) ?? []).toHaveLength(10);
    expect(hubHtml).not.toContain("On this page");
    expect(hubHtml).not.toContain("Jump up");

    const useCasesHtml = renderToStaticMarkup(
      createElement(useCasesHubRoute.default)
    );
    const renderedIds = [...useCasesHtml.matchAll(/\bid="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(renderedIds).toContain("interactive-tools");
    expect(renderedIds).toContain("use-cases-interactive-tools-heading");
    expect(new Set(renderedIds).size).toBe(renderedIds.length);
    expect(useCasesHtml).toContain("Start Pro ($8/mo)");
    expect(useCasesHtml).toContain(
      "Free Forever ($0 BYO keys), Pro ($8/month for 1 managed domain), and Managed ($80/domain/month)."
    );

    // Per-element WCAG 1.4.11 CTA border contrast, tap-target, focus-visible, getPricingTier() & SSR DOM-ID checks on /compare
    expect(compareSrc).toContain("getPricingTier");
    const compareAnchors = [
      ...compareSrc.matchAll(/<a\b([\s\S]*?)>([\s\S]*?)<\/a>/g),
    ];
    const findCompareAnchor = (needle) =>
      compareAnchors.find((m) => m[0].includes(needle));

    const compareHomeAnchor = findCompareAnchor('href="/"');
    expect(compareHomeAnchor).toBeDefined();
    expect(compareHomeAnchor[1]).toContain("min-h-[44px]");
    expect(compareHomeAnchor[1]).toContain("min-w-[44px]");
    expect(compareHomeAnchor[1]).toContain("focus-visible:outline-2");

    const compareHeroPrimary = findCompareAnchor('href="/pricing#estimator"');
    expect(compareHeroPrimary).toBeDefined();
    expect(compareHeroPrimary[1]).toContain("min-h-[48px]");
    expect(compareHeroPrimary[1]).toContain("focus-visible:outline-2");

    const compareHeroSecondary = findCompareAnchor('href="/use-cases"');
    expect(compareHeroSecondary).toBeDefined();
    expect(compareHeroSecondary[1]).toContain("border-zinc-500");
    expect(compareHeroSecondary[1]).toContain("min-h-[48px]");
    expect(compareHeroSecondary[1]).toContain("focus-visible:outline-2");

    const compareCardAnchor = findCompareAnchor(
      "href={`/compare/${page.slug}`}"
    );
    expect(compareCardAnchor).toBeDefined();
    expect(compareCardAnchor[1]).toContain("border-zinc-500");
    expect(compareCardAnchor[1]).toContain("hover:border-accent-400/70");
    expect(compareCardAnchor[1]).toContain("min-h-[44px]");
    expect(compareCardAnchor[1]).toContain("min-w-0");
    expect(compareCardAnchor[1]).toContain("focus-visible:outline-2");

    const compareStartProAnchor = findCompareAnchor("href={PRO_SIGNUP_HREF}");
    expect(compareStartProAnchor).toBeDefined();
    expect(compareStartProAnchor[1]).toContain("min-h-[48px]");
    expect(compareStartProAnchor[1]).toContain("focus-visible:outline-2");

    const compareStartFreeAnchor = findCompareAnchor("href={FREE_SIGNUP_HREF}");
    expect(compareStartFreeAnchor).toBeDefined();
    expect(compareStartFreeAnchor[1]).toContain("border-zinc-500");
    expect(compareStartFreeAnchor[1]).toContain("min-h-[48px]");
    expect(compareStartFreeAnchor[1]).toContain("focus-visible:outline-2");

    const compareStaticIds = [
      ...compareSrc.matchAll(/\b(?:id|headingId)="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(compareStaticIds.length).toBeGreaterThanOrEqual(6);
    expect(new Set(compareStaticIds).size).toBe(compareStaticIds.length);

    const compareHtml = renderToStaticMarkup(
      createElement(compareHubRoute.default)
    );
    const compareRenderedIds = [
      ...compareHtml.matchAll(/\bid="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(compareRenderedIds).toContain("interactive-tools");
    expect(compareRenderedIds).toContain("compare-interactive-tools-heading");
    expect(new Set(compareRenderedIds).size).toBe(compareRenderedIds.length);
    expect(compareHtml).toContain("Start with $0 BYO keys or $8/month Pro");
    expect(compareHtml).toContain("Start Pro ($8/mo)");
    expect(compareHtml).toContain("Start Free Forever");

    // Per-element WCAG 1.4.11, focus-visible, keyboard scrollable regions, getPricingTier() & SSR DOM-ID checks on AcquisitionArticle
    const articleSrc = readFileSync(
      join(WEB_ROOT, "components/marketing/acquisition-article.tsx"),
      "utf8"
    );
    expect(articleSrc).toContain("getPricingTier");
    expect(articleSrc).not.toContain("overflow-hidden");

    const articleCodeOnly = articleSrc
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    const articleAnchors = [
      ...articleCodeOnly.matchAll(/<a\b([\s\S]*?)>([\s\S]*?)<\/a>/g),
    ];
    const findArticleAnchor = (needle) =>
      articleAnchors.find((m) => m[0].includes(needle));

    const articleHomeCrumb = findArticleAnchor('href="/"');
    expect(articleHomeCrumb).toBeDefined();
    expect(articleHomeCrumb[1]).toContain("min-h-[44px]");
    expect(articleHomeCrumb[1]).toContain("min-w-[44px]");
    expect(articleHomeCrumb[1]).toContain("focus-visible:outline-2");

    const articleHubCrumb = findArticleAnchor("href={hubPath}");
    expect(articleHubCrumb).toBeDefined();
    expect(articleHubCrumb[1]).toContain("min-h-[44px]");
    expect(articleHubCrumb[1]).toContain("min-w-[44px]");
    expect(articleHubCrumb[1]).toContain("focus-visible:outline-2");

    const articlePrimaryCta = findArticleAnchor("href={page.primaryCta.href}");
    expect(articlePrimaryCta).toBeDefined();
    expect(articlePrimaryCta[1]).toContain("min-h-[48px]");
    expect(articlePrimaryCta[1]).toContain("focus-visible:outline-2");

    const articleSecondaryCta = findArticleAnchor(
      "href={page.secondaryCta.href}"
    );
    expect(articleSecondaryCta).toBeDefined();
    expect(articleSecondaryCta[1]).toContain("border-zinc-500");
    expect(articleSecondaryCta[1]).toContain("min-h-[48px]");
    expect(articleSecondaryCta[1]).toContain("focus-visible:outline-2");

    const articleRelatedCard = findArticleAnchor("href={link.href}");
    expect(articleRelatedCard).toBeDefined();
    expect(articleRelatedCard[1]).toContain("border-zinc-500");
    expect(articleRelatedCard[1]).toContain("hover:border-accent-400/70");
    expect(articleRelatedCard[1]).toContain("min-h-[44px]");
    expect(articleRelatedCard[1]).toContain("min-w-0");
    expect(articleRelatedCard[1]).toContain("focus-visible:outline-2");

    const articleBottomPro = findArticleAnchor("href={PRO_SIGNUP_HREF}");
    expect(articleBottomPro).toBeDefined();
    expect(articleBottomPro[1]).toContain("min-h-[48px]");
    expect(articleBottomPro[1]).toContain("focus-visible:outline-2");

    const articleBottomFree = findArticleAnchor("href={FREE_SIGNUP_HREF}");
    expect(articleBottomFree).toBeDefined();
    expect(articleBottomFree[1]).toContain("border-zinc-500");
    expect(articleBottomFree[1]).toContain("min-h-[48px]");
    expect(articleBottomFree[1]).toContain("focus-visible:outline-2");

    const scrollableRegions = [
      ...articleSrc.matchAll(/<div\b([^>]*role="region"[^>]*tabIndex=\{0\}[^>]*)>/g),
    ];
    expect(scrollableRegions).toHaveLength(2);
    for (const regionMatch of scrollableRegions) {
      expect(regionMatch[1]).toContain("border-zinc-500");
      expect(regionMatch[1]).toContain("focus-visible:outline-2");
      expect(regionMatch[1]).toContain("focus-visible:outline-offset-2");
      expect(regionMatch[1]).toContain("focus-visible:outline-accent-400");
    }

    for (const renderedPage of [
      getComparePage("hustlemail-vs-postmark-inbound"),
      getComparePage("hustlemail-vs-sendgrid-inbound-parse"),
      getComparePage("hustlemail-vs-aws-ses-inbound"),
      getComparePage("hustlemail-vs-amazon-workmail"),
      getComparePage("hustlemail-vs-rackspace-email"),
      getComparePage("hustlemail-vs-namecheap-private-email"),
      getComparePage("hustlemail-vs-titan-email"),
      getComparePage("hustlemail-vs-ionos-mail"),
      getUseCasePage("b2b-sales-and-partner-inbox-ops"),
      getUseCasePage("recruiting-and-hiring-inbox-ops"),
      getUseCasePage("legal-and-finance-ops-inbox-routing"),
      getUseCasePage("property-management-and-real-estate-team-inboxes"),
      getUseCasePage("logistics-and-supply-chain-ops-inboxes"),
      getUseCasePage("nonprofit-and-community-org-domain-inboxes"),
      getUseCasePage("events-and-hospitality-venue-inboxes"),
      getUseCasePage("education-and-training-academy-domain-inboxes"),
    ]) {
      const articleHtml = renderToStaticMarkup(
        createElement(AcquisitionArticle, { page: renderedPage })
      );
      const articleRenderedIds = [
        ...articleHtml.matchAll(/\bid="([^"]+)"/g),
      ].map((m) => m[1]);
      expect(articleRenderedIds).toContain("main-content");
      expect(articleRenderedIds).toContain("comparison-heading");
      expect(articleRenderedIds).toContain("code-heading");
      expect(articleRenderedIds).toContain("related-heading");
      expect(articleRenderedIds).toContain("estimator");
      expect(new Set(articleRenderedIds).size).toBe(articleRenderedIds.length);
      expect(articleHtml).toContain(
        "Start at $0/mo on Free Forever (BYO keys), or launch 1 managed domain with Pro for $8/month flat."
      );
      expect(articleHtml).toContain("Start Pro ($8/mo)");
      expect(articleHtml).toContain("Start Free Forever");
    }

    // Per-element WCAG 1.4.11, getPricingTier() single-sourcing, force-static & SSR DOM-ID checks on /, /pricing & /docs
    const homeSrc = readFileSync(join(WEB_ROOT, "app/page.tsx"), "utf8");
    const pricingSrc = readFileSync(
      join(WEB_ROOT, "app/pricing/page.tsx"),
      "utf8"
    );
    expect(homePageRoute.dynamic).toBe("force-static");
    expect(pricingPageRoute.dynamic).toBe("force-static");
    expect(docsPageRoute.dynamic).toBe("force-static");
    expect(homeSrc).toContain("getPricingTier");
    expect(pricingSrc).toContain("getPricingTier");
    expect(docsSrc).toContain("getPricingTier");
    expect(homePageRoute.metadata.description).toContain(
      "Free Forever BYO keys or $8/mo Pro managed."
    );
    expect(pricingPageRoute.metadata.description).toContain(
      "Free Forever with BYO keys, $8/month Pro managed infrastructure, $80/domain/month Managed, or Free OSS Self-Hosted."
    );
    expect(pricingPageRoute.metadata.openGraph?.images?.[0]?.alt).toBe(
      "HustleMail Pricing — Free Forever BYO keys, $8/month Pro, $80/domain/month Managed"
    );

    const pricingCode = pricingSrc
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    const pricingAnchors = [
      ...pricingCode.matchAll(/<a\b([\s\S]*?)>([\s\S]*?)<\/a>/g),
    ];
    const findPricingAnchor = (needle) =>
      pricingAnchors.find((m) => m[0].includes(needle));

    const pricingEstimatorPill = findPricingAnchor('href="#estimator"');
    expect(pricingEstimatorPill).toBeDefined();
    expect(pricingEstimatorPill[1]).toContain("border-accent-400/70");
    expect(pricingEstimatorPill[1]).toContain("min-h-[44px]");
    expect(pricingEstimatorPill[1]).toContain("focus-visible:outline-2");

    const pricingDnsPill = findPricingAnchor('href="/demo#dns-checklist"');
    expect(pricingDnsPill).toBeDefined();
    expect(pricingDnsPill[1]).toContain("border-zinc-500");
    expect(pricingDnsPill[1]).toContain("hover:border-accent-400/70");
    expect(pricingDnsPill[1]).toContain("min-h-[44px]");
    expect(pricingDnsPill[1]).toContain("focus-visible:outline-2");

    const pricingBillingLink = findPricingAnchor('href="/dashboard/billing"');
    expect(pricingBillingLink).toBeDefined();
    expect(pricingBillingLink[1]).toContain("min-h-[44px]");
    expect(pricingBillingLink[1]).toContain("focus-visible:outline-2");

    const pricingTierCta = findPricingAnchor("href={tier.href}");
    expect(pricingTierCta).toBeDefined();
    expect(pricingTierCta[1]).toContain("border-zinc-500");
    expect(pricingTierCta[1]).toContain("min-h-[48px]");
    expect(pricingTierCta[1]).toContain("focus-visible:outline-2");
    expect(pricingTierCta[1]).not.toContain("border-white/10");

    const pricingSupportLink = findPricingAnchor("href={SUPPORT_MAILTO_HREF}");
    expect(pricingSupportLink).toBeDefined();
    expect(pricingSupportLink[1]).toContain("focus-visible:outline-2");

    for (const cardHref of [
      "/compare/flat-rate-vs-per-seat-email",
      "/compare/byo-keys-vs-managed-pro",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/security#security-architecture-inspector",
      "/docs#playground",
      "/use-cases",
    ]) {
      const cardAnchor = findPricingAnchor(`href="${cardHref}"`);
      expect(cardAnchor).toBeDefined();
      expect(cardAnchor[1]).toContain("border-zinc-500");
      expect(cardAnchor[1]).toContain("hover:border-accent-400/70");
      expect(cardAnchor[1]).toContain("min-h-[44px]");
      expect(cardAnchor[1]).toContain("min-w-0");
      expect(cardAnchor[1]).toContain("focus-visible:outline-2");
    }

    for (const promoHref of [
      "/docs/self-hosting#self-hosting-readiness-planner",
      "/docs/api#api-webhook-reference-builder",
      "/docs/cli#cli-command-builder",
    ]) {
      const promoAnchor = findPricingAnchor(`href="${promoHref}"`);
      expect(promoAnchor).toBeDefined();
      expect(promoAnchor[1]).toContain("border-zinc-500");
      expect(promoAnchor[1]).toContain("min-h-[44px]");
      expect(promoAnchor[1]).toContain("focus-visible:outline-2");
    }

    const docsCode = docsSrc
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    const docsAnchors = [
      ...docsCode.matchAll(/<a\b([\s\S]*?)>([\s\S]*?)<\/a>/g),
    ];
    const findDocsAnchor = (needle) =>
      docsAnchors.find((m) => m[0].includes(needle));

    const docsHomeAnchor = findDocsAnchor('href="/"');
    expect(docsHomeAnchor).toBeDefined();
    expect(docsHomeAnchor[1]).toContain("min-h-[44px]");
    expect(docsHomeAnchor[1]).toContain("min-w-[44px]");
    expect(docsHomeAnchor[1]).toContain("focus-visible:outline-2");

    const docsAnchorPill = findDocsAnchor("href={anchor.href}");
    expect(docsAnchorPill).toBeDefined();
    expect(docsAnchorPill[1]).toContain("border-zinc-500");
    expect(docsAnchorPill[1]).toContain("hover:border-accent-400/70");
    expect(docsAnchorPill[1]).toContain("min-h-[44px]");
    expect(docsAnchorPill[1]).toContain("min-w-[44px]");
    expect(docsAnchorPill[1]).toContain("focus-visible:outline-2");

    for (const cliDeepLink of [
      "/docs/spam-and-routing#simulator",
      "/docs/deliverability#outbound-deliverability-simulator",
      "/docs/security#security-architecture-inspector",
      "/docs/self-hosting#self-hosting-readiness-planner",
      "/docs/api#api-webhook-reference-builder",
      "/docs/cli#cli-command-builder",
    ]) {
      const guideLink = findDocsAnchor(`href="${cliDeepLink}"`);
      expect(guideLink).toBeDefined();
      expect(guideLink[1]).toContain("border-zinc-500");
      expect(guideLink[1]).toContain("hover:border-accent-400/70");
      expect(guideLink[1]).toContain("min-h-[44px]");
      expect(guideLink[1]).toContain("focus-visible:outline-2");
    }

    for (const docsBtnAnchor of docsAnchors) {
      expect(docsBtnAnchor[1]).toContain("focus-visible:outline-2");
    }

    const docsScrollableRegions = [
      ...docsSrc.matchAll(
        /<div\b([^>]*role="region"[^>]*tabIndex=\{0\}[^>]*)>/g
      ),
    ];
    expect(docsScrollableRegions).toHaveLength(3);
    for (const regionMatch of docsScrollableRegions) {
      expect(regionMatch[1]).toContain("border-zinc-500");
      expect(regionMatch[1]).toContain("focus-visible:outline-2");
      expect(regionMatch[1]).toContain("focus-visible:outline-offset-2");
      expect(regionMatch[1]).toContain("focus-visible:outline-accent-400");
      expect(regionMatch[1]).not.toContain("border-white/10");
    }

    const homeHtml = renderToStaticMarkup(createElement(homePageRoute.default));
    const homeRenderedIds = [...homeHtml.matchAll(/\bid="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(homeRenderedIds.length).toBeGreaterThanOrEqual(8);
    expect(new Set(homeRenderedIds).size).toBe(homeRenderedIds.length);

    const pricingHtml = renderToStaticMarkup(
      createElement(pricingPageRoute.default)
    );
    const pricingRenderedIds = [
      ...pricingHtml.matchAll(/\bid="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(pricingRenderedIds).toContain("main-content");
    expect(pricingRenderedIds).toContain("estimator");
    expect(pricingRenderedIds).toContain("pricing-explore-heading");
    expect(new Set(pricingRenderedIds).size).toBe(pricingRenderedIds.length);
    expect(pricingHtml).toContain("Pro for $8/month.");
    expect(pricingHtml).toContain("Why $8/month Pro or $0 BYO");
    expect(pricingHtml).toContain(
      "Decide between Free Forever ($0), Pro ($8/mo), Managed ($80/domain/mo), and Self-Hosted OSS."
    );
    expect(pricingHtml).toContain(
      "Evaluating Self-Hosting vs. Managed Pro ($8/mo)?"
    );

    const docsHtml = renderToStaticMarkup(createElement(docsPageRoute.default));
    const docsRenderedIds = [...docsHtml.matchAll(/\bid="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(docsRenderedIds).toContain("main-content");
    expect(docsRenderedIds).toContain("playground");
    expect(docsRenderedIds).toContain("interactive-tools");
    expect(docsRenderedIds).toContain("schema");
    expect(docsRenderedIds).toContain("quickstart");
    expect(docsRenderedIds).toContain("faq");
    expect(new Set(docsRenderedIds).size).toBe(docsRenderedIds.length);
    expect(docsHtml).toContain(
      "Launch 1 managed domain with unlimited mailboxes on Pro for $8/month, start free forever with BYO keys, or talk to us about Managed ($80/domain/month)."
    );

    expect(
      DOCS_ANCHOR_LINKS.some((anchor) => anchor.href === "#interactive-tools")
    ).toBe(true);

    // Per-element WCAG 1.4.11, >= 44px tap targets, focus-visible, pricing single-sourcing & isolation checks on LandingPage, MailboxEstimator, MailConfigPlayground & globals.css
    const landingSrc = readFileSync(
      join(WEB_ROOT, "components/marketing/landing-page.tsx"),
      "utf8"
    );
    const estimatorSrc = readFileSync(
      join(WEB_ROOT, "components/marketing/mailbox-estimator.tsx"),
      "utf8"
    );
    const playgroundSrc = readFileSync(
      join(WEB_ROOT, "components/marketing/mail-config-playground.tsx"),
      "utf8"
    );
    const globalsCssSrc = readFileSync(join(WEB_ROOT, "app/globals.css"), "utf8");

    const stripComments = (code) =>
      code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

    for (const componentSrc of [landingSrc, estimatorSrc, playgroundSrc]) {
      expect(componentSrc).not.toMatch(/from\s+["']@clerk\//);
      expect(componentSrc).not.toMatch(/from\s+["']convex\//);
      expect(componentSrc).not.toMatch(/from\s+["']@hustlemail\/config["']/);
      expect(componentSrc).not.toMatch(/from\s+["']\.\.\/\.\.\/packages\//);
      expect(componentSrc).not.toContain("border-white/10");
      expect(componentSrc).not.toContain("border-white/5");
      expect(componentSrc).not.toContain("border-white/15");
      expect(componentSrc).toContain("border-zinc-500");
      expect(componentSrc).toContain("hover:border-accent-400/70");
      expect(componentSrc).toContain("focus-visible:outline-2");
    }

    // LandingPage pricing single-sourcing & tap-target/WCAG parity
    const landingCode = stripComments(landingSrc);
    expect(landingCode).toContain('getPricingTier("free")');
    expect(landingCode).toContain('getPricingTier("pro")');
    expect(landingCode).toContain("FREE_SIGNUP_HREF");
    expect(landingCode).toContain("PRO_SIGNUP_HREF");
    expect(landingCode).toContain("GITHUB_REPO_URL");
    const landingDollars = landingCode.match(/(?<!\\)\$\d[\d,.]*/g) ?? [];
    expect(landingDollars).toEqual(["$600"]);
    expect(landingCode).not.toMatch(/border-accent-500\/(?:20|30|50|60)/);
    expect(landingCode).toContain(
      'focus:inline-flex focus:items-center focus:min-h-[44px]'
    );
    expect(landingCode).toContain(
      'role="region"\n          aria-label="Growth stage mail.config.ts terminal"\n          tabIndex={0}'
    );
    expect(landingCode).toContain('max-w-5xl mx-auto px-6 w-full min-w-0');
    const landingGrowthBtn = landingCode.match(/<button\b([\s\S]*?)data-stage=\{stage\}([\s\S]*?)>/);
    expect(landingGrowthBtn).not.toBeNull();
    expect(landingGrowthBtn[0]).toContain("min-h-[44px]");
    expect(landingGrowthBtn[0]).toContain("min-w-[44px]");
    expect(landingGrowthBtn[0]).toContain("border-zinc-500");
    expect(landingGrowthBtn[0]).toContain("focus-visible:outline-2");
    const landingAnchors = [
      ...landingCode.matchAll(/<a\b([\s\S]*?)>([\s\S]*?)<\/a>/g),
    ];
    for (const anchorMatch of landingAnchors) {
      if (anchorMatch[1].includes('href="#main-content"')) {
        expect(anchorMatch[1]).toContain("focus:min-h-[44px]");
      } else {
        expect(anchorMatch[1]).toMatch(/min-h-\[(?:44|48)px\]/);
        expect(anchorMatch[1]).toContain("focus-visible:outline-2");
      }
    }
    expect(homeHtml).toContain("Pro ($8/mo)");
    expect(homeHtml).toContain(
      "Bring your own Resend, Convex, and OpenRouter keys at $0/mo — or upgrade to $8/mo Pro when you want managed infrastructure."
    );
    expect(homeHtml).toMatch(/<span[^>]*>\$8<\/span><span[^>]*>\/month<\/span>/);

    // MailboxEstimator pricing single-sourcing, formatUsd(0), WCAG 1.4.11 & globals.css track
    const estimatorCode = stripComments(estimatorSrc);
    expect(estimatorCode).toContain('getPricingTier("free")');
    expect(estimatorCode).toContain('getPricingTier("pro")');
    expect(estimatorCode).toContain('getPricingTier("managed")');
    expect(estimatorCode).toContain("formatUsd(0)");
    expect(estimatorCode).toContain("${formatUsd(0)} (hidden)");
    expect(estimatorCode).not.toMatch(/(?<!\\)\$\d/);
    expect(estimatorCode).not.toContain("border-zinc-600");
    expect(estimatorCode).not.toContain("divide-zinc-600");
    expect(estimatorCode).not.toContain("divide-white/10");
    expect(estimatorCode).not.toContain("border-accent-400/30");
    expect(estimatorCode).not.toContain("hover:border-accent-400/50");
    expect(estimatorCode).not.toContain("hover:border-accent-400/60");
    expect(estimatorCode).not.toContain("hover:border-white/20");
    expect(estimatorCode).toContain("divide-zinc-500 border-t border-b border-zinc-500");
    expect(estimatorCode).toContain("border-emerald-400/70");
    expect(pricingHtml).toContain(
      "Free Forever ($0 BYO), Pro ($8/mo), or Managed ($80/domain/mo)"
    );
    expect(pricingHtml).toContain(
      "Pro includes 1 managed domain ($8/mo). Multiple managed domains use Managed ($80/domain/mo), or run unlimited domains at $0 with BYO keys."
    );
    expect(pricingHtml).toContain(
      "or set to $0 to hide per-seat comparison."
    );
    expect(globalsCssSrc).toMatch(
      /\.estimator-range::-webkit-slider-runnable-track\s*\{[\s\S]*?background:\s*#71717a;/
    );
    expect(globalsCssSrc).toMatch(
      /\.estimator-range::-moz-range-track\s*\{[\s\S]*?background:\s*#71717a;/
    );

    // MailConfigPlayground WCAG 1.4.11 parity (zero low-contrast dividers/badges/cards)
    const playgroundCode = stripComments(playgroundSrc);
    expect(playgroundCode).not.toContain("border-zinc-700");
    expect(playgroundCode).not.toContain("border-zinc-600");
    expect(playgroundCode).not.toContain("divide-white/10");
    expect(playgroundCode).not.toContain("border-accent-400/30");
    expect(playgroundCode).not.toContain("border-emerald-400/40");
    expect(playgroundCode).not.toContain("border-amber-400/40");
    expect(playgroundCode).not.toContain("border-amber-400/50");
    expect(playgroundCode).toContain("border-emerald-400/70");
    expect(playgroundCode).toContain("border-amber-400/70");
    expect(playgroundCode).toContain("divide-y divide-zinc-500");
    const playgroundBottomAnchor = playgroundCode.match(
      /<a\b([\s\S]*?)href=\{cta\.href\}([\s\S]*?)>/
    );
    expect(playgroundBottomAnchor).not.toBeNull();
    expect(playgroundBottomAnchor[0]).toContain("focus-visible:outline-2");
    expect(playgroundBottomAnchor[0]).toContain("hover:border-accent-400/70");

    // Per-element WCAG 1.4.11, >= 44px tap targets, focus-visible, getPricingTier() single-sourcing, isolation & SSR DOM-ID checks on PublicShell, /demo, /docs/api, /docs/cli & /docs/dns
    const publicShellSrc = readFileSync(
      join(WEB_ROOT, "components/marketing/public-shell.tsx"),
      "utf8"
    );
    const demoPageSrc = readFileSync(
      join(WEB_ROOT, "app/demo/page.tsx"),
      "utf8"
    );
    const docsApiPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/api/page.tsx"),
      "utf8"
    );
    const docsCliPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/cli/page.tsx"),
      "utf8"
    );
    const docsDnsPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/dns/page.tsx"),
      "utf8"
    );

    const wcagBatch1Targets = [
      ["components/marketing/public-shell.tsx", publicShellSrc],
      ["app/demo/page.tsx", demoPageSrc],
      ["app/docs/api/page.tsx", docsApiPageSrc],
      ["app/docs/cli/page.tsx", docsCliPageSrc],
      ["app/docs/dns/page.tsx", docsDnsPageSrc],
    ];

    for (const [relPath, fileSrc] of wcagBatch1Targets) {
      const codeOnly = stripComments(fileSrc);
      expect(codeOnly).not.toMatch(/from\s+["']@clerk\//);
      expect(codeOnly).not.toMatch(/from\s+["']convex\//);
      expect(codeOnly).not.toMatch(/from\s+["']@hustlemail\/config["']/);
      expect(codeOnly).not.toMatch(/from\s+["']\.\.\/\.\.\/packages\//);
      expect(codeOnly).not.toContain("border-white/10");
      expect(codeOnly).not.toContain("border-white/15");
      expect(codeOnly).not.toContain("border-white/5");
      expect(codeOnly).not.toContain("divide-white/10");
      expect(codeOnly).not.toMatch(
        /border-accent-400\/(?:25|30|35|40)|border-accent-500\/70|border-emerald-400\/(?:30|40|50)|border-sky-400\/50|border-amber-400\/(?:30|40)/
      );
      expect(codeOnly).toContain("border-zinc-500");
      expect(codeOnly).toContain("focus-visible:outline-2");
      expect(codeOnly).toContain("getPricingTier");

      if (relPath === "app/demo/page.tsx") {
        // Seeded read-only inbox thread includes fictional tractor quote $66,500; zero HustleMail tier literals allowed
        const demoDollars = codeOnly.match(/(?<!\\)\$\d[\d,.]*/g) ?? [];
        expect(demoDollars).toEqual(["$66,500"]);
        expect(codeOnly).not.toMatch(/className="[^"]*\bborder\s+bg-card/);
        expect(codeOnly).not.toMatch(/className="border-b px-4 py-3"/);
        expect(codeOnly).not.toMatch(/className="divide-y"/);
        expect(codeOnly).not.toMatch(/className="border-t align-top"/);
      } else {
        expect(codeOnly).not.toMatch(/(?<!\\)\$\d/);
      }

      // Every <a> across all 5 files has >=44px tap height and focus-visible outline
      const fileAnchors = [
        ...codeOnly.matchAll(/<a\b([\s\S]*?)>([\s\S]*?)<\/a>/g),
      ];
      expect(fileAnchors.length).toBeGreaterThan(0);
      for (const anchorMatch of fileAnchors) {
        if (anchorMatch[1].includes('href="#main-content"')) {
          expect(anchorMatch[1]).toContain("focus:min-h-[44px]");
        } else {
          expect(anchorMatch[1]).toMatch(/min-h-\[(?:44|48)px\]/);
        }
        expect(anchorMatch[1]).toContain("focus-visible:outline-2");
      }

      // Every keyboard-focusable scrollable region uses WCAG 1.4.11 border-zinc-500 + positive outline-offset-2
      const regions = [
        ...codeOnly.matchAll(
          /<div\b([^>]*role="region"[^>]*tabIndex=\{0\}[^>]*)>/g
        ),
      ];
      for (const regionMatch of regions) {
        expect(regionMatch[1]).toContain("border-zinc-500");
        expect(regionMatch[1]).toContain("focus-visible:outline-2");
        expect(regionMatch[1]).toContain("focus-visible:outline-offset-2");
        expect(regionMatch[1]).toContain("focus-visible:outline-accent-400");
      }
    }

    // Verify dynamic pricing + zero duplicate DOM IDs via SSR on /demo, /docs/api, /docs/cli & /docs/dns
    const demoHtml = renderToStaticMarkup(createElement(demoPageRoute.default));
    const demoIds = [...demoHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    expect(demoIds).toContain("main-content");
    expect(demoIds).toContain("dns-checklist");
    expect(new Set(demoIds).size).toBe(demoIds.length);
    expect(demoHtml).toContain("Get Pro ($8/mo)");
    expect(demoHtml).toContain(
      "($0 BYO, $8/mo Pro, or $80/domain/month Managed)"
    );

    const docsApiHtml = renderToStaticMarkup(
      createElement(docsApiPageRoute.default)
    );
    const docsApiIds = [...docsApiHtml.matchAll(/\bid="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(docsApiIds).toContain("main-content");
    expect(docsApiIds).toContain("api-webhook-reference-builder");
    expect(new Set(docsApiIds).size).toBe(docsApiIds.length);
    expect(docsApiHtml).toContain("Pro ($8/mo)");
    expect(docsApiHtml).toContain("Free Forever ($0 BYO) vs. Managed Pro ($8/mo)");

    const docsCliHtml = renderToStaticMarkup(
      createElement(docsCliPageRoute.default)
    );
    const docsCliIds = [...docsCliHtml.matchAll(/\bid="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(docsCliIds).toContain("main-content");
    expect(docsCliIds).toContain("cli-command-builder");
    expect(new Set(docsCliIds).size).toBe(docsCliIds.length);
    expect(docsCliHtml).toContain(
      "Managed Pro ($8/mo) vs. Free Forever ($0 BYO) &amp; Self-Hosted"
    );

    const docsDnsHtml = renderToStaticMarkup(
      createElement(docsDnsPageRoute.default)
    );
    const docsDnsIds = [...docsDnsHtml.matchAll(/\bid="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(docsDnsIds).toContain("main-content");
    expect(docsDnsIds).toContain("formatter");
    expect(new Set(docsDnsIds).size).toBe(docsDnsIds.length);
    expect(docsDnsHtml).toContain("HustleMail Managed ($80/domain/month)");
    expect(docsDnsHtml).toContain(
      "Get 1 managed domain with unlimited mailboxes on Pro for $8/month, start free forever with BYO keys ($0), or choose Managed ($80/domain/month)"
    );

    // Batch 2: Per-element WCAG 1.4.11, >= 44px tap targets, focus-visible, getPricingTier() single-sourcing, isolation & SSR DOM-ID checks on remaining 4 docs subpages & legal pages
    const docsDeliverabilityPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/deliverability/page.tsx"),
      "utf8"
    );
    const docsSecurityPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/security/page.tsx"),
      "utf8"
    );
    const docsSelfHostingPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/self-hosting/page.tsx"),
      "utf8"
    );
    const docsSpamRoutingPageSrc = readFileSync(
      join(WEB_ROOT, "app/docs/spam-and-routing/page.tsx"),
      "utf8"
    );
    const termsPageSrc = readFileSync(
      join(WEB_ROOT, "app/terms/page.tsx"),
      "utf8"
    );
    const privacyPageSrc = readFileSync(
      join(WEB_ROOT, "app/privacy/page.tsx"),
      "utf8"
    );

    const wcagBatch2Targets = [
      ["app/docs/deliverability/page.tsx", docsDeliverabilityPageSrc, 3],
      ["app/docs/security/page.tsx", docsSecurityPageSrc, 3],
      ["app/docs/self-hosting/page.tsx", docsSelfHostingPageSrc, 5],
      ["app/docs/spam-and-routing/page.tsx", docsSpamRoutingPageSrc, 3],
      ["app/terms/page.tsx", termsPageSrc, 0],
      ["app/privacy/page.tsx", privacyPageSrc, 0],
    ];

    for (const [relPath, fileSrc, expectedRegionCount] of wcagBatch2Targets) {
      const codeOnly = stripComments(fileSrc);
      expect(codeOnly).not.toMatch(/from\s+["']@clerk\//);
      expect(codeOnly).not.toMatch(/from\s+["']convex\//);
      expect(codeOnly).not.toMatch(/from\s+["']@hustlemail\/config["']/);
      expect(codeOnly).not.toMatch(/from\s+["']\.\.\/\.\.\/packages\//);
      expect(codeOnly).not.toContain("border-white/10");
      expect(codeOnly).not.toContain("border-white/15");
      expect(codeOnly).not.toContain("border-white/5");
      expect(codeOnly).not.toContain("border-white/20");
      expect(codeOnly).not.toContain("divide-white/10");
      expect(codeOnly).not.toContain("focus-visible:-outline-offset-2");
      expect(codeOnly).not.toMatch(
        /border-accent-400\/(?:25|30|35|40)|border-accent-500\/70|border-emerald-400\/(?:30|35|40|50)|border-sky-400\/50|border-amber-400\/(?:30|40)|border-zinc-(?:600|700|800)/
      );
      expect(codeOnly).toContain("border-zinc-500");
      expect(codeOnly).toContain("focus-visible:outline-2");
      expect(codeOnly).toContain("getPricingTier");
      expect(codeOnly).not.toMatch(/(?<!\\)\$\d/);

      if (relPath === "app/terms/page.tsx" || relPath === "app/privacy/page.tsx") {
        expect(codeOnly).toContain("SUPPORT_MAILTO_HREF");
        expect(codeOnly).toContain("SUPPORT_EMAIL");
        expect(codeOnly).not.toContain("support@hustlelaunch.com");
      }

      // Every <a> across all 6 files has >=44px tap height and focus-visible outline
      const fileAnchors = [
        ...codeOnly.matchAll(/<a\b([\s\S]*?)>([\s\S]*?)<\/a>/g),
      ];
      expect(fileAnchors.length).toBeGreaterThan(0);
      for (const anchorMatch of fileAnchors) {
        if (anchorMatch[1].includes('href="#main-content"')) {
          expect(anchorMatch[1]).toContain("focus:min-h-[44px]");
        } else {
          expect(anchorMatch[1]).toMatch(/min-h-\[(?:44|48)px\]/);
        }
        expect(anchorMatch[1]).toContain("focus-visible:outline-2");
      }

      // Guard exact scrollable region count per file + WCAG 1.4.11 border-zinc-500 + positive outline-offset-2
      const regions = [
        ...codeOnly.matchAll(
          /<div\b([^>]*role="region"[^>]*tabIndex=\{0\}[^>]*)>/g
        ),
      ];
      expect(regions).toHaveLength(expectedRegionCount);
      for (const regionMatch of regions) {
        expect(regionMatch[1]).toContain("border-zinc-500");
        expect(regionMatch[1]).toContain("[color-scheme:dark]");
        expect(regionMatch[1]).toContain("focus-visible:outline-2");
        expect(regionMatch[1]).toContain("focus-visible:outline-offset-2");
        expect(regionMatch[1]).toContain("focus-visible:outline-accent-400");
      }
    }

    // Verify dynamic pricing/tier copy + zero duplicate DOM IDs via SSR on all 6 Batch 2 routes
    const docsDeliverabilityHtml = renderToStaticMarkup(
      createElement(docsDeliverabilityPageRoute.default)
    );
    const docsDeliverabilityIds = [
      ...docsDeliverabilityHtml.matchAll(/\bid="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(docsDeliverabilityIds).toContain("main-content");
    expect(docsDeliverabilityIds).toContain(
      "outbound-deliverability-simulator"
    );
    expect(new Set(docsDeliverabilityIds).size).toBe(
      docsDeliverabilityIds.length
    );
    expect(docsDeliverabilityHtml).toContain(
      "Free Forever ($0 BYO) vs Pro ($8/month) Outbound Sending"
    );
    expect(docsDeliverabilityHtml).toContain("Managed ($80/domain/month)");

    const docsSecurityHtml = renderToStaticMarkup(
      createElement(docsSecurityPageRoute.default)
    );
    const docsSecurityIds = [
      ...docsSecurityHtml.matchAll(/\bid="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(docsSecurityIds).toContain("main-content");
    expect(docsSecurityIds).toContain("security-architecture-inspector");
    expect(new Set(docsSecurityIds).size).toBe(docsSecurityIds.length);
    expect(docsSecurityHtml).toContain(
      "Free Forever ($0 BYO), Pro ($8/month) &amp; Self-Hosted Security"
    );
    expect(docsSecurityHtml).toContain("Managed ($80/domain/month)");

    const docsSelfHostingHtml = renderToStaticMarkup(
      createElement(docsSelfHostingPageRoute.default)
    );
    const docsSelfHostingIds = [
      ...docsSelfHostingHtml.matchAll(/\bid="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(docsSelfHostingIds).toContain("main-content");
    expect(docsSelfHostingIds).toContain("self-hosting-readiness-planner");
    expect(new Set(docsSelfHostingIds).size).toBe(docsSelfHostingIds.length);
    expect(docsSelfHostingHtml).toContain("Managed Pro ($8/mo)");
    expect(docsSelfHostingHtml).toContain(
      "Self-Hosted Stack vs. Managed HustleMail ($0 Free / $8/mo Pro)"
    );
    expect(docsSelfHostingHtml).toContain("Managed ($80/domain/month)");

    const docsSpamRoutingHtml = renderToStaticMarkup(
      createElement(docsSpamRoutingPageRoute.default)
    );
    const docsSpamRoutingIds = [
      ...docsSpamRoutingHtml.matchAll(/\bid="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(docsSpamRoutingIds).toContain("main-content");
    expect(docsSpamRoutingIds).toContain("simulator");
    expect(new Set(docsSpamRoutingIds).size).toBe(docsSpamRoutingIds.length);
    expect(docsSpamRoutingHtml).toContain("Clerk Pro ($8/month)");
    expect(docsSpamRoutingHtml).toContain("Managed ($80/domain/month)");

    const termsHtml = renderToStaticMarkup(
      createElement(termsPageRoute.default)
    );
    const termsIds = [...termsHtml.matchAll(/\bid="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(termsIds).toContain("main-content");
    expect(new Set(termsIds).size).toBe(termsIds.length);
    expect(termsHtml).toContain("Free Forever (BYO keys)");
    expect(termsHtml).toContain("subscribe to Pro ($8/month)");
    expect(termsHtml).toContain("mailto:support@hustlelaunch.com");

    const privacyHtml = renderToStaticMarkup(
      createElement(privacyPageRoute.default)
    );
    const privacyIds = [...privacyHtml.matchAll(/\bid="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(privacyIds).toContain("main-content");
    expect(new Set(privacyIds).size).toBe(privacyIds.length);
    expect(privacyHtml).toContain(
      "Free Forever (BYO keys) and Self-Hosted tiers"
    );
    expect(privacyHtml).toContain("mailto:support@hustlelaunch.com");

    // Batch 3a: Per-element WCAG 1.4.11, >= 44px tap targets, focus-visible, getPricingTier() single-sourcing, isolation & SSR DOM-ID checks on first 4 interactive marketing widgets
    function extractOpeningTags(source, tagName) {
      const results = [];
      const prefix = `<${tagName}`;
      let idx = 0;
      while ((idx = source.indexOf(prefix, idx)) !== -1) {
        const nextChar = source[idx + prefix.length];
        if (nextChar && !/[\s/>]/.test(nextChar)) {
          idx += prefix.length;
          continue;
        }
        let cursor = idx + prefix.length;
        let braceDepth = 0;
        let quote = null;
        while (cursor < source.length) {
          const ch = source[cursor];
          if (quote) {
            if (ch === "\\" && cursor + 1 < source.length) {
              cursor += 2;
              continue;
            }
            if (ch === quote) quote = null;
          } else if (ch === '"' || ch === "'" || ch === "`") {
            quote = ch;
          } else if (ch === "{") {
            braceDepth += 1;
          } else if (ch === "}") {
            braceDepth = Math.max(0, braceDepth - 1);
          } else if (ch === ">" && braceDepth === 0) {
            results.push(source.slice(idx + prefix.length, cursor));
            cursor += 1;
            break;
          }
          cursor += 1;
        }
        idx = cursor;
      }
      return results;
    }

    const batch3aWidgets = [
      [
        "components/marketing/domain-readiness-checklist.tsx",
        false,
        1,
      ],
      [
        "components/marketing/api-webhook-reference-builder.tsx",
        true,
        1,
      ],
      [
        "components/marketing/cli-command-builder.tsx",
        true,
        1,
      ],
      [
        "components/marketing/self-hosting-readiness-planner.tsx",
        true,
        1,
      ],
    ];

    for (const [relPath, expectsDirectPricingTier, expectedRegionCount] of batch3aWidgets) {
      const fileSrc = readFileSync(join(WEB_ROOT, relPath), "utf8");
      const codeOnly = stripComments(fileSrc);
      expect(codeOnly).not.toMatch(/from\s+["']@clerk\//);
      expect(codeOnly).not.toMatch(/from\s+["']convex(?:\/|["'])/);
      expect(codeOnly).not.toMatch(/from\s+["']@hustlemail\/config["']/);
      expect(codeOnly).not.toMatch(/from\s+["']\.\.\/\.\.\/packages\//);
      expect(codeOnly).not.toContain("border-white/5");
      expect(codeOnly).not.toContain("border-white/10");
      expect(codeOnly).not.toContain("border-white/15");
      expect(codeOnly).not.toContain("border-white/20");
      expect(codeOnly).not.toContain("border-white/30");
      expect(codeOnly).not.toContain("divide-white/10");
      expect(codeOnly).not.toContain("focus-visible:-outline-offset-2");
      expect(codeOnly).not.toContain("opacity-75");
      expect(codeOnly).not.toMatch(
        /border-accent-400\/(?:25|30|35|40|50|60)|border-accent-500\/70|border-accent-600|border-emerald-400\/(?:30|35|40|50)|border-sky-400\/50|border-amber-400\/(?:30|40)|border-zinc-(?:600|700|800)/
      );
      expect(codeOnly).toContain("border-zinc-500");
      expect(codeOnly).toContain("hover:border-accent-400/70");
      expect(codeOnly).toContain("focus-visible:outline-2");
      expect(codeOnly).toContain("focus-visible:outline-offset-2");
      expect(codeOnly).toContain("focus-visible:outline-accent-400");
      expect(codeOnly).not.toMatch(/(?<!\\)\$\d/);

      if (expectsDirectPricingTier) {
        expect(codeOnly).toContain("getPricingTier");
      }

      const widgetButtons = extractOpeningTags(codeOnly, "button");
      expect(widgetButtons.length).toBeGreaterThan(0);
      for (const attrs of widgetButtons) {
        expect(attrs).toMatch(/min-h-\[(?:44|48|52|54|56|58|60)px\]|\bh-11\b/);
        expect(attrs).toContain("focus-visible:outline-2");
        expect(attrs).toContain("focus-visible:outline-offset-2");
      }

      const widgetAnchors = extractOpeningTags(codeOnly, "a");
      expect(widgetAnchors.length).toBeGreaterThan(0);
      for (const attrs of widgetAnchors) {
        expect(attrs).toMatch(/min-h-\[(?:44|48)px\]/);
        expect(attrs).toContain("focus-visible:outline-2");
        expect(attrs).toContain("focus-visible:outline-offset-2");
      }

      const focusableRegions = extractOpeningTags(codeOnly, "div").filter(
        (attrs) =>
          attrs.includes('role="region"') && attrs.includes("tabIndex={0}")
      );
      expect(focusableRegions).toHaveLength(expectedRegionCount);
      for (const attrs of focusableRegions) {
        expect(attrs).toContain("border-zinc-500");
        expect(attrs).toContain("[color-scheme:dark]");
        expect(attrs).toContain("focus-visible:outline-2");
        expect(attrs).toContain("focus-visible:outline-offset-2");
        expect(attrs).toContain("focus-visible:outline-accent-400");
      }
    }

    // Confirm SSR output of the 4 upgraded widgets still renders canonical dynamic pricing & zero duplicate IDs
    expect(demoHtml).toContain("readiness-mode-pro");
    expect(demoHtml).toContain("Start Pro ($8/mo)");
    expect(docsApiHtml).toContain("Pro ($8/mo) Entitlement Gate");
    expect(docsApiHtml).toContain("Start Pro ($8/mo)");
    expect(docsCliHtml).toContain("Start Pro ($8/mo)");
    expect(docsSelfHostingHtml).toContain(
      "Check pre-flight readiness &amp; compare self-hosting vs Pro ($8/mo)"
    );
    expect(docsSelfHostingHtml).toContain("HustleMail Pro (1 domain)");
    expect(docsSelfHostingHtml).toContain("Free Forever (BYO keys, unlimited)");
    expect(docsSelfHostingHtml).toContain("Managed ($80/domain/mo)");

    // Batch 3b: Per-element WCAG 1.4.11, >= 44px tap targets, unclipped positive focus-visible, zero hardcoded $, isolation & SSR DOM-ID checks on remaining 4 interactive marketing widgets (8/8 parity)
    const batch3bWidgets = [
      [
        "components/marketing/dns-record-formatter.tsx",
        6,
        "dns-zone-frame",
      ],
      [
        "components/marketing/outbound-deliverability-simulator.tsx",
        1,
        "deliv-trace-frame",
      ],
      [
        "components/marketing/routing-spam-simulator.tsx",
        1,
        "sr-config-frame",
      ],
      [
        "components/marketing/security-architecture-inspector.tsx",
        1,
        "sec-trace-frame",
      ],
    ];

    for (const [relPath, expectedRegionCount, frameTestId] of batch3bWidgets) {
      const fileSrc = readFileSync(join(WEB_ROOT, relPath), "utf8");
      const codeOnly = stripComments(fileSrc);
      expect(codeOnly).not.toMatch(/from\s+["']@clerk\//);
      expect(codeOnly).not.toMatch(/from\s+["']convex(?:\/|["'])/);
      expect(codeOnly).not.toMatch(/from\s+["']@hustlemail\/config["']/);
      expect(codeOnly).not.toMatch(/from\s+["']\.\.\/\.\.\/packages\//);
      expect(codeOnly).not.toMatch(/from\s+["']\.\.\/\.\.\/convex\//);
      expect(codeOnly).not.toContain("border-white/5");
      expect(codeOnly).not.toContain("border-white/10");
      expect(codeOnly).not.toContain("border-white/15");
      expect(codeOnly).not.toContain("border-white/20");
      expect(codeOnly).not.toContain("border-white/30");
      expect(codeOnly).not.toContain("divide-white/10");
      expect(codeOnly).not.toContain("focus-visible:-outline-offset-2");
      expect(codeOnly).not.toContain("opacity-75");
      expect(codeOnly).not.toMatch(
        /border-accent-400\/(?:25|30|35|40|50|60)|border-accent-500\/70|border-accent-600|border-emerald-400\/(?:25|30|35|40|50|60)|border-sky-400\/50|border-amber-400\/(?:25|30|35|40|50|60)|border-rose-400\/(?:25|30|35|40|50|60)|border-zinc-(?:600|700|800)/
      );
      expect(codeOnly).toContain("border-zinc-500");
      expect(codeOnly).toContain("hover:border-accent-400/70");
      expect(codeOnly).toContain("focus-visible:outline-2");
      expect(codeOnly).toContain("focus-visible:outline-offset-2");
      expect(codeOnly).toContain("focus-visible:outline-accent-400");
      expect(codeOnly).toContain('aria-atomic="true"');
      expect(codeOnly).not.toMatch(/(?<!\\)\$\d/);

      const widgetButtons = extractOpeningTags(codeOnly, "button");
      expect(widgetButtons.length).toBeGreaterThan(0);
      for (const attrs of widgetButtons) {
        expect(attrs).toMatch(/min-h-\[(?:44|48|52|54|56|58|60)px\]|\bh-11\b/);
        expect(attrs).toContain("focus-visible:outline-2");
        expect(attrs).toContain("focus-visible:outline-offset-2");
      }

      const widgetAnchors = extractOpeningTags(codeOnly, "a");
      expect(widgetAnchors.length).toBeGreaterThan(0);
      for (const attrs of widgetAnchors) {
        expect(attrs).toMatch(/min-h-\[(?:44|48)px\]/);
        expect(attrs).toContain("focus-visible:outline-2");
        expect(attrs).toContain("focus-visible:outline-offset-2");
        expect(attrs).toContain("border-accent-400");
      }

      const focusableRegions = extractOpeningTags(codeOnly, "div").filter(
        (attrs) =>
          attrs.includes('role="region"') && attrs.includes("tabIndex={0}")
      );
      expect(focusableRegions).toHaveLength(expectedRegionCount);
      for (const attrs of focusableRegions) {
        expect(attrs).toContain("border-zinc-500");
        expect(attrs).toContain("[color-scheme:dark]");
        expect(attrs).toContain("focus-visible:outline-2");
        expect(attrs).toContain("focus-visible:outline-offset-2");
        expect(attrs).toContain("focus-visible:outline-accent-400");
      }

      // Outer output frame must NOT clip focus outlines or carry a duplicate border
      const outputFrames = extractOpeningTags(codeOnly, "div").filter((attrs) =>
        attrs.includes(`data-testid="${frameTestId}"`)
      );
      expect(outputFrames).toHaveLength(1);
      expect(outputFrames[0]).not.toContain("overflow-hidden");
      expect(outputFrames[0]).not.toMatch(/\bborder\b/);

      // Fallback textarea must be single, self-closing, dark-scrollbar, spellCheck={false}, high-contrast border & positive outline offset
      const fallbackTextareas = extractOpeningTags(codeOnly, "textarea");
      expect(fallbackTextareas).toHaveLength(1);
      expect(codeOnly).not.toMatch(/<\/textarea>/i);
      expect(fallbackTextareas[0]).toContain("[color-scheme:dark]");
      expect(fallbackTextareas[0]).toContain("spellCheck={false}");
      expect(fallbackTextareas[0]).toContain("border-zinc-500");
      expect(fallbackTextareas[0]).toContain("focus-visible:outline-offset-2");

      if (relPath === "components/marketing/dns-record-formatter.tsx") {
        expect(codeOnly).toContain("divide-zinc-500");
        expect((codeOnly.match(/\bscroll-m-2\b/g) ?? []).length).toBeGreaterThanOrEqual(3);
      }
    }

    // Confirm SSR output of all 4 Batch 3b widget routes renders expected anchors, dynamic pricing CTAs, and zero duplicate IDs
    const docsDnsBatch3bHtml = renderToStaticMarkup(
      createElement(docsDnsPageRoute.default)
    );
    const docsDnsBatch3bIds = [
      ...docsDnsBatch3bHtml.matchAll(/\bid="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(docsDnsBatch3bIds).toContain("main-content");
    expect(docsDnsBatch3bIds).toContain("formatter");
    expect(new Set(docsDnsBatch3bIds).size).toBe(docsDnsBatch3bIds.length);
    expect(docsDnsBatch3bHtml).toContain("dns-zone-frame");
    expect(docsDnsBatch3bHtml).toContain("Start Pro ($8/mo)");
    expect(docsDeliverabilityHtml).toContain("deliv-trace-frame");
    expect(docsDeliverabilityHtml).toContain("Start Pro ($8/mo)");
    expect(docsSpamRoutingHtml).toContain("sr-config-frame");
    expect(docsSpamRoutingHtml).toContain("Start Pro ($8/mo)");
    expect(docsSecurityHtml).toContain("sec-trace-frame");
    expect(docsSecurityHtml).toContain("Start Pro ($8/mo)");

    // Batch 4: Final 7 remaining public marketing surfaces WCAG 1.4.11, >= 44px tap targets, unclipped positive focus-visible, pricing single-sourcing, isolation & SSR DOM-ID parity + site-wide lock
    const batch4Targets = [
      [
        "components/marketing/acquisition-article.tsx",
        "getPricingTier",
        2,
        true,
        true,
      ],
      [
        "components/marketing/estimator-scenario-strip.tsx",
        "calculateMailboxEstimate",
        0,
        false,
        false,
      ],
      [
        "components/marketing/interactive-tools-hub.tsx",
        "INTERACTIVE_MARKDOWN_TOOLS",
        0,
        false,
        false,
      ],
      ["app/compare/page.tsx", "getPricingTier", 0, true, true],
      ["app/use-cases/page.tsx", "getPricingTier", 0, true, true],
      ["app/pricing/page.tsx", "getPricingTier", 0, true, true],
      ["app/docs/page.tsx", "getPricingTier", 3, true, true],
    ];

    for (const [
      relPath,
      expectedPricingSource,
      expectedRegionCount,
      hasPrimaryAccentCta,
      hasSecondaryBorderCta,
    ] of batch4Targets) {
      const fileSrc = readFileSync(join(WEB_ROOT, relPath), "utf8");
      const codeOnly = stripComments(fileSrc);
      expect(codeOnly).not.toMatch(/from\s+["']@clerk\//);
      expect(codeOnly).not.toMatch(/from\s+["']convex(?:\/|["'])/);
      expect(codeOnly).not.toMatch(/from\s+["']@hustlemail\/config["']/);
      expect(codeOnly).not.toMatch(/from\s+["']\.\.\/\.\.\/packages\//);
      expect(codeOnly).not.toMatch(/from\s+["']\.\.\/\.\.\/convex\//);
      expect(codeOnly).not.toMatch(
        /border-white\/(?:5|10|15|20|30)|divide-white\/(?:5|10|15|20|30)|divide-zinc-(?:600|700|800)|border-zinc-(?:600|700|800)|border-accent-400\/(?:25|30|35|40|50|60)|border-accent-500\/(?:20|30|40|50|60|70)|border-accent-600|border-(?:emerald|amber|rose|sky)-400\/(?:25|30|35|40|50|60)/
      );
      expect(codeOnly).not.toContain("focus-visible:-outline-offset-2");
      expect(codeOnly).toContain("border-zinc-500");
      expect(codeOnly).toContain("hover:border-accent-400/70");
      expect(codeOnly).toContain("focus-visible:outline-2");
      expect(codeOnly).toContain("focus-visible:outline-offset-2");
      expect(codeOnly).toContain("focus-visible:outline-accent-400");
      expect(codeOnly).toContain(expectedPricingSource);
      expect(codeOnly).not.toMatch(/(?<!\\)\$\d/);

      const pageAnchors = extractOpeningTags(codeOnly, "a");
      expect(pageAnchors.length).toBeGreaterThan(0);
      let primaryAccentCtaCount = 0;
      let secondaryBorderCtaCount = 0;
      for (const attrs of pageAnchors) {
        expect(attrs).toMatch(/min-h-\[(?:44|48)px\]/);
        expect(attrs).toContain("focus-visible:outline-2");
        expect(attrs).toContain("focus-visible:outline-offset-2");
        expect(attrs).toContain("focus-visible:outline-accent-400");
        if (attrs.includes("bg-accent-600")) {
          primaryAccentCtaCount += 1;
          expect(attrs).toMatch(/\bborder\b/);
          expect(attrs).toContain("border-accent-400");
        }
        if (attrs.includes("border-zinc-500")) {
          secondaryBorderCtaCount += 1;
          expect(attrs).toContain("hover:border-accent-400/70");
        }
      }
      if (hasPrimaryAccentCta) {
        expect(primaryAccentCtaCount).toBeGreaterThan(0);
      }
      if (hasSecondaryBorderCta) {
        expect(secondaryBorderCtaCount).toBeGreaterThan(0);
      }

      const focusableRegions = extractOpeningTags(codeOnly, "div").filter(
        (attrs) =>
          attrs.includes('role="region"') && attrs.includes("tabIndex={0}")
      );
      expect(focusableRegions).toHaveLength(expectedRegionCount);
      for (const attrs of focusableRegions) {
        expect(attrs).toContain("border-zinc-500");
        expect(attrs).toContain("[color-scheme:dark]");
        expect(attrs).toContain("focus-visible:outline-2");
        expect(attrs).toContain("focus-visible:outline-offset-2");
        expect(attrs).toContain("focus-visible:outline-accent-400");
      }

      if (relPath === "app/pricing/page.tsx") {
        expect(codeOnly).toMatch(
          /border border-accent-400 bg-accent-600 rounded-full[\s\S]*Most Popular/
        );
        const mailtoAnchors = pageAnchors.filter((attrs) =>
          attrs.includes("SUPPORT_MAILTO_HREF")
        );
        expect(mailtoAnchors).toHaveLength(1);
        expect(mailtoAnchors[0]).toContain("min-h-[44px]");
        expect(mailtoAnchors[0]).toContain("min-w-[44px]");
        expect(mailtoAnchors[0]).toContain("break-all");
        expect(mailtoAnchors[0]).not.toContain('target="_blank"');
      }
    }

    // SSR DOM-ID & dynamic pricing parity on all Batch 4 hub/landing/detail routes
    const compareHubHtml = renderToStaticMarkup(
      createElement(compareHubRoute.default)
    );
    const compareHubIds = [...compareHubHtml.matchAll(/\bid="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(compareHubIds).toContain("main-content");
    expect(compareHubIds).toContain("interactive-tools");
    expect(new Set(compareHubIds).size).toBe(compareHubIds.length);
    expect(compareHubHtml).toContain("/compare/hustlemail-vs-ionos-mail");
    expect(compareHubHtml).toContain("HustleMail vs IONOS Mail");
    expect(compareHubHtml).toContain("Start Pro ($8/mo)");

    const useCasesHubHtml = renderToStaticMarkup(
      createElement(useCasesHubRoute.default)
    );
    const useCasesHubIds = [
      ...useCasesHubHtml.matchAll(/\bid="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(useCasesHubIds).toContain("main-content");
    expect(useCasesHubIds).toContain("interactive-tools");
    expect(new Set(useCasesHubIds).size).toBe(useCasesHubIds.length);
    expect(useCasesHubHtml).toContain(
      "/use-cases/education-and-training-academy-domain-inboxes"
    );
    expect(useCasesHubHtml).toContain(
      "Education &amp; Training Academy Domain Inboxes"
    );
    expect(useCasesHubHtml).toContain("Start Pro ($8/mo)");

    const pricingBatch4Html = renderToStaticMarkup(
      createElement(pricingPageRoute.default)
    );
    const pricingBatch4Ids = [
      ...pricingBatch4Html.matchAll(/\bid="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(pricingBatch4Ids).toContain("main-content");
    expect(pricingBatch4Ids).toContain("estimator");
    expect(new Set(pricingBatch4Ids).size).toBe(pricingBatch4Ids.length);
    expect(pricingBatch4Html).toContain("$8");
    expect(pricingBatch4Html).toContain("$80");
    expect(pricingBatch4Html).toContain("mailto:support@hustlelaunch.com");

    const docsBatch4Html = renderToStaticMarkup(
      createElement(docsPageRoute.default)
    );
    const docsBatch4Ids = [...docsBatch4Html.matchAll(/\bid="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(docsBatch4Ids).toContain("main-content");
    expect(docsBatch4Ids).toContain("playground");
    expect(docsBatch4Ids).toContain("interactive-tools");
    expect(new Set(docsBatch4Ids).size).toBe(docsBatch4Ids.length);

    // Site-wide 100% public marketing TSX WCAG 1.4.11 border/divider lock (dynamic discovery)
    const collectPublicPageTsx = (dirRel) => {
      const found = [];
      const absDir = join(WEB_ROOT, dirRel);
      for (const entry of readdirSync(absDir, { withFileTypes: true })) {
        const relChild = `${dirRel}/${entry.name}`;
        if (entry.isDirectory()) {
          found.push(...collectPublicPageTsx(relChild));
        } else if (entry.isFile() && entry.name === "page.tsx") {
          found.push(relChild);
        }
      }
      return found;
    };
    const allPublicMarketingTsx = [
      ...readdirSync(join(WEB_ROOT, "components/marketing"))
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => `components/marketing/${f}`),
      "app/page.tsx",
      ...collectPublicPageTsx("app/pricing"),
      ...collectPublicPageTsx("app/docs"),
      ...collectPublicPageTsx("app/compare"),
      ...collectPublicPageTsx("app/use-cases"),
      ...collectPublicPageTsx("app/demo"),
      ...collectPublicPageTsx("app/privacy"),
      ...collectPublicPageTsx("app/terms"),
    ];
    expect(allPublicMarketingTsx.length).toBeGreaterThanOrEqual(29);
    const LOW_CONTRAST_SITEWIDE_BORDER_RE =
      /border-white\/(?:5|10|15|20|30)|divide-white\/(?:5|10|15|20|30)|border-zinc-(?:600|700|800)|divide-zinc-(?:600|700|800)|border-accent-400\/(?:25|30|35|40|50|60)|border-accent-500\/(?:20|30|40|50|60|70)|border-accent-600|border-(?:emerald|amber|rose|sky)-400\/(?:25|30|35|40|50|60)/;
    for (const relPath of allPublicMarketingTsx) {
      const codeOnly = stripComments(
        readFileSync(join(WEB_ROOT, relPath), "utf8")
      );
      expect(LOW_CONTRAST_SITEWIDE_BORDER_RE.test(codeOnly)).toBe(false);
    }
  });
});

describe("AI / AEO public/llms.txt structure, URL parity, and factual accuracy", () => {
  test("llms.txt covers all 63 canonical public URLs, /docs, /docs/dns, /docs/spam-and-routing, /docs/deliverability, /docs/security, /docs/self-hosting, /docs/api, /docs/cli, settled tiers, accurate architecture, and zero disallowed or forbidden references", () => {
    const llmsPath = join(WEB_ROOT, "public/llms.txt");
    expect(existsSync(llmsPath)).toBe(true);
    const content = readFileSync(llmsPath, "utf8");

    expect(content.startsWith("# HustleMail")).toBe(true);
    expect(content).not.toMatch(/<script|<\/?[a-z][^>]*>/i);
    expect(content).not.toMatch(/michael/i);

    // Every canonical sitemap URL + sitemap.xml + GitHub repo must appear
    for (const entry of sitemap()) {
      expect(content).toContain(`(${entry.url})`);
    }
    expect(content).toContain(`(${SITE_URL}/docs/dns)`);
    expect(content).toContain(`(${SITE_URL}/docs/spam-and-routing)`);
    expect(content).toContain(`(${SITE_URL}/docs/deliverability)`);
    expect(content).toContain(`(${SITE_URL}/docs/security)`);
    expect(content).toContain(`(${SITE_URL}/docs/self-hosting)`);
    expect(content).toContain(`(${SITE_URL}/docs/api)`);
    expect(content).toContain(`(${SITE_URL}/docs/cli)`);
    expect(content).toContain(`(${SITE_URL}/sitemap.xml)`);
    expect(content).toContain(`(${GITHUB_REPO_URL})`);

    // Settled pricing & honest roadmap parity
    expect(content).toContain("$0/mo");
    expect(content).toContain("$8/month");
    expect(content).toContain("$80/domain/month");
    expect(content).toContain("MIT");
    expect(content).toMatch(/shared Resend IP pool/i);
    expect(content).toMatch(/IMAP proxy/i);
    expect(content).toMatch(/dedicated IP warming/i);
    // Must accurately note Cloudflare Workers do NOT run SMTP ingress
    expect(content).toMatch(/Cloudflare Workers.*do not support port-25/i);

    // Every extracted https:// URL in llms.txt must pass isSafeHref, stay outside Clerk proxy & robots disallow
    const robotsResult = robots();
    const rules = Array.isArray(robotsResult.rules)
      ? robotsResult.rules[0]
      : robotsResult.rules;
    const disallow = Array.isArray(rules.disallow)
      ? rules.disallow
      : [rules.disallow];

    const urlMatches = content.match(/https:\/\/[^\s)]+/g) ?? [];
    expect(urlMatches.length).toBeGreaterThanOrEqual(65);
    expect(content).toContain("all 63 public HTML URLs");
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-ionos-mail)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/education-and-training-academy-domain-inboxes)`
    );
    expect(content).toContain("#interactive-tools");
    const useCasesLlmsLine = content
      .split("\n")
      .find((line) => line.includes(`(${SITE_URL}/use-cases)`));
    expect(useCasesLlmsLine).toBeDefined();
    expect(useCasesLlmsLine).toContain("#interactive-tools");
    expect(content).toContain("Copy Markdown spec");
    expect(content).toContain("Copy Markdown checklist");
    expect(content).toContain("Copy Markdown trace");
    expect(content).toContain("Copy Markdown brief");
    expect(content).toContain("10/10 interactive Markdown exporters");
    // Per-line verification for /docs/dns, /docs/spam-and-routing, /docs/deliverability, /docs/security & /docs/cli Markdown exporters
    const dnsLlmsLine = content
      .split("\n")
      .find((line) => line.includes(`(${SITE_URL}/docs/dns)`));
    expect(dnsLlmsLine).toBeDefined();
    expect(dnsLlmsLine).toContain("Copy Markdown spec");
    expect(dnsLlmsLine).toContain("#formatter");
    const srLlmsLine = content
      .split("\n")
      .find((line) => line.includes(`(${SITE_URL}/docs/spam-and-routing)`));
    expect(srLlmsLine).toBeDefined();
    expect(srLlmsLine).toContain("Copy Markdown trace");
    expect(srLlmsLine).toContain("#simulator");
    const dlvLlmsLine = content
      .split("\n")
      .find((line) => line.includes(`(${SITE_URL}/docs/deliverability)`));
    expect(dlvLlmsLine).toBeDefined();
    expect(dlvLlmsLine).toContain("Copy Markdown trace");
    expect(dlvLlmsLine).toContain("#outbound-deliverability-simulator");
    const secLlmsLine = content
      .split("\n")
      .find((line) => line.includes(`(${SITE_URL}/docs/security)`));
    expect(secLlmsLine).toBeDefined();
    expect(secLlmsLine).toContain("Copy Markdown brief");
    expect(secLlmsLine).toContain("#security-architecture-inspector");
    const cliLlmsLine = content
      .split("\n")
      .find((line) => line.includes(`(${SITE_URL}/docs/cli)`));
    expect(cliLlmsLine).toBeDefined();
    expect(cliLlmsLine).toContain("Copy Markdown");
    expect(cliLlmsLine).toContain("#cli-command-builder");
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-titan-email)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/events-and-hospitality-venue-inboxes)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-namecheap-private-email)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/nonprofit-and-community-org-domain-inboxes)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-rackspace-email)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/logistics-and-supply-chain-ops-inboxes)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-aws-ses-inbound)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/legal-and-finance-ops-inbox-routing)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-mailgun-routes)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/customer-onboarding-and-lifecycle-email-ops)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-purelymail-for-domains)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/incident-response-and-oncall-alert-inboxes)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-mxroute-for-domains)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/security-and-compliance-domain-email)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/self-hosted-oss-vs-managed-pro-email)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/custom-domain-email-vs-gmail-aliases)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-cloudflare-email-routing)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-improvmx-forwarding)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-forwardemail)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-fastmail-for-teams)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-zoho-mail-for-teams)`
    );
    expect(content).toContain(
      `(${SITE_URL}/compare/hustlemail-vs-migadu-for-domains)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/saas-transactional-and-team-domain-email)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/consultants-and-fractional-executives)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/ecommerce-and-local-business-domain-email)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/open-source-maintainers-and-dev-communities)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/bootstrapped-saas-and-micro-acquisitions)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/ai-agent-and-automation-inboxes)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/dev-agencies-and-client-handovers)`
    );
    expect(content).toContain(
      `(${SITE_URL}/use-cases/startup-domain-email-migration)`
    );
    expect(content).toContain("shareable scenario deep-links");
    expect(content).toContain("#playground");
    expect(content).toContain("#dns-checklist");
    expect(content).toContain("#formatter");
    expect(content).toContain("#simulator");
    expect(content).toContain("#outbound-deliverability-simulator");
    expect(content).toContain("#cli-command-builder");
    expect(content).toContain("#api-webhook-reference-builder");
    expect(content).toContain("#security-architecture-inspector");
    expect(content).toContain("all 14 CLI environment variables");
    expect(content).not.toContain("all 12 CLI environment variables");
    expect(content).not.toContain("hustlemail.app");
    expect(content).toContain("mail.hustlelaunch.com");
    expect(content).toContain("parseMailConfig()");
    for (const rawUrl of urlMatches) {
      expect(isSafeHref(rawUrl)).toBe(true);
      if (rawUrl.startsWith(SITE_URL)) {
        const pathname = new URL(rawUrl).pathname;
        expect(
          unstable_doesMiddlewareMatch({ config: proxyConfig, url: pathname })
        ).toBe(false);
        expect(
          disallow.some(
            (prefix) => pathname === prefix || pathname.startsWith(prefix)
          )
        ).toBe(false);
      }
    }

    // Zero disallowed private/auth/API routes anywhere in llms.txt
    expect(content).not.toMatch(/\/(?:sign-in|sign-up|dashboard|mail\/|api\/)/);
  });
});

describe("public isolation, link hygiene, and content compliance", () => {
  const PUBLIC_ENTRYPOINTS = [
    "app/layout.tsx",
    "app/page.tsx",
    "app/pricing/page.tsx",
    "app/pricing/opengraph-image.tsx",
    "app/pricing/twitter-image.tsx",
    "app/docs/page.tsx",
    "app/docs/opengraph-image.tsx",
    "app/docs/twitter-image.tsx",
    "app/docs/dns/page.tsx",
    "app/docs/dns/opengraph-image.tsx",
    "app/docs/dns/twitter-image.tsx",
    "app/docs/spam-and-routing/page.tsx",
    "app/docs/spam-and-routing/opengraph-image.tsx",
    "app/docs/spam-and-routing/twitter-image.tsx",
    "app/docs/deliverability/page.tsx",
    "app/docs/deliverability/opengraph-image.tsx",
    "app/docs/deliverability/twitter-image.tsx",
    "app/docs/security/page.tsx",
    "app/docs/security/opengraph-image.tsx",
    "app/docs/security/twitter-image.tsx",
    "app/docs/self-hosting/page.tsx",
    "app/docs/self-hosting/opengraph-image.tsx",
    "app/docs/self-hosting/twitter-image.tsx",
    "app/docs/api/page.tsx",
    "app/docs/api/opengraph-image.tsx",
    "app/docs/api/twitter-image.tsx",
    "app/docs/cli/page.tsx",
    "app/docs/cli/opengraph-image.tsx",
    "app/docs/cli/twitter-image.tsx",
    "app/compare/page.tsx",
    "app/compare/[slug]/page.tsx",
    "app/compare/opengraph-image.tsx",
    "app/compare/twitter-image.tsx",
    "app/compare/[slug]/opengraph-image.tsx",
    "app/compare/[slug]/twitter-image.tsx",
    "app/use-cases/page.tsx",
    "app/use-cases/[slug]/page.tsx",
    "app/use-cases/opengraph-image.tsx",
    "app/use-cases/twitter-image.tsx",
    "app/use-cases/[slug]/opengraph-image.tsx",
    "app/use-cases/[slug]/twitter-image.tsx",
    "app/demo/page.tsx",
    "app/demo/opengraph-image.tsx",
    "app/demo/twitter-image.tsx",
    "app/privacy/page.tsx",
    "app/privacy/opengraph-image.tsx",
    "app/privacy/twitter-image.tsx",
    "app/terms/page.tsx",
    "app/terms/opengraph-image.tsx",
    "app/terms/twitter-image.tsx",
  ];

  function resolveLocalModule(fromFile, specifier) {
    const base = specifier.startsWith("@/")
      ? join(WEB_ROOT, specifier.slice(2))
      : resolve(dirname(fromFile), specifier);
    const candidates = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}.js`,
      `${base}.jsx`,
      join(base, "index.ts"),
      join(base, "index.tsx"),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  }

  function extractImportSpecifiers(source, filePath) {
    if (!/\.(?:tsx?|jsx?|mjs|cjs)$/.test(filePath)) {
      return [];
    }
    const loader = filePath.endsWith(".tsx")
      ? "tsx"
      : filePath.endsWith(".jsx")
        ? "jsx"
        : filePath.endsWith(".js")
          ? "js"
          : "ts";
    const transpiler = new Bun.Transpiler({ loader });
    return transpiler.scanImports(source).map((imp) => imp.path);
  }

  test("transitive import graph from every public page & OG route has ZERO Clerk, Convex, or next/headers imports", () => {
    const FORBIDDEN_PATTERNS = [
      /^@clerk\//,
      /^convex(?:\/|$)/,
      /^next\/headers$/,
      /^@hustlemail\/config(?:\/|$)/,
      /^\.\.\/\.\.\/packages\//,
      /^\.\.\/\.\.\/convex\//,
      /^@\/components\/clerk-provider$/,
      /^@\/components\/convex-provider$/,
      /^@\/lib\/api(?:\/|$)/,
      /^@\/lib\/billing/,
      /^@\/lib\/pro-gate$/,
      /^@\/lib\/sent-receipt$/,
      /^@\/lib\/resend-transition$/,
      /^@\/lib\/convex-api$/,
      /^@\/lib\/domains$/,
    ];
    const FORBIDDEN_RESOLVED_FILES = new Set([
      join(WEB_ROOT, "lib/domains.ts"),
      join(WEB_ROOT, "lib/sent-receipt.ts"),
      join(WEB_ROOT, "lib/resend-transition.ts"),
    ]);

    const visited = new Set();
    const queue = PUBLIC_ENTRYPOINTS.map((rel) => join(WEB_ROOT, rel));

    while (queue.length > 0) {
      const current = queue.shift();
      if (visited.has(current)) continue;
      visited.add(current);

      const src = readFileSync(current, "utf8");
      const specs = extractImportSpecifiers(src, current);
      for (const spec of specs) {
        for (const forbidden of FORBIDDEN_PATTERNS) {
          expect(forbidden.test(spec)).toBe(false);
        }
        if (spec.startsWith("@/") || spec.startsWith(".")) {
          const resolved = resolveLocalModule(current, spec);
          if (resolved) {
            expect(FORBIDDEN_RESOLVED_FILES.has(resolved)).toBe(false);
          }
          if (resolved && !visited.has(resolved)) {
            queue.push(resolved);
          }
        }
      }
    }

    expect(visited.size).toBeGreaterThanOrEqual(PUBLIC_ENTRYPOINTS.length + 5);
  });

  test("public pages and components never use Next.js <Link> or router methods targeting proxy.ts-matched routes", () => {
    const publicUiFiles = [
      ...PUBLIC_ENTRYPOINTS,
      "components/marketing/landing-page.tsx",
      "components/marketing/public-shell.tsx",
      "components/marketing/estimator-scenario-strip.tsx",
      "components/marketing/interactive-tools-hub.tsx",
      "components/marketing/mailbox-estimator.tsx",
      "components/marketing/domain-readiness-checklist.tsx",
      "components/marketing/mail-config-playground.tsx",
      "components/marketing/dns-record-formatter.tsx",
      "components/marketing/routing-spam-simulator.tsx",
      "components/marketing/outbound-deliverability-simulator.tsx",
      "components/marketing/security-architecture-inspector.tsx",
      "components/marketing/self-hosting-readiness-planner.tsx",
      "components/marketing/api-webhook-reference-builder.tsx",
      "components/marketing/cli-command-builder.tsx",
      "components/marketing/acquisition-article.tsx",
    ];

    for (const rel of publicUiFiles) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const linkHrefRe = /<Link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/g;
      let match;
      while ((match = linkHrefRe.exec(src)) !== null) {
        const href = match[1];
        expect(
          unstable_doesMiddlewareMatch({ config: proxyConfig, url: href })
        ).toBe(false);
      }
      expect(src).not.toMatch(/router\.(?:push|prefetch|replace)\s*\(/);
    }
  });

  test("every href across pricing tiers, acquisition catalog, and public components satisfies strict link hygiene", () => {
    for (const tier of PRICING_TIERS) {
      expect(isSafeHref(tier.href)).toBe(true);
      expect(isSafeHref(tier.canonicalOfferUrl)).toBe(true);
    }
    for (const page of [...COMPARE_PAGES, ...USE_CASE_PAGES]) {
      for (const cta of [page.primaryCta, page.secondaryCta]) {
        expect(isSafeHref(cta.href)).toBe(true);
        if (cta.href.startsWith("https://")) {
          expect(Boolean(cta.external)).toBe(true);
        } else {
          expect(Boolean(cta.external)).toBe(false);
        }
      }
      expect([3, 4, 5]).toContain(page.relatedLinks.length);
      for (const rel of page.relatedLinks) {
        expect(isSafeHref(rel.href)).toBe(true);
        expect(rel.href.startsWith("/") && !rel.href.startsWith("//")).toBe(true);
      }
    }

    const tsxFiles = [
      "app/pricing/page.tsx",
      "app/docs/page.tsx",
      "app/docs/dns/page.tsx",
      "app/docs/spam-and-routing/page.tsx",
      "app/docs/deliverability/page.tsx",
      "app/docs/security/page.tsx",
      "app/docs/self-hosting/page.tsx",
      "app/docs/api/page.tsx",
      "app/docs/cli/page.tsx",
      "app/demo/page.tsx",
      "app/compare/page.tsx",
      "app/use-cases/page.tsx",
      "app/privacy/page.tsx",
      "app/terms/page.tsx",
      "components/marketing/public-shell.tsx",
      "components/marketing/estimator-scenario-strip.tsx",
      "components/marketing/interactive-tools-hub.tsx",
      "components/marketing/mailbox-estimator.tsx",
      "components/marketing/domain-readiness-checklist.tsx",
      "components/marketing/mail-config-playground.tsx",
      "components/marketing/dns-record-formatter.tsx",
      "components/marketing/routing-spam-simulator.tsx",
      "components/marketing/outbound-deliverability-simulator.tsx",
      "components/marketing/security-architecture-inspector.tsx",
      "components/marketing/self-hosting-readiness-planner.tsx",
      "components/marketing/api-webhook-reference-builder.tsx",
      "components/marketing/cli-command-builder.tsx",
      "components/marketing/acquisition-article.tsx",
      "components/marketing/landing-page.tsx",
    ];

    for (const rel of tsxFiles) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const anchorRe = /<a\b([\s\S]*?)>/g;
      let match;
      while ((match = anchorRe.exec(src)) !== null) {
        const attrs = match[1];
        const staticHref = attrs.match(/\bhref="([^"]+)"/);
        if (staticHref) {
          const href = staticHref[1];
          expect(isSafeHref(href)).toBe(true);
          if (href.startsWith("https://")) {
            expect(attrs).toContain('target="_blank"');
            expect(attrs).toContain('rel="noopener noreferrer"');
          }
          if (href.startsWith("mailto:")) {
            expect(attrs).not.toContain('target="_blank"');
          }
          continue;
        }
        const dynamicHref = attrs.match(/\bhref=\{([^}]+)\}/);
        if (dynamicHref) {
          const expr = dynamicHref[1].trim();
          if (expr === "GITHUB_REPO_URL") {
            expect(attrs).toContain('target="_blank"');
            expect(attrs).toContain('rel="noopener noreferrer"');
          } else if (
            expr === "SUPPORT_MAILTO_HREF" ||
            expr === "MANAGED_CONTACT_HREF"
          ) {
            expect(attrs).not.toContain('target="_blank"');
          } else if (
            expr === "estimate.primaryCta.href" ||
            expr === "estimate.secondaryCta.href"
          ) {
            // Estimator CTAs only target /sign-up* or mailto: (never external https://)
            expect(attrs).not.toContain('target="_blank"');
          } else if (
            /\.(?:href)$/.test(expr) &&
            expr !== "item.href" &&
            expr !== "anchor.href" &&
            !(
              expr === "link.href" &&
              rel === "components/marketing/acquisition-article.tsx"
            )
          ) {
            // Dynamic CTA/tier objects (e.g. cta.href, tier.href, activeDef.primaryCta.href)
            // must conditionally bind target="_blank" + rel="noopener noreferrer" via *.external
            expect(attrs).toMatch(/\.external/);
            expect(attrs).toContain('target: "_blank"');
            expect(attrs).toContain('rel: "noopener noreferrer"');
          }
        }
      }
    }
  });

  test("public data modules, pages, OG cards, and JSON-LD contain zero internal WRR/MRR/ARR leaks, excluded client names, or named competitor pricing", () => {
    const FORBIDDEN_REVENUE_RE = /\b(?:WRR|MRR|ARR)\b|\$700\b/i;
    const FORBIDDEN_CLIENTS_RE =
      /\b(?:jennings|mack['’]?s?\s+shack|king['’]?s?\s+roofing|monarch)\b/i;
    const FORBIDDEN_COMPETITORS_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail)\b/i;

    const filesToScan = [
      "lib/pricing-tiers.ts",
      "lib/mailbox-estimator.ts",
      "lib/interactive-tools-catalog.ts",
      "lib/acquisition-slugs.ts",
      "lib/acquisition-pages.ts",
      "lib/domain-readiness.ts",
      "lib/mail-config-playground.ts",
      "lib/docs-content.ts",
      "lib/spam-routing-engine.ts",
      "lib/spam-routing-playbook.ts",
      "lib/deliverability-engine.ts",
      "lib/deliverability-playbook.ts",
      "lib/security-engine.ts",
      "lib/security-playbook.ts",
      "lib/self-hosting-engine.ts",
      "lib/self-hosting-playbook.ts",
      "lib/api-reference-engine.ts",
      "lib/api-reference-playbook.ts",
      "lib/cli-reference-engine.ts",
      "lib/cli-reference-playbook.ts",
      "lib/json-ld.ts",
      "lib/seo.ts",
      "lib/og-card.tsx",
      "components/marketing/public-shell.tsx",
      "components/marketing/estimator-scenario-strip.tsx",
      "components/marketing/interactive-tools-hub.tsx",
      "components/marketing/mailbox-estimator.tsx",
      "components/marketing/domain-readiness-checklist.tsx",
      "components/marketing/mail-config-playground.tsx",
      "components/marketing/dns-record-formatter.tsx",
      "components/marketing/routing-spam-simulator.tsx",
      "components/marketing/outbound-deliverability-simulator.tsx",
      "components/marketing/security-architecture-inspector.tsx",
      "components/marketing/self-hosting-readiness-planner.tsx",
      "components/marketing/api-webhook-reference-builder.tsx",
      "components/marketing/cli-command-builder.tsx",
      "components/marketing/acquisition-article.tsx",
      "app/page.tsx",
      "app/pricing/page.tsx",
      "app/pricing/opengraph-image.tsx",
      "app/pricing/twitter-image.tsx",
      "app/docs/page.tsx",
      "app/docs/opengraph-image.tsx",
      "app/docs/twitter-image.tsx",
      "app/docs/dns/opengraph-image.tsx",
      "app/docs/dns/twitter-image.tsx",
      "app/docs/spam-and-routing/page.tsx",
      "app/docs/spam-and-routing/opengraph-image.tsx",
      "app/docs/spam-and-routing/twitter-image.tsx",
      "app/docs/deliverability/page.tsx",
      "app/docs/deliverability/opengraph-image.tsx",
      "app/docs/deliverability/twitter-image.tsx",
      "app/docs/security/page.tsx",
      "app/docs/security/opengraph-image.tsx",
      "app/docs/security/twitter-image.tsx",
      "app/docs/self-hosting/page.tsx",
      "app/docs/self-hosting/opengraph-image.tsx",
      "app/docs/self-hosting/twitter-image.tsx",
      "app/docs/api/page.tsx",
      "app/docs/api/opengraph-image.tsx",
      "app/docs/api/twitter-image.tsx",
      "app/docs/cli/page.tsx",
      "app/docs/cli/opengraph-image.tsx",
      "app/docs/cli/twitter-image.tsx",
      "app/compare/page.tsx",
      "app/compare/[slug]/page.tsx",
      "app/compare/opengraph-image.tsx",
      "app/compare/twitter-image.tsx",
      "app/compare/[slug]/opengraph-image.tsx",
      "app/compare/[slug]/twitter-image.tsx",
      "app/use-cases/page.tsx",
      "app/use-cases/[slug]/page.tsx",
      "app/use-cases/opengraph-image.tsx",
      "app/use-cases/twitter-image.tsx",
      "app/use-cases/[slug]/opengraph-image.tsx",
      "app/use-cases/[slug]/twitter-image.tsx",
      "app/demo/page.tsx",
      "app/demo/opengraph-image.tsx",
      "app/demo/twitter-image.tsx",
      "app/privacy/page.tsx",
      "app/privacy/opengraph-image.tsx",
      "app/privacy/twitter-image.tsx",
      "app/terms/page.tsx",
      "app/terms/opengraph-image.tsx",
      "app/terms/twitter-image.tsx",
      "public/llms.txt",
    ];

    const FORBIDDEN_UNSCOPED_COMPETITORS_RE =
      /\b(?:google\s+workspace|microsoft\s+365|proton\s*mail)\b/i;
    const FORBIDDEN_EXCEPT_FASTMAIL_RE =
      /\b(?:google\s+workspace|microsoft\s+365|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail)\b/i;
    const FORBIDDEN_EXCEPT_ZOHO_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|proton\s*mail)\b/i;
    const FORBIDDEN_EXCEPT_MIGADU_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|mxroute|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail)\b/i;
    const FORBIDDEN_EXCEPT_MXROUTE_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail)\b/i;
    const FORBIDDEN_EXCEPT_PURELYMAIL_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|mxroute|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail)\b/i;
    const FORBIDDEN_EXCEPT_MAILGUN_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|mxroute|purelymail|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail)\b/i;
    const FORBIDDEN_EXCEPT_POSTMARK_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|mxroute|purelymail|mailgun|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail)\b/i;
    const FORBIDDEN_EXCEPT_SENDGRID_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|mxroute|purelymail|mailgun|postmark|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail)\b/i;
    const FORBIDDEN_EXCEPT_AWS_SES_INBOUND_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|zoho\s+mail|proton\s*mail|cloudflare\s+email\s+routing|improvmx|forward\s*email|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet)\b/i;
    const FORBIDDEN_EXCEPT_AMAZON_WORKMAIL_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail|cloudflare\s+email\s+routing|improvmx|forward\s*email)\b/i;
    const FORBIDDEN_EXCEPT_RACKSPACE_EMAIL_RE =
      /\b(?:google\s+workspace|microsoft\s+365|office\s+365|hosted\s+exchange|microsoft\s+exchange|outlook|fastmail|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail|cloudflare\s+email\s+routing|improvmx|forward\s*email)\b/i;
    const FORBIDDEN_EXCEPT_NAMECHEAP_PRIVATE_EMAIL_RE =
      /\b(?:google\s+workspace|microsoft\s+365|office\s+365|hosted\s+exchange|microsoft\s+exchange|outlook|fastmail|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail|cloudflare\s+email\s+routing|improvmx|forward\s*email)\b/i;
    const FORBIDDEN_EXCEPT_TITAN_EMAIL_RE =
      /\b(?:google\s+workspace|microsoft\s+365|office\s+365|hosted\s+exchange|microsoft\s+exchange|outlook|fastmail|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail|cloudflare\s+email\s+routing|improvmx|forward\s*email|hostinger|hostgator|bluehost|wordpress\.com|name\.com|godaddy|network\s+solutions|flock|radix)\b/i;
    const FORBIDDEN_EXCEPT_IONOS_MAIL_RE =
      /\b(?:google\s+workspace|microsoft\s+365|office\s+365|hosted\s+exchange|microsoft\s+exchange|outlook|fastmail|migadu|mxroute|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|zoho\s+mail|proton\s*mail|cloudflare\s+email\s+routing|improvmx|forward\s*email|1&1|1and1|united\s+internet|strato|fasthosts|arsys|gmx|web\.de|mail\.com|open-xchange|hostinger|hostgator|bluehost|wordpress\.com|name\.com|godaddy|network\s+solutions)\b/i;
    const COMPETITOR_SCOPED_FILES = new Set([
      "lib/acquisition-slugs.ts",
      "lib/acquisition-pages.ts",
      "public/llms.txt",
    ]);
    const FORBIDDEN_NON_MIGRATION_COMPETITORS_RE =
      /\b(?:migadu|mxroute|purelymail|mailgun|postmark|sendgrid|aws\s+ses\s+inbound|amazon\s+ses\s+inbound|ses\s+receipt\s+rules?|amazon\s+workmail|aws\s+workmail|workmail|rackspace(?:\s+(?:email|webmail))?|namecheap(?:'s)?\s+private\s+email|privateemail(?:\.com)?|jellyfish|titan(?:\s+(?:email|mail))?|titan\.email|flockmail(?:\.com)?|flock\.com|neo\.space|ionos(?:\s+(?:mail|email|webmail))?|1&1|1and1|united\s+internet|zoho\s+mail|proton\s*mail)\b/i;
    const ALLOWED_DOLLAR_LITERALS = new Set(["$0", "$8", "$80"]);
    const FORBIDDEN_MIGRATION_PRICING_RE =
      /\b(?:USD|price|pricing|cost|cheaper|per[- ]seat|per[- ]user|\/mo(?:nth)?|billing)\b|\$/i;
    const FORBIDDEN_EXTENDED_COMPLIANCE_RE =
      /\b(?:SOC\s*[123]|ISO(?:\/IEC)?\s*270(?:01|17|18)|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|EEOC|OFCCP|HITRUST|FIPS\s*140|BAA|E2EE|end-to-end\s+encrypt\w*|zero[- ]knowledge|(?:audit-)?certified)\b/i;
    const FORBIDDEN_SLA_CLAIMS_RE =
      /(?:\b99\.9+%|\b(?:four\s+nines|five\s+nines|guaranteed\s+(?:uptime|delivery|paging)|pagerduty|opsgenie|victorops)\b)/i;

    for (const rel of filesToScan) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      expect(FORBIDDEN_REVENUE_RE.test(src)).toBe(false);
      expect(FORBIDDEN_CLIENTS_RE.test(src)).toBe(false);
      if (COMPETITOR_SCOPED_FILES.has(rel)) {
        expect(FORBIDDEN_UNSCOPED_COMPETITORS_RE.test(src)).toBe(false);
      } else {
        expect(FORBIDDEN_COMPETITORS_RE.test(src)).toBe(false);
      }
    }

    // Strict 14-way per-page mutual exclusion across Fastmail, Zoho Mail, Migadu, MXroute, Purelymail, Mailgun, Postmark, SendGrid, AWS SES Inbound, Amazon WorkMail, Rackspace Email, Namecheap Private Email, Titan Email & IONOS Mail; all other pages/hubs forbid all competitors
    for (const nonScopedPayload of [
      JSON.stringify(COMPARE_HUB_FAQS),
      JSON.stringify(USE_CASES_HUB_META),
      JSON.stringify(USE_CASES_HUB_FAQS),
      ...COMPARE_PAGES.filter(
        (p) =>
          p.slug !== "hustlemail-vs-fastmail-for-teams" &&
          p.slug !== "hustlemail-vs-zoho-mail-for-teams" &&
          p.slug !== "hustlemail-vs-migadu-for-domains" &&
          p.slug !== "hustlemail-vs-mxroute-for-domains" &&
          p.slug !== "hustlemail-vs-purelymail-for-domains" &&
          p.slug !== "hustlemail-vs-mailgun-routes" &&
          p.slug !== "hustlemail-vs-postmark-inbound" &&
          p.slug !== "hustlemail-vs-sendgrid-inbound-parse" &&
          p.slug !== "hustlemail-vs-aws-ses-inbound" &&
          p.slug !== "hustlemail-vs-amazon-workmail" &&
          p.slug !== "hustlemail-vs-rackspace-email" &&
          p.slug !== "hustlemail-vs-namecheap-private-email" &&
          p.slug !== "hustlemail-vs-titan-email" &&
          p.slug !== "hustlemail-vs-ionos-mail"
      ).map((p) => JSON.stringify(p)),
      ...USE_CASE_PAGES.map((p) => JSON.stringify(p)),
    ]) {
      expect(FORBIDDEN_COMPETITORS_RE.test(nonScopedPayload)).toBe(false);
    }

    const COMPETITOR_DOMAINS_RE =
      /fastmail\.com|zoho\.com|zohomail\.com|zoho\.eu|zoho\.in|migadu\.com|mxroute\.com|mxroute\.net|mxrouting\.net|purelymail\.com|purelymail\.net|mailgun\.com|mailgun\.org|mailgun\.net|postmarkapp\.com|postmark\.com|postmark\.net|wildbit\.com|activecampaign\.com|sendgrid\.com|sendgrid\.net|twilio\.com|rackspace\.com|rackspace\.net|rackspace\.co\.uk|emailsrvr\.com|apps\.rackspace\.com|namecheap\.com|privateemail\.com|registrar-servers\.com|titan\.email|flockmail\.com|flock\.com|neo\.space|ionos\.com|ionos\.co\.uk|ionos\.de|ionos\.fr|ionos\.es|ionos\.ca|webmail\.ionos\.com|1and1\.com|1and1\.co\.uk|1and1\.de|perfora\.net|kundenserver\.de/i;
    const COMPETITOR_DOMAINS_AND_CURRENCY_RE =
      /fastmail\.com|zoho\.com|zohomail\.com|zoho\.eu|zoho\.in|migadu\.com|mxroute\.com|mxroute\.net|mxrouting\.net|purelymail\.com|purelymail\.net|mailgun\.com|mailgun\.org|mailgun\.net|postmarkapp\.com|postmark\.com|postmark\.net|wildbit\.com|activecampaign\.com|sendgrid\.com|sendgrid\.net|twilio\.com|rackspace\.com|rackspace\.net|rackspace\.co\.uk|emailsrvr\.com|apps\.rackspace\.com|namecheap\.com|privateemail\.com|registrar-servers\.com|titan\.email|flockmail\.com|flock\.com|neo\.space|ionos\.com|ionos\.co\.uk|ionos\.de|ionos\.fr|ionos\.es|ionos\.ca|webmail\.ionos\.com|1and1\.com|1and1\.co\.uk|1and1\.de|perfora\.net|kundenserver\.de|gmail\.com|[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/i;

    const fastmailPageJson = JSON.stringify(
      getComparePage("hustlemail-vs-fastmail-for-teams")
    );
    expect(FORBIDDEN_EXCEPT_FASTMAIL_RE.test(fastmailPageJson)).toBe(false);
    expect(fastmailPageJson).not.toMatch(COMPETITOR_DOMAINS_RE);

    const zohoPageJson = JSON.stringify(
      getComparePage("hustlemail-vs-zoho-mail-for-teams")
    );
    expect(FORBIDDEN_EXCEPT_ZOHO_RE.test(zohoPageJson)).toBe(false);
    expect(zohoPageJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);

    const migaduPage = getComparePage("hustlemail-vs-migadu-for-domains");
    expect(migaduPage).toBeDefined();
    expect(migaduPage.defaultEstimatorPreset).toBe("growing-team");
    expect(migaduPage.title.length).toBeLessThanOrEqual(48);
    expect(migaduPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(migaduPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(migaduPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(migaduPage.ogBadges).toHaveLength(3);
    const migaduPageJson = JSON.stringify(migaduPage);
    expect(FORBIDDEN_EXCEPT_MIGADU_RE.test(migaduPageJson)).toBe(false);
    expect(migaduPageJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);

    const mxroutePage = getComparePage("hustlemail-vs-mxroute-for-domains");
    expect(mxroutePage).toBeDefined();
    expect(mxroutePage.defaultEstimatorPreset).toBe("growing-team");
    expect(mxroutePage.title.length).toBeLessThanOrEqual(48);
    expect(mxroutePage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(mxroutePage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(mxroutePage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(mxroutePage.ogBadges).toHaveLength(3);
    const mxroutePageJson = JSON.stringify(mxroutePage);
    expect(FORBIDDEN_EXCEPT_MXROUTE_RE.test(mxroutePageJson)).toBe(false);
    expect(mxroutePageJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);

    const purelymailPage = getComparePage(
      "hustlemail-vs-purelymail-for-domains"
    );
    expect(purelymailPage).toBeDefined();
    expect(purelymailPage.defaultEstimatorPreset).toBe("growing-team");
    expect(purelymailPage.title.length).toBeLessThanOrEqual(48);
    expect(purelymailPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(purelymailPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(purelymailPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(purelymailPage.ogBadges).toHaveLength(3);
    const purelymailPageJson = JSON.stringify(purelymailPage);
    expect(FORBIDDEN_EXCEPT_PURELYMAIL_RE.test(purelymailPageJson)).toBe(false);
    expect(purelymailPageJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);

    const mailgunPage = getComparePage("hustlemail-vs-mailgun-routes");
    expect(mailgunPage).toBeDefined();
    expect(mailgunPage.defaultEstimatorPreset).toBe("growing-team");
    expect(mailgunPage.title.length).toBeLessThanOrEqual(48);
    expect(mailgunPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(mailgunPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(mailgunPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(mailgunPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(mailgunPage.ogBadges).toHaveLength(3);
    const mailgunPageJson = JSON.stringify(mailgunPage);
    expect(FORBIDDEN_EXCEPT_MAILGUN_RE.test(mailgunPageJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(mailgunPageJson)).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(mailgunPageJson)).toBe(false);
    expect(mailgunPageJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);

    const postmarkPage = getComparePage("hustlemail-vs-postmark-inbound");
    expect(postmarkPage).toBeDefined();
    expect(postmarkPage.defaultEstimatorPreset).toBe("growing-team");
    expect(postmarkPage.title.length).toBeLessThanOrEqual(48);
    expect(postmarkPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(postmarkPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(postmarkPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(postmarkPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(postmarkPage.ogBadges).toHaveLength(3);
    const postmarkPageJson = JSON.stringify(postmarkPage);
    expect(FORBIDDEN_EXCEPT_POSTMARK_RE.test(postmarkPageJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(postmarkPageJson)).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(postmarkPageJson)).toBe(false);
    expect(postmarkPageJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);

    const sendgridPage = getComparePage("hustlemail-vs-sendgrid-inbound-parse");
    expect(sendgridPage).toBeDefined();
    expect(sendgridPage.defaultEstimatorPreset).toBe("growing-team");
    expect(sendgridPage.title.length).toBeLessThanOrEqual(48);
    expect(sendgridPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(sendgridPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(sendgridPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(sendgridPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(sendgridPage.ogBadges).toHaveLength(3);
    const sendgridPageJson = JSON.stringify(sendgridPage);
    expect(FORBIDDEN_EXCEPT_SENDGRID_RE.test(sendgridPageJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(sendgridPageJson)).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(sendgridPageJson)).toBe(false);
    expect(sendgridPageJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);

    const awsSesInboundPage = getComparePage("hustlemail-vs-aws-ses-inbound");
    expect(awsSesInboundPage).toBeDefined();
    expect(awsSesInboundPage.defaultEstimatorPreset).toBe("growing-team");
    expect(awsSesInboundPage.title.length).toBeLessThanOrEqual(48);
    expect(awsSesInboundPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(awsSesInboundPage.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(awsSesInboundPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(awsSesInboundPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(awsSesInboundPage.ogBadges).toHaveLength(3);
    const awsSesInboundPageJson = JSON.stringify(awsSesInboundPage);
    expect(
      FORBIDDEN_EXCEPT_AWS_SES_INBOUND_RE.test(awsSesInboundPageJson)
    ).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(awsSesInboundPageJson)).toBe(
      false
    );
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(awsSesInboundPageJson)).toBe(false);
    expect(awsSesInboundPageJson).not.toMatch(
      COMPETITOR_DOMAINS_AND_CURRENCY_RE
    );
    expect(awsSesInboundPageJson).not.toMatch(
      /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
    );

    const amazonWorkmailPage = getComparePage("hustlemail-vs-amazon-workmail");
    expect(amazonWorkmailPage).toBeDefined();
    expect(amazonWorkmailPage.defaultEstimatorPreset).toBe("growing-team");
    expect(amazonWorkmailPage.title.length).toBeLessThanOrEqual(48);
    expect(amazonWorkmailPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(amazonWorkmailPage.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(amazonWorkmailPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(amazonWorkmailPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(amazonWorkmailPage.ogBadges).toHaveLength(3);
    const amazonWorkmailPageJson = JSON.stringify(amazonWorkmailPage);
    expect(
      FORBIDDEN_EXCEPT_AMAZON_WORKMAIL_RE.test(amazonWorkmailPageJson)
    ).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(amazonWorkmailPageJson)).toBe(
      false
    );
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(amazonWorkmailPageJson)).toBe(false);
    expect(amazonWorkmailPageJson).not.toMatch(
      COMPETITOR_DOMAINS_AND_CURRENCY_RE
    );
    expect(amazonWorkmailPageJson).not.toMatch(
      /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
    );

    const rackspaceEmailPage = getComparePage("hustlemail-vs-rackspace-email");
    expect(rackspaceEmailPage).toBeDefined();
    expect(rackspaceEmailPage.defaultEstimatorPreset).toBe("growing-team");
    expect(rackspaceEmailPage.title.length).toBeLessThanOrEqual(48);
    expect(rackspaceEmailPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(rackspaceEmailPage.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(rackspaceEmailPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(rackspaceEmailPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(rackspaceEmailPage.ogBadges).toHaveLength(3);
    const rackspaceEmailPageJson = JSON.stringify(rackspaceEmailPage);
    expect(
      FORBIDDEN_EXCEPT_RACKSPACE_EMAIL_RE.test(rackspaceEmailPageJson)
    ).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(rackspaceEmailPageJson)).toBe(
      false
    );
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(rackspaceEmailPageJson)).toBe(false);
    expect(rackspaceEmailPageJson).not.toMatch(
      COMPETITOR_DOMAINS_AND_CURRENCY_RE
    );
    expect(rackspaceEmailPageJson).not.toMatch(
      /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
    );

    const namecheapPrivateEmailPage = getComparePage(
      "hustlemail-vs-namecheap-private-email"
    );
    expect(namecheapPrivateEmailPage).toBeDefined();
    expect(namecheapPrivateEmailPage.defaultEstimatorPreset).toBe(
      "growing-team"
    );
    expect(namecheapPrivateEmailPage.title.length).toBeLessThanOrEqual(48);
    expect(namecheapPrivateEmailPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      namecheapPrivateEmailPage.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(
      namecheapPrivateEmailPage.metaDescription.length
    ).toBeLessThanOrEqual(160);
    expect(namecheapPrivateEmailPage.ogSubtitle.length).toBeLessThanOrEqual(
      125
    );
    expect(namecheapPrivateEmailPage.ogBadges).toHaveLength(3);
    const namecheapPrivateEmailPageJson = JSON.stringify(
      namecheapPrivateEmailPage
    );
    expect(
      FORBIDDEN_EXCEPT_NAMECHEAP_PRIVATE_EMAIL_RE.test(
        namecheapPrivateEmailPageJson
      )
    ).toBe(false);
    expect(
      FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(namecheapPrivateEmailPageJson)
    ).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(namecheapPrivateEmailPageJson)).toBe(
      false
    );
    expect(namecheapPrivateEmailPageJson).not.toMatch(
      COMPETITOR_DOMAINS_AND_CURRENCY_RE
    );
    expect(namecheapPrivateEmailPageJson).not.toMatch(
      /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
    );

    const titanEmailPage = getComparePage("hustlemail-vs-titan-email");
    expect(titanEmailPage).toBeDefined();
    expect(titanEmailPage.defaultEstimatorPreset).toBe("growing-team");
    expect(titanEmailPage.title.length).toBeLessThanOrEqual(48);
    expect(titanEmailPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(titanEmailPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(titanEmailPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(titanEmailPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(titanEmailPage.ogBadges).toHaveLength(3);
    const titanEmailPageJson = JSON.stringify(titanEmailPage);
    expect(FORBIDDEN_EXCEPT_TITAN_EMAIL_RE.test(titanEmailPageJson)).toBe(
      false
    );
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(titanEmailPageJson)).toBe(
      false
    );
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(titanEmailPageJson)).toBe(false);
    expect(titanEmailPageJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
    expect(titanEmailPageJson).not.toMatch(
      /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
    );

    const ionosMailPage = getComparePage("hustlemail-vs-ionos-mail");
    expect(ionosMailPage).toBeDefined();
    expect(ionosMailPage.defaultEstimatorPreset).toBe("growing-team");
    expect(ionosMailPage.title.length).toBeLessThanOrEqual(48);
    expect(ionosMailPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(ionosMailPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(ionosMailPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(ionosMailPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(ionosMailPage.ogBadges).toHaveLength(3);
    const ionosMailPageJson = JSON.stringify(ionosMailPage);
    expect(FORBIDDEN_EXCEPT_IONOS_MAIL_RE.test(ionosMailPageJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(ionosMailPageJson)).toBe(
      false
    );
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(ionosMailPageJson)).toBe(false);
    expect(ionosMailPageJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
    expect(ionosMailPageJson).not.toMatch(
      /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
    );

    const startupMigrationPage = getUseCasePage(
      "startup-domain-email-migration"
    );
    expect(startupMigrationPage).toBeDefined();
    expect(startupMigrationPage.defaultEstimatorPreset).toBe("growing-team");
    expect(startupMigrationPage.title.length).toBeLessThanOrEqual(48);
    expect(startupMigrationPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(startupMigrationPage.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(startupMigrationPage.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(startupMigrationPage.ogBadges).toHaveLength(3);
    const startupMigrationJson = JSON.stringify(startupMigrationPage);
    expect(FORBIDDEN_COMPETITORS_RE.test(startupMigrationJson)).toBe(false);
    expect(startupMigrationJson).not.toMatch(
      /fastmail\.com|zoho\.com|migadu\.com|mxroute\.com|mxroute\.net|mxrouting\.net|purelymail\.com|purelymail\.net|mailgun\.com|mailgun\.org|mailgun\.net|[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/i
    );

    const securityCompliancePage = getUseCasePage(
      "security-and-compliance-domain-email"
    );
    expect(securityCompliancePage).toBeDefined();
    expect(securityCompliancePage.defaultEstimatorPreset).toBe("growing-team");
    expect(securityCompliancePage.title.length).toBeLessThanOrEqual(48);
    expect(securityCompliancePage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      securityCompliancePage.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(securityCompliancePage.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(securityCompliancePage.ogBadges).toHaveLength(3);
    const securityComplianceJson = JSON.stringify(securityCompliancePage);
    expect(FORBIDDEN_COMPETITORS_RE.test(securityComplianceJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(securityComplianceJson)).toBe(
      false
    );
    expect(securityComplianceJson).not.toMatch(
      /fastmail\.com|zoho\.com|migadu\.com|mxroute\.com|mxroute\.net|mxrouting\.net|purelymail\.com|purelymail\.net|mailgun\.com|mailgun\.org|mailgun\.net|[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/i
    );

    const incidentOncallPage = getUseCasePage(
      "incident-response-and-oncall-alert-inboxes"
    );
    expect(incidentOncallPage).toBeDefined();
    expect(incidentOncallPage.defaultEstimatorPreset).toBe("growing-team");
    expect(incidentOncallPage.title.length).toBeLessThanOrEqual(48);
    expect(incidentOncallPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(incidentOncallPage.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(incidentOncallPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(incidentOncallPage.ogBadges).toHaveLength(3);
    const incidentOncallJson = JSON.stringify(incidentOncallPage);
    expect(FORBIDDEN_COMPETITORS_RE.test(incidentOncallJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(incidentOncallJson)).toBe(
      false
    );
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(incidentOncallJson)).toBe(false);
    expect(incidentOncallJson).not.toMatch(
      /fastmail\.com|zoho\.com|migadu\.com|mxroute\.com|mxroute\.net|mxrouting\.net|purelymail\.com|purelymail\.net|mailgun\.com|mailgun\.org|mailgun\.net|[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/i
    );

    const onboardingLifecyclePage = getUseCasePage(
      "customer-onboarding-and-lifecycle-email-ops"
    );
    expect(onboardingLifecyclePage).toBeDefined();
    expect(onboardingLifecyclePage.defaultEstimatorPreset).toBe("growing-team");
    expect(onboardingLifecyclePage.title.length).toBeLessThanOrEqual(48);
    expect(onboardingLifecyclePage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      onboardingLifecyclePage.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(onboardingLifecyclePage.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(onboardingLifecyclePage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(onboardingLifecyclePage.ogBadges).toHaveLength(3);
    const onboardingLifecycleJson = JSON.stringify(onboardingLifecyclePage);
    expect(FORBIDDEN_COMPETITORS_RE.test(onboardingLifecycleJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(onboardingLifecycleJson)).toBe(
      false
    );
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(onboardingLifecycleJson)).toBe(false);
    expect(onboardingLifecycleJson).not.toMatch(
      /fastmail\.com|zoho\.com|migadu\.com|mxroute\.com|mxroute\.net|mxrouting\.net|purelymail\.com|purelymail\.net|mailgun\.com|mailgun\.org|mailgun\.net|postmarkapp\.com|postmark\.com|postmark\.net|wildbit\.com|activecampaign\.com|gmail\.com|[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|hubspot|intercom)\b/i
    );

    const b2bPartnerPage = getUseCasePage("b2b-sales-and-partner-inbox-ops");
    expect(b2bPartnerPage).toBeDefined();
    expect(b2bPartnerPage.defaultEstimatorPreset).toBe("growing-team");
    expect(b2bPartnerPage.title.length).toBeLessThanOrEqual(48);
    expect(b2bPartnerPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(b2bPartnerPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(b2bPartnerPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(b2bPartnerPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(b2bPartnerPage.ogBadges).toHaveLength(3);
    const b2bPartnerJson = JSON.stringify(b2bPartnerPage);
    expect(FORBIDDEN_COMPETITORS_RE.test(b2bPartnerJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(b2bPartnerJson)).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(b2bPartnerJson)).toBe(false);
    expect(b2bPartnerJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
    expect(b2bPartnerJson).not.toMatch(
      /\b(?:sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|hubspot|intercom|salesforce|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist)\b/i
    );

    const recruitingPage = getUseCasePage("recruiting-and-hiring-inbox-ops");
    expect(recruitingPage).toBeDefined();
    expect(recruitingPage.defaultEstimatorPreset).toBe("growing-team");
    expect(recruitingPage.title.length).toBeLessThanOrEqual(48);
    expect(recruitingPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(recruitingPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(recruitingPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(recruitingPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(recruitingPage.ogBadges).toHaveLength(3);
    const recruitingJson = JSON.stringify(recruitingPage);
    expect(FORBIDDEN_COMPETITORS_RE.test(recruitingJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(recruitingJson)).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(recruitingJson)).toBe(false);
    expect(recruitingJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
    expect(recruitingJson).not.toMatch(
      /\b(?:greenhouse|lever|ashby|workday|linkedin|indeed|icims|bamboohr|jazzhr|smartrecruiters|recruitee|rippling|gem\.com|seekout|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|hubspot|intercom|salesforce|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist)\b/i
    );

    const legalFinancePage = getUseCasePage(
      "legal-and-finance-ops-inbox-routing"
    );
    expect(legalFinancePage).toBeDefined();
    expect(legalFinancePage.defaultEstimatorPreset).toBe("growing-team");
    expect(legalFinancePage.title.length).toBeLessThanOrEqual(48);
    expect(legalFinancePage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(legalFinancePage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(legalFinancePage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(legalFinancePage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(legalFinancePage.ogBadges).toHaveLength(3);
    const legalFinanceJson = JSON.stringify(legalFinancePage);
    expect(FORBIDDEN_COMPETITORS_RE.test(legalFinanceJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(legalFinanceJson)).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(legalFinanceJson)).toBe(false);
    expect(legalFinanceJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
    expect(legalFinanceJson).not.toMatch(
      /\b(?:quickbooks|xero|netsuite|intuit|freshbooks|bill\.com|docusign|ironclad|pandadoc|juro|coupa|clio|carta|stripe|ramp|brex|sap|workday|salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|amazon\.com|amazonaws\.com|amazonses\.com|workmail)\b/i
    );

    const propertyMgmtPage = getUseCasePage(
      "property-management-and-real-estate-team-inboxes"
    );
    expect(propertyMgmtPage).toBeDefined();
    expect(propertyMgmtPage.defaultEstimatorPreset).toBe("growing-team");
    expect(propertyMgmtPage.title.length).toBeLessThanOrEqual(48);
    expect(propertyMgmtPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(propertyMgmtPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(propertyMgmtPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(propertyMgmtPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(propertyMgmtPage.ogBadges).toHaveLength(3);
    const propertyMgmtJson = JSON.stringify(propertyMgmtPage);
    expect(FORBIDDEN_COMPETITORS_RE.test(propertyMgmtJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(propertyMgmtJson)).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(propertyMgmtJson)).toBe(false);
    expect(propertyMgmtJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
    expect(propertyMgmtJson).not.toMatch(
      /\b(?:appfolio|buildium|yardi|realpage|entrata|rentmanager|propertyware|doorloop|hemlane|avail|turbotenant|rentredi|stessa|guesty|hostaway|hospitable|airbnb|vrbo|zillow|redfin|realtor\.com|costar|apartments\.com|follow\s*up\s*boss|followupboss|dotloop|skyslope|docusign|kvcore|lofty|FHA|RESPA|HUD|MLS|NAR|FAIR\s+HOUSING|salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail)\b/i
    );

    const logisticsOpsPage = getUseCasePage(
      "logistics-and-supply-chain-ops-inboxes"
    );
    expect(logisticsOpsPage).toBeDefined();
    expect(logisticsOpsPage.defaultEstimatorPreset).toBe("growing-team");
    expect(logisticsOpsPage.title.length).toBeLessThanOrEqual(48);
    expect(logisticsOpsPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(logisticsOpsPage.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(logisticsOpsPage.metaDescription.length).toBeLessThanOrEqual(160);
    expect(logisticsOpsPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(logisticsOpsPage.ogBadges).toHaveLength(3);
    const logisticsOpsJson = JSON.stringify(logisticsOpsPage);
    expect(FORBIDDEN_COMPETITORS_RE.test(logisticsOpsJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(logisticsOpsJson)).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(logisticsOpsJson)).toBe(false);
    expect(logisticsOpsJson).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
    expect(logisticsOpsJson).not.toMatch(
      /\b(?:flexport|project44|fourkites|freightos|shipstation|shipbob|fedex|ups|dhl|maersk|samsara|cargowise|descartes|mcleod|turvo|manhattan|truckstop|dat\.com|C-?TPAT|CBP|FMCSA|DOT|HAZMAT|ITAR|EAR|ISO\s*9001|netsuite|sap|oracle|salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com)\b/i
    );

    const nonprofitCommunityPage = getUseCasePage(
      "nonprofit-and-community-org-domain-inboxes"
    );
    expect(nonprofitCommunityPage).toBeDefined();
    expect(nonprofitCommunityPage.defaultEstimatorPreset).toBe("growing-team");
    expect(nonprofitCommunityPage.title.length).toBeLessThanOrEqual(48);
    expect(nonprofitCommunityPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(
      nonprofitCommunityPage.metaDescription.length
    ).toBeGreaterThanOrEqual(120);
    expect(nonprofitCommunityPage.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(nonprofitCommunityPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(nonprofitCommunityPage.ogBadges).toHaveLength(3);
    const nonprofitCommunityJson = JSON.stringify(nonprofitCommunityPage);
    expect(FORBIDDEN_COMPETITORS_RE.test(nonprofitCommunityJson)).toBe(false);
    expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(nonprofitCommunityJson)).toBe(
      false
    );
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(nonprofitCommunityJson)).toBe(false);
    expect(nonprofitCommunityJson).not.toMatch(
      COMPETITOR_DOMAINS_AND_CURRENCY_RE
    );
    expect(nonprofitCommunityJson).not.toMatch(
      /\b(?:501\s*\(?c\)?\s*\(?3\)?|IRS|Form\s+990|tax[- ]exempt\w*|tax[- ]deductible|FEC|CAN-SPAM|nonprofit\s+discount|bloomerang|blackbaud|raiser'?s?\s+edge|little\s+green\s+light|donorbox|classy|givebutter|kindful|neon\s+crm|network\s+for\s+good|everyaction|action\s+network|nationbuilder|zeffy|fundraise\s+up|benevity|constant\s+contact|salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com)\b/i
    );

    const eventsHospitalityPage = getUseCasePage(
      "events-and-hospitality-venue-inboxes"
    );
    expect(eventsHospitalityPage).toBeDefined();
    expect(eventsHospitalityPage.defaultEstimatorPreset).toBe("growing-team");
    expect(eventsHospitalityPage.title.length).toBeLessThanOrEqual(48);
    expect(eventsHospitalityPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(eventsHospitalityPage.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(eventsHospitalityPage.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(eventsHospitalityPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(eventsHospitalityPage.ogBadges).toHaveLength(3);
    const eventsHospitalityPageJson = JSON.stringify(eventsHospitalityPage);
    expect(FORBIDDEN_COMPETITORS_RE.test(eventsHospitalityPageJson)).toBe(
      false
    );
    expect(
      FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(eventsHospitalityPageJson)
    ).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(eventsHospitalityPageJson)).toBe(false);
    expect(eventsHospitalityPageJson).not.toMatch(
      COMPETITOR_DOMAINS_AND_CURRENCY_RE
    );
    expect(eventsHospitalityPageJson).not.toMatch(
      /\b(?:eventbrite|luma|cvent|bizzabo|splash|hopin|ticketmaster|opentable|resy|sevenrooms|toast|tripleseat|honeybook|dubsado|cloudbeds|mews|airbnb|vrbo|booking\.com|expedia|constant\s+contact|salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com)\b/i
    );

    const educationAcademyPage = getUseCasePage(
      "education-and-training-academy-domain-inboxes"
    );
    expect(educationAcademyPage).toBeDefined();
    expect(educationAcademyPage.defaultEstimatorPreset).toBe("growing-team");
    expect(educationAcademyPage.title.length).toBeLessThanOrEqual(48);
    expect(educationAcademyPage.metaTitle.length).toBeLessThanOrEqual(47);
    expect(educationAcademyPage.metaDescription.length).toBeGreaterThanOrEqual(
      120
    );
    expect(educationAcademyPage.metaDescription.length).toBeLessThanOrEqual(
      160
    );
    expect(educationAcademyPage.ogSubtitle.length).toBeLessThanOrEqual(125);
    expect(educationAcademyPage.ogBadges).toHaveLength(3);
    const educationAcademyPageJson = JSON.stringify(educationAcademyPage);
    expect(FORBIDDEN_COMPETITORS_RE.test(educationAcademyPageJson)).toBe(false);
    expect(
      FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(educationAcademyPageJson)
    ).toBe(false);
    expect(FORBIDDEN_SLA_CLAIMS_RE.test(educationAcademyPageJson)).toBe(false);
    expect(educationAcademyPageJson).not.toMatch(
      COMPETITOR_DOMAINS_AND_CURRENCY_RE
    );
    expect(educationAcademyPageJson).not.toMatch(
      /\b(?:FERPA|COPPA|CIPA|Title\s+(?:IV|IX)|FAFSA|SEVIS|HEOA|accredit\w*|canvas|instructure|blackboard|moodle|brightspace|d2l|schoology|powerschool|infinite\s+campus|clever|classlink|google\s+classroom|teachable|thinkific|kajabi|podia|skool|circle\.so|maven|udemy|coursera|edx|ellucian|slate\s+crm|populi|gradescope|turnitin|constant\s+contact|salesforce|hubspot|pipedrive|apollo\.io|instantly|smartlead|outreach\.io|salesloft|lemlist|intercom|sendgrid|postmark|mailchimp|customer\.io|klaviyo|braze|amazon\.com|amazonaws\.com|amazonses\.com|awsapps\.com|workmail|rackspace|emailsrvr\.com)\b/i
    );

    const llmsLines = readFileSync(join(WEB_ROOT, "public/llms.txt"), "utf8").split("\n");
    for (const line of llmsLines) {
      expect(FORBIDDEN_EXTENDED_COMPLIANCE_RE.test(line)).toBe(false);
      expect(FORBIDDEN_SLA_CLAIMS_RE.test(line)).toBe(false);
      if (line.includes("/compare/hustlemail-vs-fastmail-for-teams")) {
        expect(FORBIDDEN_EXCEPT_FASTMAIL_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_RE);
        expect(line).not.toMatch(/[€£₹]|\b(?:AUD|EUR|GBP|INR|CHF)\b/);
      } else if (line.includes("/compare/hustlemail-vs-zoho-mail-for-teams")) {
        expect(FORBIDDEN_EXCEPT_ZOHO_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
      } else if (line.includes("/compare/hustlemail-vs-migadu-for-domains")) {
        expect(FORBIDDEN_EXCEPT_MIGADU_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
      } else if (line.includes("/compare/hustlemail-vs-mxroute-for-domains")) {
        expect(FORBIDDEN_EXCEPT_MXROUTE_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
      } else if (
        line.includes("/compare/hustlemail-vs-purelymail-for-domains")
      ) {
        expect(FORBIDDEN_EXCEPT_PURELYMAIL_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
      } else if (line.includes("/compare/hustlemail-vs-mailgun-routes")) {
        expect(FORBIDDEN_EXCEPT_MAILGUN_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
      } else if (line.includes("/compare/hustlemail-vs-postmark-inbound")) {
        expect(FORBIDDEN_EXCEPT_POSTMARK_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
      } else if (
        line.includes("/compare/hustlemail-vs-sendgrid-inbound-parse")
      ) {
        expect(FORBIDDEN_EXCEPT_SENDGRID_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
      } else if (line.includes("/compare/hustlemail-vs-aws-ses-inbound")) {
        expect(FORBIDDEN_EXCEPT_AWS_SES_INBOUND_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
        );
      } else if (line.includes("/compare/hustlemail-vs-amazon-workmail")) {
        expect(FORBIDDEN_EXCEPT_AMAZON_WORKMAIL_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
        );
      } else if (line.includes("/compare/hustlemail-vs-rackspace-email")) {
        expect(FORBIDDEN_EXCEPT_RACKSPACE_EMAIL_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
        );
      } else if (
        line.includes("/compare/hustlemail-vs-namecheap-private-email")
      ) {
        expect(FORBIDDEN_EXCEPT_NAMECHEAP_PRIVATE_EMAIL_RE.test(line)).toBe(
          false
        );
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
        );
      } else if (line.includes("/compare/hustlemail-vs-titan-email")) {
        expect(FORBIDDEN_EXCEPT_TITAN_EMAIL_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
        );
      } else if (line.includes("/compare/hustlemail-vs-ionos-mail")) {
        expect(FORBIDDEN_EXCEPT_IONOS_MAIL_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail\.aws/i
        );
      } else if (
        line.includes(
          "/use-cases/education-and-training-academy-domain-inboxes"
        )
      ) {
        expect(FORBIDDEN_COMPETITORS_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail|FERPA|COPPA|CIPA|Title\s+(?:IV|IX)|FAFSA|SEVIS|HEOA|accredit\w*|canvas|instructure|blackboard|moodle|brightspace|d2l|schoology|powerschool|teachable|thinkific|kajabi|podia|coursera|udemy|mailchimp|klaviyo|constant\s+contact/i
        );
      } else if (
        line.includes("/use-cases/events-and-hospitality-venue-inboxes")
      ) {
        expect(FORBIDDEN_COMPETITORS_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail|eventbrite|luma|cvent|bizzabo|splash|hopin|ticketmaster|opentable|resy|sevenrooms|toast|tripleseat|honeybook|dubsado|cloudbeds|mews|airbnb|vrbo|booking\.com|expedia|mailchimp|klaviyo|constant\s+contact/i
        );
      } else if (
        line.includes("/use-cases/nonprofit-and-community-org-domain-inboxes")
      ) {
        expect(FORBIDDEN_COMPETITORS_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail|501\s*\(?c\)?\s*\(?3\)?|IRS|Form\s+990|tax[- ]exempt\w*|tax[- ]deductible|bloomerang|blackbaud|donorbox|classy|givebutter|kindful|mailchimp|constant\s+contact/i
        );
      } else if (
        line.includes("/use-cases/legal-and-finance-ops-inbox-routing")
      ) {
        expect(FORBIDDEN_COMPETITORS_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail/i
        );
      } else if (
        line.includes(
          "/use-cases/property-management-and-real-estate-team-inboxes"
        )
      ) {
        expect(FORBIDDEN_COMPETITORS_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail|appfolio|buildium|yardi|zillow|airbnb|vrbo|FHA|RESPA|HUD|MLS|NAR/i
        );
      } else if (
        line.includes("/use-cases/logistics-and-supply-chain-ops-inboxes")
      ) {
        expect(FORBIDDEN_COMPETITORS_RE.test(line)).toBe(false);
        expect(line).not.toMatch(COMPETITOR_DOMAINS_AND_CURRENCY_RE);
        expect(line).not.toMatch(
          /amazon\.com|amazonaws\.com|amazonses\.com|aws\.amazon\.com|awsapps\.com|workmail|flexport|project44|fourkites|freightos|shipstation|shipbob|fedex|ups|dhl|maersk|samsara|cargowise|descartes|mcleod|turvo|C-?TPAT|CBP|FMCSA|DOT|HAZMAT|ITAR|EAR/i
        );
      } else {
        expect(FORBIDDEN_COMPETITORS_RE.test(line)).toBe(false);
      }
    }

    // Scoped dollar-literal, zero-personal-name, and zero-compliance-claim checks on estimator, hub, playground, checklist, acquisition pages, and llms.txt
    for (const rel of [
      "lib/mailbox-estimator.ts",
      "lib/interactive-tools-catalog.ts",
      "components/marketing/mailbox-estimator.tsx",
      "components/marketing/estimator-scenario-strip.tsx",
      "components/marketing/interactive-tools-hub.tsx",
      "lib/mail-config-playground.ts",
      "components/marketing/mail-config-playground.tsx",
      "lib/domain-readiness.ts",
      "components/marketing/domain-readiness-checklist.tsx",
      "lib/acquisition-pages.ts",
      "public/llms.txt",
    ]) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      expect(src).not.toMatch(/michael/i);
      expect(src).not.toMatch(
        /\b(?:SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i
      );
      const dollarMatches = src.match(/(?<!\\)\$\d[\d,.]*/g) ?? [];
      for (const literal of dollarMatches) {
        expect(ALLOWED_DOLLAR_LITERALS.has(literal)).toBe(true);
      }
    }

    // Scoped dollar-literal compliance on /docs/dns, /docs/spam-and-routing & /docs/deliverability
    for (const rel of [
      "lib/dns-playbook.ts",
      "components/marketing/dns-record-formatter.tsx",
      "app/docs/dns/page.tsx",
      "lib/spam-routing-engine.ts",
      "lib/spam-routing-playbook.ts",
      "components/marketing/routing-spam-simulator.tsx",
      "app/docs/spam-and-routing/page.tsx",
      "lib/deliverability-engine.ts",
      "lib/deliverability-playbook.ts",
      "components/marketing/outbound-deliverability-simulator.tsx",
      "app/docs/deliverability/page.tsx",
      "lib/security-engine.ts",
      "lib/security-playbook.ts",
      "components/marketing/security-architecture-inspector.tsx",
      "app/docs/security/page.tsx",
      "lib/self-hosting-engine.ts",
      "lib/self-hosting-playbook.ts",
      "components/marketing/self-hosting-readiness-planner.tsx",
      "app/docs/self-hosting/page.tsx",
      "lib/api-reference-engine.ts",
      "lib/api-reference-playbook.ts",
      "components/marketing/api-webhook-reference-builder.tsx",
      "app/docs/api/page.tsx",
      "lib/cli-reference-engine.ts",
      "lib/cli-reference-playbook.ts",
      "components/marketing/cli-command-builder.tsx",
      "app/docs/cli/page.tsx",
    ]) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      expect(FORBIDDEN_REVENUE_RE.test(src)).toBe(false);
      expect(FORBIDDEN_CLIENTS_RE.test(src)).toBe(false);
      expect(FORBIDDEN_NON_MIGRATION_COMPETITORS_RE.test(src)).toBe(false);
      expect(src).not.toMatch(/michael/i);
      const dollarMatches = src.match(/(?<!\\)\$\d[\d,.]*/g) ?? [];
      for (const literal of dollarMatches) {
        expect(ALLOWED_DOLLAR_LITERALS.has(literal)).toBe(true);
      }
    }

    // Non-migration /docs/dns metadata, OG card, and FAQs stay 100% provider-neutral
    for (const payload of [
      JSON.stringify(DNS_DOCS_OG_CARD),
      DNS_DOCS_OG_ALT,
      JSON.stringify(DNS_DOCS_PAGE_META),
      JSON.stringify(docsDnsPageRoute.metadata),
      JSON.stringify(DNS_DOCS_FAQS),
    ]) {
      expect(FORBIDDEN_REVENUE_RE.test(payload)).toBe(false);
      expect(FORBIDDEN_CLIENTS_RE.test(payload)).toBe(false);
      expect(FORBIDDEN_COMPETITORS_RE.test(payload)).toBe(false);
      expect(payload).not.toMatch(/michael/i);
    }

    // Zero pricing/cost/seat claims inside migration runbook intro & steps
    expect(FORBIDDEN_MIGRATION_PRICING_RE.test(DNS_MIGRATION_INTRO)).toBe(false);
    for (const step of DNS_MIGRATION_STEPS) {
      expect(FORBIDDEN_MIGRATION_PRICING_RE.test(JSON.stringify(step))).toBe(
        false
      );
    }

    const docsDnsJsonLd = serializeJsonLd(
      buildTechArticleJsonLd({
        headline: DNS_DOCS_PAGE_META.headline,
        description: DNS_DOCS_PAGE_META.description,
        path: DNS_DOCS_PAGE_META.path,
        imagePath: DNS_DOCS_PAGE_META.ogImagePath,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Docs", path: "/docs" },
          { name: "DNS & Migration", path: "/docs/dns" },
        ],
        faqs: DNS_DOCS_FAQS,
      })
    );

    const docsSpamRoutingJsonLd = serializeJsonLd(
      buildTechArticleJsonLd({
        headline: SPAM_ROUTING_PAGE_META.headline,
        description: SPAM_ROUTING_PAGE_META.description,
        path: SPAM_ROUTING_PAGE_META.path,
        imagePath: SPAM_ROUTING_PAGE_META.ogImagePath,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Docs", path: "/docs" },
          { name: "Spam & Routing", path: "/docs/spam-and-routing" },
        ],
        faqs: SPAM_ROUTING_FAQS,
      })
    );

    const docsDeliverabilityJsonLd = serializeJsonLd(
      buildTechArticleJsonLd({
        headline: DELIVERABILITY_PAGE_META.headline,
        description: DELIVERABILITY_PAGE_META.description,
        path: DELIVERABILITY_PAGE_META.path,
        imagePath: DELIVERABILITY_PAGE_META.ogImagePath,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Docs", path: "/docs" },
          { name: "Deliverability", path: "/docs/deliverability" },
        ],
        faqs: DELIVERABILITY_FAQS,
      })
    );

    const docsSecurityJsonLd = serializeJsonLd(
      buildTechArticleJsonLd({
        headline: SECURITY_PAGE_META.headline,
        description: SECURITY_PAGE_META.description,
        path: SECURITY_PAGE_META.path,
        imagePath: SECURITY_PAGE_META.ogImagePath,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Docs", path: "/docs" },
          { name: "Security", path: "/docs/security" },
        ],
        faqs: SECURITY_FAQS,
        proficiencyLevel: "Expert",
      })
    );
    expect(docsSecurityJsonLd).not.toMatch(
      /\b(?:SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i
    );

    const docsSelfHostingJsonLd = serializeJsonLd(
      buildTechArticleJsonLd({
        headline: SELF_HOSTING_PAGE_META.headline,
        description: SELF_HOSTING_PAGE_META.description,
        path: SELF_HOSTING_PAGE_META.path,
        imagePath: SELF_HOSTING_PAGE_META.ogImagePath,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Docs", path: "/docs" },
          { name: "Self-Hosting", path: "/docs/self-hosting" },
        ],
        faqs: SELF_HOSTING_FAQS,
        proficiencyLevel: "Expert",
      })
    );
    expect(docsSelfHostingJsonLd).not.toMatch(
      /\b(?:SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i
    );

    const docsApiJsonLd = serializeJsonLd(
      buildTechArticleJsonLd({
        headline: API_DOCS_PAGE_META.headline,
        description: API_DOCS_PAGE_META.description,
        path: API_DOCS_PAGE_META.path,
        imagePath: API_DOCS_PAGE_META.ogImagePath,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Docs", path: "/docs" },
          { name: "API & Webhooks", path: "/docs/api" },
        ],
        faqs: API_DOCS_FAQS,
        proficiencyLevel: "Expert",
      })
    );
    expect(docsApiJsonLd).not.toMatch(
      /\b(?:SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i
    );

    const docsCliJsonLd = serializeJsonLd(
      buildTechArticleJsonLd({
        headline: CLI_DOCS_PAGE_META.headline,
        description: CLI_DOCS_PAGE_META.description,
        path: CLI_DOCS_PAGE_META.path,
        imagePath: CLI_DOCS_PAGE_META.ogImagePath,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Docs", path: "/docs" },
          { name: "CLI Reference", path: "/docs/cli" },
        ],
        faqs: CLI_DOCS_FAQS,
        proficiencyLevel: "Beginner",
      })
    );
    expect(docsCliJsonLd).not.toMatch(
      /\b(?:SOC\s*2|ISO\s*27001|HIPAA|GDPR|PCI(?:-DSS)?|FedRAMP|CCPA|E2EE|end-to-end\s+encrypt\w*|zero-knowledge)\b/i
    );

    const serializedSchemas = [
      serializeJsonLd(buildSoftwareApplicationJsonLd("/")),
      serializeJsonLd(buildSoftwareApplicationJsonLd("/pricing")),
      serializeJsonLd(
        buildTechArticleJsonLd({
          headline: DOCS_PAGE_META.headline,
          description: DOCS_PAGE_META.description,
          path: DOCS_PAGE_META.path,
          imagePath: DOCS_PAGE_META.ogImagePath,
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: "Docs", path: "/docs" },
          ],
          faqs: DOCS_FAQS,
        })
      ),
      docsDnsJsonLd,
      docsSpamRoutingJsonLd,
      docsDeliverabilityJsonLd,
      docsSecurityJsonLd,
      docsSelfHostingJsonLd,
      docsApiJsonLd,
      docsCliJsonLd,
      serializeJsonLd(
        buildCollectionPageJsonLd({
          name: COMPARE_HUB_META.title,
          description: COMPARE_HUB_META.description,
          path: "/compare",
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: "Compare", path: "/compare" },
          ],
          items: COMPARE_PAGES.map((p) => ({
            name: p.title,
            description: p.metaDescription,
            path: `/compare/${p.slug}`,
          })),
          faqs: COMPARE_HUB_FAQS,
        })
      ),
      serializeJsonLd(
        buildCollectionPageJsonLd({
          name: USE_CASES_HUB_META.title,
          description: USE_CASES_HUB_META.description,
          path: "/use-cases",
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: "Use Cases", path: "/use-cases" },
          ],
          items: USE_CASE_PAGES.map((p) => ({
            name: p.title,
            description: p.metaDescription,
            path: `/use-cases/${p.slug}`,
          })),
          faqs: USE_CASES_HUB_FAQS,
        })
      ),
      ...[...COMPARE_PAGES, ...USE_CASE_PAGES].map((page) => {
        const hubPath = page.kind === "compare" ? "/compare" : "/use-cases";
        const pagePath = `${hubPath}/${page.slug}`;
        return serializeJsonLd(
          buildWebPageJsonLd({
            name: page.title,
            description: page.metaDescription,
            path: pagePath,
            breadcrumbs: [
              { name: "Home", path: "/" },
              {
                name: page.kind === "compare" ? "Compare" : "Use Cases",
                path: hubPath,
              },
              { name: page.metaTitle, path: pagePath },
            ],
            faqs: page.faqs,
          })
        );
      }),
    ];

    for (const payload of serializedSchemas) {
      expect(FORBIDDEN_REVENUE_RE.test(payload)).toBe(false);
      expect(FORBIDDEN_CLIENTS_RE.test(payload)).toBe(false);
      if (payload.includes(`"url":"${SITE_URL}/compare"`)) {
        expect(FORBIDDEN_UNSCOPED_COMPETITORS_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-fastmail-for-teams"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_FASTMAIL_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-zoho-mail-for-teams"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_ZOHO_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-migadu-for-domains"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_MIGADU_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-mxroute-for-domains"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_MXROUTE_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-purelymail-for-domains"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_PURELYMAIL_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-mailgun-routes"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_MAILGUN_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-postmark-inbound"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_POSTMARK_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-sendgrid-inbound-parse"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_SENDGRID_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-aws-ses-inbound"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_AWS_SES_INBOUND_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-amazon-workmail"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_AMAZON_WORKMAIL_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-rackspace-email"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_RACKSPACE_EMAIL_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-namecheap-private-email"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_NAMECHEAP_PRIVATE_EMAIL_RE.test(payload)).toBe(
          false
        );
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-titan-email"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_TITAN_EMAIL_RE.test(payload)).toBe(false);
      } else if (
        payload.includes(
          `"url":"${SITE_URL}/compare/hustlemail-vs-ionos-mail"`
        )
      ) {
        expect(FORBIDDEN_EXCEPT_IONOS_MAIL_RE.test(payload)).toBe(false);
      } else {
        expect(FORBIDDEN_COMPETITORS_RE.test(payload)).toBe(false);
      }
    }

    // Explicit zero-personal-name scan across /docs, /docs/dns, hub, playground, formatter, JSON-LD, and llms.txt
    const docsAndLlmsFiles = [
      "lib/interactive-tools-catalog.ts",
      "components/marketing/interactive-tools-hub.tsx",
      "app/docs/page.tsx",
      "app/docs/opengraph-image.tsx",
      "app/docs/twitter-image.tsx",
      "app/docs/dns/page.tsx",
      "app/docs/dns/opengraph-image.tsx",
      "app/docs/dns/twitter-image.tsx",
      "app/docs/spam-and-routing/page.tsx",
      "app/docs/spam-and-routing/opengraph-image.tsx",
      "app/docs/spam-and-routing/twitter-image.tsx",
      "app/docs/deliverability/page.tsx",
      "app/docs/deliverability/opengraph-image.tsx",
      "app/docs/deliverability/twitter-image.tsx",
      "app/docs/security/page.tsx",
      "app/docs/security/opengraph-image.tsx",
      "app/docs/security/twitter-image.tsx",
      "app/docs/self-hosting/page.tsx",
      "app/docs/self-hosting/opengraph-image.tsx",
      "app/docs/self-hosting/twitter-image.tsx",
      "app/docs/api/page.tsx",
      "app/docs/api/opengraph-image.tsx",
      "app/docs/api/twitter-image.tsx",
      "app/docs/cli/page.tsx",
      "app/docs/cli/opengraph-image.tsx",
      "app/docs/cli/twitter-image.tsx",
      "lib/docs-content.ts",
      "lib/mail-config-playground.ts",
      "lib/dns-playbook.ts",
      "lib/spam-routing-engine.ts",
      "lib/spam-routing-playbook.ts",
      "lib/deliverability-engine.ts",
      "lib/deliverability-playbook.ts",
      "lib/security-engine.ts",
      "lib/security-playbook.ts",
      "lib/self-hosting-engine.ts",
      "lib/self-hosting-playbook.ts",
      "lib/api-reference-engine.ts",
      "lib/api-reference-playbook.ts",
      "lib/cli-reference-engine.ts",
      "lib/cli-reference-playbook.ts",
      "components/marketing/mail-config-playground.tsx",
      "components/marketing/dns-record-formatter.tsx",
      "components/marketing/routing-spam-simulator.tsx",
      "components/marketing/outbound-deliverability-simulator.tsx",
      "components/marketing/security-architecture-inspector.tsx",
      "components/marketing/self-hosting-readiness-planner.tsx",
      "components/marketing/api-webhook-reference-builder.tsx",
      "components/marketing/cli-command-builder.tsx",
      "public/llms.txt",
    ];
    for (const rel of docsAndLlmsFiles) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      expect(src).not.toMatch(/michael/i);
    }
    expect(serializedSchemas[2]).not.toMatch(/michael/i);
    expect(docsDnsJsonLd).not.toMatch(/michael/i);
    expect(docsSpamRoutingJsonLd).not.toMatch(/michael/i);
    expect(docsDeliverabilityJsonLd).not.toMatch(/michael/i);
    expect(docsSecurityJsonLd).not.toMatch(/michael/i);
    expect(docsSelfHostingJsonLd).not.toMatch(/michael/i);
    expect(docsApiJsonLd).not.toMatch(/michael/i);
    expect(docsCliJsonLd).not.toMatch(/michael/i);
  });
});
