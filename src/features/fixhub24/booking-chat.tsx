import { useCallback, useEffect, useId, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, SendHorizonal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError, apiRequest } from "./api-client";
import { useFixHub24 } from "./context";

/**
 * In-app chat for one booking: the customer, the assigned merchant, and the
 * assigned technician only (enforced by the API; this component just renders
 * what it is given). Mount inside FixHub24Provider on a booking detail screen
 * for any of the three roles, e.g. <BookingChat bookingId={booking.id} />.
 * Copy is inline EN/TE like support.tsx, pending a locales.ts entry.
 */

export type BookingChatMessage = {
  id: string;
  bookingId: string;
  senderRole: "customer" | "merchant" | "technician";
  mine: boolean;
  body: string;
  createdAt: string;
};

type ChatPage = {
  items: BookingChatMessage[];
  pagination: { limit: number; offset: number; total: number };
  bookingStatus: string;
  canSend: boolean;
};

const PAGE_SIZE = 50;
const MAX_LENGTH = 2000;

const copy = {
  en: {
    title: "Messages",
    subtitle: "Chat with the people on this booking. Keep price and job details here.",
    loading: "Loading messages…",
    empty: "No messages yet. Say hello or ask about the job.",
    loadFailed: "Messages could not be loaded. Please try again.",
    sendFailed: "Your message could not be sent. Please try again.",
    retry: "Try again",
    refresh: "Refresh messages",
    earlier: "Load earlier messages",
    placeholder: "Write a message…",
    label: "Message",
    send: "Send",
    sending: "Sending…",
    you: "You",
    customer: "Customer",
    merchant: "Provider",
    technician: "Technician",
    closedCancelled: "Chat is closed because this booking was cancelled.",
    closedWaiting: "Chat opens once a provider is assigned to this booking.",
    characters: (count: number) => `${count} of ${MAX_LENGTH} characters`,
    showing: (shown: number, total: number) => `Showing ${shown} of ${total} messages`,
  },
  te: {
    title: "సందేశాలు",
    subtitle: "ఈ బుకింగ్‌లో ఉన్న వారితో చాట్ చేయండి. ధర, పని వివరాలు ఇక్కడే ఉంచండి.",
    loading: "సందేశాలు లోడ్ అవుతున్నాయి…",
    empty: "ఇంకా సందేశాలు లేవు. హలో చెప్పండి లేదా పని గురించి అడగండి.",
    loadFailed: "సందేశాలు లోడ్ కాలేదు. దయచేసి మళ్లీ ప్రయత్నించండి.",
    sendFailed: "మీ సందేశం పంపలేకపోయాం. దయచేసి మళ్లీ ప్రయత్నించండి.",
    retry: "మళ్లీ ప్రయత్నించండి",
    refresh: "సందేశాలను రిఫ్రెష్ చేయండి",
    earlier: "మునుపటి సందేశాలను లోడ్ చేయండి",
    placeholder: "సందేశం రాయండి…",
    label: "సందేశం",
    send: "పంపండి",
    sending: "పంపుతున్నాం…",
    you: "మీరు",
    customer: "కస్టమర్",
    merchant: "సేవా ప్రదాత",
    technician: "టెక్నీషియన్",
    closedCancelled: "ఈ బుకింగ్ రద్దయినందున చాట్ మూసివేయబడింది.",
    closedWaiting: "ఈ బుకింగ్‌కు సేవా ప్రదాత కేటాయించిన తర్వాత చాట్ తెరుచుకుంటుంది.",
    characters: (count: number) => `${MAX_LENGTH} అక్షరాలలో ${count}`,
    showing: (shown: number, total: number) => `${total} సందేశాలలో ${shown} చూపుతున్నాం`,
  },
} as const;

