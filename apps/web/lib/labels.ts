/**
 * Client-safe custom label color palette (WCAG AA dark-surface contrast),
 * label & rule validation, display label resolution, and rule summary formatters.
 */

export const LABEL_COLORS = [
  "indigo",
  "blue",
  "emerald",
  "amber",
  "rose",
  "purple",
  "cyan",
  "zinc",
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

export const MAX_LABELS_PER_MAILBOX = 50;
export const MAX_LABELS_PER_MESSAGE = 20;
export const MAX_LABEL_NAME_CHARS = 40;
export const MAX_RULES_PER_MAILBOX = 25;
export const MAX_RULE_NAME_CHARS = 80;
export const MAX_RULE_CONDITION_CHARS = 200;

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const LABEL_COLOR_SET = new Set<string>(LABEL_COLORS);

export interface LabelColorMeta {
  value: LabelColor;
  label: string;
  dotClass: string;
  swatchClass: string;
  badgeClass: string;
}

export const LABEL_COLOR_META: Record<LabelColor, LabelColorMeta> = {
  indigo: {
    value: "indigo",
    label: "Indigo",
    dotClass: "bg-indigo-400",
    swatchClass: "bg-indigo-500 border-indigo-300",
    badgeClass: "bg-indigo-500/20 text-indigo-200 border-indigo-400/40",
  },
  blue: {
    value: "blue",
    label: "Blue",
    dotClass: "bg-blue-400",
    swatchClass: "bg-blue-500 border-blue-300",
    badgeClass: "bg-blue-500/20 text-blue-200 border-blue-400/40",
  },
  emerald: {
    value: "emerald",
    label: "Emerald",
    dotClass: "bg-emerald-400",
    swatchClass: "bg-emerald-500 border-emerald-300",
    badgeClass: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  },
  amber: {
    value: "amber",
    label: "Amber",
    dotClass: "bg-amber-400",
    swatchClass: "bg-amber-500 border-amber-300",
    badgeClass: "bg-amber-500/20 text-amber-200 border-amber-400/40",
  },
  rose: {
    value: "rose",
    label: "Rose",
    dotClass: "bg-rose-400",
    swatchClass: "bg-rose-500 border-rose-300",
    badgeClass: "bg-rose-500/20 text-rose-200 border-rose-400/40",
  },
  purple: {
    value: "purple",
    label: "Purple",
    dotClass: "bg-purple-400",
    swatchClass: "bg-purple-500 border-purple-300",
    badgeClass: "bg-purple-500/20 text-purple-200 border-purple-400/40",
  },
  cyan: {
    value: "cyan",
    label: "Cyan",
    dotClass: "bg-cyan-400",
    swatchClass: "bg-cyan-500 border-cyan-300",
    badgeClass: "bg-cyan-500/20 text-cyan-200 border-cyan-400/40",
  },
  zinc: {
    value: "zinc",
    label: "Slate",
    dotClass: "bg-zinc-400",
    swatchClass: "bg-zinc-500 border-zinc-300",
    badgeClass: "bg-zinc-500/20 text-zinc-200 border-zinc-400/40",
  },
};

export function isLabelColor(value: unknown): value is LabelColor {
  return typeof value === "string" && LABEL_COLOR_SET.has(value);
}

export function getLabelColorMeta(color?: string | null): LabelColorMeta {
  if (color && isLabelColor(color)) {
    return LABEL_COLOR_META[color];
  }
  return LABEL_COLOR_META.indigo;
}

export function validateLabelNameClient(raw: string): {
  valid: boolean;
  name: string;
  normalizedName: string;
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      name: "",
      normalizedName: "",
      error: "Enter a label name.",
    };
  }
  if (CONTROL_CHAR_RE.test(raw)) {
    return {
      valid: false,
      name: trimmed,
      normalizedName: trimmed.toLowerCase(),
      error: "Label name cannot contain line breaks or control characters.",
    };
  }
  if (trimmed.length > MAX_LABEL_NAME_CHARS) {
    return {
      valid: false,
      name: trimmed,
      normalizedName: trimmed.toLowerCase(),
      error: `Label name must be ${MAX_LABEL_NAME_CHARS} characters or fewer.`,
    };
  }
  return {
    valid: true,
    name: trimmed,
    normalizedName: trimmed.toLowerCase(),
    error: null,
  };
}

