/**
 * XSS-safe JSON-LD `<script type="application/ld+json">` server component.
 * Strictly accepts structured objects (never pre-serialized HTML strings) so
 * `serializeJsonLd()` ALWAYS escapes `<`, `>`, `&`, `\u2028`, and `\u2029`.
 * @module components/seo/json-ld
 */

import { serializeJsonLd } from "@/lib/json-ld";

export interface JsonLdProps {
  readonly data: Record<string, unknown>;
}

export function JsonLd({ data }: JsonLdProps) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