export function BookingChat({
  bookingId,
  contextLabel,
}: {
  bookingId: string;
  /** Distinguishes repeated chat panels on job-list pages for SR users. */
  contextLabel?: string;
}) {
  const { locale } = useFixHub24();
  const t = locale === "te-IN" ? copy.te : copy.en;
  const named = (label: string) => (contextLabel ? `${label}: ${contextLabel}` : label);
  const headingId = useId();
  const inputId = useId();
  const countId = useId();
  const [messages, setMessages] = useState<BookingChatMessage[]>([]);
  const [total, setTotal] = useState(0);
  const [startOffset, setStartOffset] = useState(0);
  const [canSend, setCanSend] = useState(false);
  const [bookingStatus, setBookingStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  // A different booking is a different thread: reset during render (React's
  // adjust-state pattern) so the previous thread never flashes or sends.
  const [seenBookingId, setSeenBookingId] = useState(bookingId);
  if (seenBookingId !== bookingId) {
    setSeenBookingId(bookingId);
    setMessages([]);
    setTotal(0);
    setStartOffset(0);
    setCanSend(false);
    setBookingStatus("");
    setLoading(true);
    setError("");
    setDraft("");
    setSendError("");
  }
  const base = `/api/v1/bookings/${encodeURIComponent(bookingId)}/chat`;

  const markRead = useCallback(async () => {
    // Best effort: a failed read receipt only leaves the unread badge
    // standing until the next open; it must not block reading the thread.
    try {
      await apiRequest(`${base}/read`, { method: "POST", body: JSON.stringify({}) });
    } catch {
      /* badge corrects itself on the next successful open */
    }
  }, [base]);

  // Pure fetch (no state writes), so the mount effect can settle state in
  // promise callbacks like real-shared's useLoad instead of resetting it
  // synchronously inside the effect.
  const fetchLatest = useCallback(
    async (signal?: AbortSignal): Promise<ChatPage> => {
      let page = await apiRequest<ChatPage>(`${base}/messages?limit=${PAGE_SIZE}&offset=0`, {
        signal,
      });
      // The thread reads oldest first, so the newest page starts at
      // total - PAGE_SIZE; fetch it directly instead of paging through.
      if (page.pagination.total > PAGE_SIZE) {
        page = await apiRequest<ChatPage>(
          `${base}/messages?limit=${PAGE_SIZE}&offset=${page.pagination.total - PAGE_SIZE}`,
          { signal },
        );
      }
      return page;
    },
    [base],
  );

  const applyPage = useCallback(
    (page: ChatPage) => {
      setMessages(page.items);
      setTotal(page.pagination.total);
      setStartOffset(page.pagination.offset);
      setCanSend(page.canSend);
      setBookingStatus(page.bookingStatus);
      setLoading(false);
      void markRead();
    },
    [markRead],
  );

  const loadLatest = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      applyPage(await fetchLatest());
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t.loadFailed);
      setLoading(false);
    }
  }, [applyPage, fetchLatest, t.loadFailed]);

  useEffect(() => {
    const controller = new AbortController();
    fetchLatest(controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) applyPage(page);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof ApiError ? cause.message : t.loadFailed);
        setLoading(false);
      });
    return () => controller.abort();
  }, [applyPage, fetchLatest, t.loadFailed]);

  // Keep the newest message in view after load/send, without yanking the
  // scroll position while someone reads earlier history.
  const lastMessageId = messages[messages.length - 1]?.id;
  // Announce only genuinely new incoming messages. Putting aria-live on
  // the whole list re-reads the thread on load, refresh, and load-earlier.
  const [announcement, setAnnouncement] = useState("");
  const announcedRef = useRef<{ bookingId: string; lastId: string | null }>({
    bookingId,
    lastId: null,
  });
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (announcedRef.current.bookingId !== bookingId) {
      announcedRef.current = { bookingId, lastId: last?.id ?? null };
      return;
    }
    if (!last || announcedRef.current.lastId === last.id) return;
    const isFirstLoad = announcedRef.current.lastId === null;
    announcedRef.current.lastId = last.id;
    if (isFirstLoad || last.mine) return;
    const label = last.mine ? t.you : t[last.senderRole];
    setAnnouncement(`${label}: ${last.body.slice(0, 200)}`);
  }, [messages, bookingId, t]);
  useEffect(() => {
    listRef.current?.scrollTo?.({ top: listRef.current.scrollHeight });
  }, [lastMessageId]);

  async function loadEarlier() {
    const offset = Math.max(0, startOffset - PAGE_SIZE);
    const limit = startOffset - offset;
    if (!limit) return;
    setLoadingEarlier(true);
    setError("");
    try {
      const page = await apiRequest<ChatPage>(`${base}/messages?limit=${limit}&offset=${offset}`);
      setMessages((current) => {
        const seen = new Set(current.map((message) => message.id));
        return [...page.items.filter((message) => !seen.has(message.id)), ...current];
      });
      setStartOffset(offset);
      setTotal(page.pagination.total);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t.loadFailed);
    } finally {
      setLoadingEarlier(false);
    }
  }

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setSendError("");
    try {
      const result = await apiRequest<{ item: BookingChatMessage }>(`${base}/messages`, {
        method: "POST",
        body: JSON.stringify({ body }),
      });
      setMessages((current) =>
        current.some((message) => message.id === result.item.id)
          ? current
          : [...current, result.item],
      );
      setTotal((current) => current + 1);
      setDraft("");
    } catch (cause) {
      // Keep the draft so the sender can retry without retyping.
      setSendError(cause instanceof ApiError ? cause.message : t.sendFailed);
    } finally {
      setSending(false);
    }
  }

  const senderLabel = (message: BookingChatMessage) =>
    message.mine ? t.you : t[message.senderRole];
  const timeLabel = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? ""
      : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
  };

  return (
    <section
      aria-labelledby={contextLabel ? undefined : headingId}
      aria-label={contextLabel ? named(t.title) : undefined}
      className="summary-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={headingId}>{t.title}</h2>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => void loadLatest()}
          disabled={loading}
          aria-label={named(t.refresh)}
        >
          <RefreshCw
            aria-hidden="true"
            className={loading ? "animate-spin motion-reduce:animate-none" : undefined}
          />
          {t.refresh}
        </Button>
      </div>

      {error ? (
        <div role="alert" className="mt-4 rounded-lg border border-destructive p-4">
          <p>{error}</p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 min-h-11"
            onClick={() => void loadLatest()}
          >
            {t.retry}
          </Button>
        </div>
      ) : null}

      {startOffset > 0 ? (
        <Button
          type="button"
          variant="outline"
          className="mt-4 min-h-11 w-full"
          onClick={() => void loadEarlier()}
          disabled={loadingEarlier}
        >
          {loadingEarlier ? (
            <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          ) : null}
          {t.earlier}
        </Button>
      ) : null}

      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <ol
        ref={listRef}
        aria-label={named(t.title)}
        aria-busy={loading}
        className="mt-4 max-h-[28rem] space-y-3 overflow-y-auto pr-1"
      >
        {loading && !messages.length ? (
          <li className="flex min-h-11 items-center gap-2 text-muted-foreground">
            <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
            {t.loading}
          </li>
        ) : !messages.length && !error ? (
          <li className="empty-inline">
            <p>{t.empty}</p>
          </li>
        ) : (
          messages.map((message) => (
            <li
              key={message.id}
              className={`flex ${message.mine ? "justify-end" : "justify-start"}`}
            >
              <article
                className={`max-w-[85%] rounded-lg border p-3 sm:max-w-[75%] ${
                  message.mine
                    ? "border-foreground bg-foreground text-background"
                    : "bg-card text-card-foreground"
                }`}
              >
                <p className="flex flex-wrap items-baseline gap-x-2 text-xs font-semibold">
                  <span>{senderLabel(message)}</span>
                  <time
                    dateTime={message.createdAt}
                    className={`font-mono font-normal ${message.mine ? "" : "text-muted-foreground"}`}
                  >
                    {timeLabel(message.createdAt)}
                  </time>
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words">{message.body}</p>
              </article>
            </li>
          ))
        )}
      </ol>

      {total > messages.length ? (
        <p className="mt-2 text-xs text-muted-foreground" role="status">
          {t.showing(messages.length, total)}
        </p>
      ) : null}

      {!loading && !canSend && !error ? (
        <p role="status" className="mt-4 rounded-lg border border-dashed p-4 text-muted-foreground">
          {bookingStatus === "cancelled" ? t.closedCancelled : t.closedWaiting}
        </p>
      ) : (
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <label htmlFor={inputId} className="form-label">
            {t.label}
          </label>
          <div className="mt-1 flex items-end gap-2">
            <textarea
              id={inputId}
              aria-label={contextLabel ? named(t.label) : undefined}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
              placeholder={t.placeholder}
              maxLength={MAX_LENGTH}
              rows={2}
              aria-describedby={countId}
              disabled={!canSend || sending}
              className="min-h-11 flex-1 rounded-lg border bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
            />
            <Button
              type="submit"
              className="min-h-11"
              aria-label={sending ? undefined : named(t.send)}
              disabled={!canSend || sending || !draft.trim()}
            >
              {sending ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="animate-spin motion-reduce:animate-none"
                />
              ) : (
                <SendHorizonal aria-hidden="true" />
              )}
              {sending ? t.sending : t.send}
            </Button>
          </div>
          <p id={countId} className="mt-1 text-xs text-muted-foreground">
            {t.characters(draft.length)}
          </p>
          {sendError ? (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {sendError}
            </p>
          ) : null}
        </form>
      )}
    </section>
  );
}