export interface LabelLike {
  _id: string;
  name: string;
  color: LabelColor;
}

export interface ResolvedDisplayLabel {
  key: string;
  id?: string;
  name: string;
  badgeClass: string;
  dotClass: string;
}

const LEGACY_LABEL_BADGE_CLASSES: Record<string, { badgeClass: string; dotClass: string }> = {
  work: {
    badgeClass: LABEL_COLOR_META.blue.badgeClass,
    dotClass: LABEL_COLOR_META.blue.dotClass,
  },
  personal: {
    badgeClass: LABEL_COLOR_META.emerald.badgeClass,
    dotClass: LABEL_COLOR_META.emerald.dotClass,
  },
  important: {
    badgeClass: LABEL_COLOR_META.rose.badgeClass,
    dotClass: LABEL_COLOR_META.rose.dotClass,
  },
  updates: {
    badgeClass: LABEL_COLOR_META.amber.badgeClass,
    dotClass: LABEL_COLOR_META.amber.dotClass,
  },
};

/**
 * Resolves custom `labelIds` against live mailbox labels (never rendering raw IDs
 * while loading or after a label is deleted) plus any legacy string `labels`.
 */
export function resolveMessageDisplayLabels(
  message: { labelIds?: readonly string[]; labels?: readonly string[] },
  labelsById?: ReadonlyMap<string, LabelLike>
): ResolvedDisplayLabel[] {
  const out: ResolvedDisplayLabel[] = [];
  const seenNames = new Set<string>();

  if (labelsById && Array.isArray(message.labelIds)) {
    for (const id of message.labelIds) {
      const label = labelsById.get(id);
      if (!label) continue;
      const lower = label.name.toLowerCase();
      if (seenNames.has(lower)) continue;
      seenNames.add(lower);
      const meta = getLabelColorMeta(label.color);
      out.push({
        key: `id:${label._id}`,
        id: label._id,
        name: label.name,
        badgeClass: meta.badgeClass,
        dotClass: meta.dotClass,
      });
    }
  }

  for (const legacy of message.labels ?? []) {
    const clean = legacy.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seenNames.has(lower)) continue;
    seenNames.add(lower);
    const preset = LEGACY_LABEL_BADGE_CLASSES[lower];
    out.push({
      key: `legacy:${lower}`,
      name: clean,
      badgeClass: preset?.badgeClass ?? "bg-zinc-500/20 text-zinc-200 border-border",
      dotClass: preset?.dotClass ?? "bg-zinc-400",
    });
  }

  return out;
}

export type RuleMatchMode = "all" | "any";
export type AttachmentConditionChoice = "any" | "has" | "none";

export interface RuleFormValues {
  name: string;
  enabled: boolean;
  matchMode: RuleMatchMode;
  fromContains: string;
  toContains: string;
  subjectContains: string;
  attachmentChoice: AttachmentConditionChoice;
  applyLabelId: string;
  archive: boolean;
  markRead: boolean;
  star: boolean;
  stopProcessing: boolean;
}

export interface ValidatedRulePayload {
  name: string;
  enabled: boolean;
  matchMode: RuleMatchMode;
  conditions: {
    fromContains?: string;
    toContains?: string;
    subjectContains?: string;
    hasAttachment?: boolean;
  };
  actions: {
    applyLabelId?: string;
    archive?: boolean;
    markRead?: boolean;
    star?: boolean;
  };
  stopProcessing: boolean;
}

