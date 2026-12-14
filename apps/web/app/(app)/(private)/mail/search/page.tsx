/**
 * Live email search page backed by auth-scoped Convex queries
 * (`queries:searchMessages` for subject search, `queries:getMessagesByMailbox` for
 * operator-only filtering on the most recent 100 messages).
 * Zero mock data; all advertised search operators are implemented and scope is disclosed honestly.
 * @module app/(private)/mail/search/page
 */

"use client";

import { Suspense, useState, useCallback, useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import { Search, X, SlidersHorizontal, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DashboardErrorBoundary,
  DashboardUnauthenticatedState,
} from "@/components/dashboard/dashboard-convex-states";
import {
  MailFallbackNoticeBanner,
  MailFolderLoadingSkeleton,
  MailNoMailboxesState,
  MailUnavailableState,
  useMailWorkspace,
} from "@/components/mail/mail-workspace-provider";
import { MessageList } from "@/components/mail/message-list";
import {
  queriesGetMessagesByMailboxRef,
  queriesSearchMessagesRef,
} from "@/lib/convex-api";
import {
  buildMailRouteHref,
  filterMessageSummaries,
  getMailboxEmailAddress,
  parseMailSearchQuery,
} from "@/lib/mail";

const SEARCH_FILTERS = [
  { token: "from:", example: "from:sender@example.com" },
  { token: "to:", example: "to:recipient@example.com" },
  { token: "subject:", example: "subject:invoice" },
  { token: "label:", example: "label:work" },
  { token: "has:attachment", example: "has:attachment" },
  { token: "is:unread", example: "is:unread" },
  { token: "is:starred", example: "is:starred" },
  { token: "in:trash", example: "in:trash" },
  { token: "in:spam", example: "in:spam" },
  { token: "after:", example: "after:2026-01-01" },
  { token: "before:", example: "before:2026-12-31" },
];

const BASE_QUICK_OPERATOR_CHIPS = [
  "is:unread",
  "is:starred",
  "has:attachment",
];

function SearchLiveInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    isAuthLoading,
    isAuthenticated,
    mailboxesLoading,
    selectedMailbox,
    selectedMailboxId,
    onlyAliases,
    labels,
    labelsById,
  } = useMailWorkspace();

  const quickOperatorChips = useMemo(() => {
    const firstLabel = labels[0];
    if (firstLabel && !/\s/.test(firstLabel.name)) {
      return [
        ...BASE_QUICK_OPERATOR_CHIPS,
        `label:${firstLabel.name.toLowerCase()}`,
      ];
    }
    return BASE_QUICK_OPERATOR_CHIPS;
  }, [labels]);

  const urlQuery = searchParams.get("q") || "";
  const [queryInput, setQueryInput] = useState(urlQuery);

  useEffect(() => {
    setQueryInput(urlQuery);
  }, [urlQuery]);

  const parsedQuery = useMemo(
    () => parseMailSearchQuery(urlQuery),
    [urlQuery]
  );

  const shouldUseSubjectSearch =
    isAuthenticated &&
    Boolean(selectedMailboxId) &&
    Boolean(parsedQuery.subjectQuery);

  const shouldUseOperatorScan =
    isAuthenticated &&
    Boolean(selectedMailboxId) &&
    !parsedQuery.subjectQuery &&
    parsedQuery.hasAnyFilter;

  const searchTrashFilter = parsedQuery.includeTrash
    ? ("only" as const)
    : ("exclude" as const);
  const searchSpamFilter = parsedQuery.includeSpam
    ? ("only" as const)
    : parsedQuery.includeTrash
      ? ("all" as const)
      : ("exclude" as const);

  const subjectResults = useQuery(
    queriesSearchMessagesRef,
    shouldUseSubjectSearch && selectedMailboxId
      ? {
          mailboxId: selectedMailboxId,
          query: parsedQuery.subjectQuery,
          limit: 50,
          trashFilter: searchTrashFilter,
          spamFilter: searchSpamFilter,
        }
      : "skip"
  );

  const recentResults = useQuery(
    queriesGetMessagesByMailboxRef,
    shouldUseOperatorScan && selectedMailboxId
      ? { mailboxId: selectedMailboxId, limit: 100 }
      : "skip"
  );

  const isLoadingResults =
    (shouldUseSubjectSearch && subjectResults === undefined) ||
    (shouldUseOperatorScan && recentResults === undefined);

  const filteredResults = useMemo(() => {
    if (!parsedQuery.hasAnyFilter) return [];
    const base = shouldUseSubjectSearch
      ? (subjectResults ?? [])
      : (recentResults ?? []);
    return filterMessageSummaries(base, parsedQuery, labelsById);
  }, [parsedQuery, shouldUseSubjectSearch, subjectResults, recentResults, labelsById]);

  const handleSubmitSearch = useCallback(
    (q: string) => {
      const trimmed = q.trim();
      if (!trimmed) {
        router.replace(buildMailRouteHref("/mail/search", selectedMailboxId));
        return;
      }
      router.push(
        buildMailRouteHref("/mail/search", selectedMailboxId, { q: trimmed })
      );
    },
    [router, selectedMailboxId]
  );

  const handleSelect = useCallback(
    (id: string) => {
      router.push(
        buildMailRouteHref(`/mail/${encodeURIComponent(id)}`, selectedMailboxId)
      );
    },
    [router, selectedMailboxId]
  );

  const addFilterToken = (token: string) => {
    setQueryInput((prev) => (prev.trim() ? `${prev.trim()} ${token}` : token));
  };

  if (isAuthLoading || mailboxesLoading) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b shrink-0">
          <h1 className="text-lg font-semibold">Search</h1>
        </div>
        <MailFolderLoadingSkeleton label="Loading search workspace…" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="w-full max-w-lg">
          <DashboardUnauthenticatedState
            redirectPath={buildMailRouteHref(
              "/mail/search",
              selectedMailboxId,
              urlQuery ? { q: urlQuery } : undefined
            )}
            resourceLabel="email search"
            testId="mail-search-unauthenticated"
          />
        </div>
      </div>
    );
  }

  if (!selectedMailbox) {
    return <MailNoMailboxesState onlyAliases={onlyAliases} />;
  }

  const mailboxAddr = getMailboxEmailAddress(selectedMailbox);

  return (
    <div className="flex flex-col h-full">
      {/* Search header */}
      <div className="p-4 border-b space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold">Search</h1>
            <p className="text-xs text-muted-foreground">
              Searching {mailboxAddr} · Matches message subjects or filters the
              100 most recent messages with operators (body full-text search is
              not yet supported).
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmitSearch(queryInput);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <label htmlFor="mail-search-input" className="sr-only">
              Search emails in {mailboxAddr}
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="mail-search-input"
              type="text"
              placeholder="Search subjects or use operators (e.g. from:alex is:unread)…"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              className="pl-9 pr-9 font-mono text-sm"
            />
            {queryInput && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Clear search"
                className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                onClick={() => {
                  setQueryInput("");
                  router.replace(
                    buildMailRouteHref("/mail/search", selectedMailboxId)
                  );
                }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Insert search filter"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>Search operators</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {SEARCH_FILTERS.map((filter) => (
                <DropdownMenuItem
                  key={filter.token}
                  onSelect={() => addFilterToken(filter.token)}
                  className="font-mono text-xs"
                >
                  {filter.example}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button type="submit" disabled={isLoadingResults}>
            {isLoadingResults ? "Searching…" : "Search"}
          </Button>
        </form>

        {/* Accessible quick filter buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground">Quick filters:</span>
          {quickOperatorChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setQueryInput(chip);
                handleSubmitSearch(chip);
              }}
              className="inline-flex items-center rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-xs text-secondary-foreground hover:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      <MailFallbackNoticeBanner />

      {/* Results */}
      <ScrollArea className="flex-1">
        {isLoadingResults ? (
          <MailFolderLoadingSkeleton label="Searching messages…" />
        ) : parsedQuery.hasAnyFilter ? (
          filteredResults.length > 0 ? (
            <>
              <div className="px-4 py-2 text-xs text-muted-foreground border-b bg-muted/30">
                {filteredResults.length} result
                {filteredResults.length !== 1 ? "s" : ""} for &ldquo;{urlQuery}
                &rdquo;
              </div>
              <MessageList
                messages={filteredResults}
                mailboxId={selectedMailboxId}
                labelsById={labelsById}
                canMutate={false}
                focusResetKey={`search:${selectedMailboxId}:${urlQuery}`}
                onSelect={handleSelect}
              />
            </>
          ) : (
            <div
              data-testid="mail-search-empty"
              className="flex flex-col items-center justify-center min-h-[300px] text-center p-8"
            >
              <Search
                className="h-12 w-12 text-muted-foreground/50 mb-4"
                aria-hidden="true"
              />
              <h2 className="text-lg font-medium">No matching messages</h2>
              <p className="text-muted-foreground text-sm mt-1 max-w-md">
                No messages in {mailboxAddr} matched &ldquo;{urlQuery}&rdquo;.
                Try different subject keywords or add{" "}
                <code className="font-mono bg-muted px-1 rounded">
                  in:trash
                </code>{" "}
                to search Trash.
              </p>
            </div>
          )
        ) : (
          <div className="flex flex-col items-center justify-center min-h-[300px] text-center p-8">
            <Search
              className="h-12 w-12 text-muted-foreground/50 mb-4"
              aria-hidden="true"
            />
            <h2 className="text-lg font-medium">Search {mailboxAddr}</h2>
            <p className="text-muted-foreground text-sm mt-1 max-w-md">
              Search message subjects or filter recent mail with{" "}
              <code className="font-mono bg-muted px-1 rounded">from:</code>,{" "}
              <code className="font-mono bg-muted px-1 rounded">to:</code>,{" "}
              <code className="font-mono bg-muted px-1 rounded">
                has:attachment
              </code>
              , or{" "}
              <code className="font-mono bg-muted px-1 rounded">is:unread</code>
              .
            </p>
          </div>
        )}
      </ScrollArea>
    </div>
  );
}

export default function SearchPage() {
  const { convexEnabled, selectedMailboxId } = useMailWorkspace();

  if (!convexEnabled) {
    return (
      <MailUnavailableState
        title="Live email search is unavailable"
        testId="mail-search-backend-unavailable"
      />
    );
  }

  return (
    <DashboardErrorBoundary
      resetKey={`search:${selectedMailboxId ?? ""}`}
      title="Unable to search messages"
      fallbackMessage="We could not run your search right now. Please try again."
      testId="mail-search-error-state"
    >
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center">
            <Loader2
              className="h-8 w-8 animate-spin text-muted-foreground"
              aria-hidden="true"
            />
          </div>
        }
      >
        <SearchLiveInner />
      </Suspense>
    </DashboardErrorBoundary>
  );
}