export function validateRuleFormValues(input: RuleFormValues): {
  valid: boolean;
  error: string | null;
  value?: ValidatedRulePayload;
} {
  const name = input.name.trim();
  if (!name || CONTROL_CHAR_RE.test(input.name)) {
    return {
      valid: false,
      error: "Enter a rule name without line breaks or control characters.",
    };
  }
  if (name.length > MAX_RULE_NAME_CHARS) {
    return {
      valid: false,
      error: `Rule name must be ${MAX_RULE_NAME_CHARS} characters or fewer.`,
    };
  }

  const fromTrim = input.fromContains.trim();
  const toTrim = input.toContains.trim();
  const subjectTrim = input.subjectContains.trim();

  for (const [label, raw, trimmed] of [
    ["From", input.fromContains, fromTrim],
    ["To", input.toContains, toTrim],
    ["Subject", input.subjectContains, subjectTrim],
  ] as const) {
    if (CONTROL_CHAR_RE.test(raw)) {
      return {
        valid: false,
        error: `${label} condition cannot contain control characters.`,
      };
    }
    if (trimmed.length > MAX_RULE_CONDITION_CHARS) {
      return {
        valid: false,
        error: `${label} condition must be ${MAX_RULE_CONDITION_CHARS} characters or fewer.`,
      };
    }
  }

  const hasAttachment =
    input.attachmentChoice === "has"
      ? true
      : input.attachmentChoice === "none"
        ? false
        : undefined;

  const conditions: ValidatedRulePayload["conditions"] = {
    ...(fromTrim ? { fromContains: fromTrim } : {}),
    ...(toTrim ? { toContains: toTrim } : {}),
    ...(subjectTrim ? { subjectContains: subjectTrim } : {}),
    ...(hasAttachment !== undefined ? { hasAttachment } : {}),
  };

  if (
    !conditions.fromContains &&
    !conditions.toContains &&
    !conditions.subjectContains &&
    conditions.hasAttachment === undefined
  ) {
    return {
      valid: false,
      error: "Add at least one match condition (From, To, Subject, or Attachment).",
    };
  }

  const cleanLabelId = input.applyLabelId.trim() || undefined;
  const actions: ValidatedRulePayload["actions"] = {
    ...(cleanLabelId ? { applyLabelId: cleanLabelId } : {}),
    ...(input.archive ? { archive: true } : {}),
    ...(input.markRead ? { markRead: true } : {}),
    ...(input.star ? { star: true } : {}),
  };

  if (
    !actions.applyLabelId &&
    !actions.archive &&
    !actions.markRead &&
    !actions.star
  ) {
    return {
      valid: false,
      error: "Choose at least one action (Apply label, Archive, Mark read, or Star).",
    };
  }

  return {
    valid: true,
    error: null,
    value: {
      name,
      enabled: Boolean(input.enabled),
      matchMode: input.matchMode === "any" ? "any" : "all",
      conditions,
      actions,
      stopProcessing: Boolean(input.stopProcessing),
    },
  };
}

export function formatRuleConditionsSummary(conditions: {
  fromContains?: string;
  toContains?: string;
  subjectContains?: string;
  hasAttachment?: boolean;
}): string[] {
  const parts: string[] = [];
  if (conditions.fromContains) parts.push(`From contains "${conditions.fromContains}"`);
  if (conditions.toContains) parts.push(`To contains "${conditions.toContains}"`);
  if (conditions.subjectContains) parts.push(`Subject contains "${conditions.subjectContains}"`);
  if (conditions.hasAttachment === true) parts.push("Has attachment");
  if (conditions.hasAttachment === false) parts.push("No attachments");
  return parts;
}

export function formatRuleActionsSummary(
  actions: {
    applyLabelId?: string;
    archive?: boolean;
    markRead?: boolean;
    star?: boolean;
  },
  labelsById?: ReadonlyMap<string, LabelLike>
): string[] {
  const parts: string[] = [];
  if (actions.applyLabelId) {
    const label = labelsById?.get(actions.applyLabelId);
    parts.push(label ? `Apply label "${label.name}"` : "Apply label (removed)");
  }
  if (actions.archive) parts.push("Archive");
  if (actions.markRead) parts.push("Mark as read");
  if (actions.star) parts.push("Star");
  return parts;
}
