import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BookingChat, type BookingChatMessage } from "@/features/fixhub24/booking-chat";
import {
  BOOKING_PHOTO_ACCEPT,
  BookingPhotos,
  type BookingPhoto,
} from "@/features/fixhub24/booking-photos";
import { FixHub24Provider } from "@/features/fixhub24/context";

/**
 * Booking chat + issue photos against a mocked fetch (the real api-client
 * and locale provider run, as in real-disputes-locale.test.tsx). The API
 * shapes mirror booking-chat.tsx / booking-photos.tsx; participant-only
 * authorisation is enforced server-side and covered by API tests.
 */

type Call = { url: string; method: string; body: Record<string, unknown> | undefined };
type Reply = { status?: number; json?: unknown };

let calls: Call[] = [];

function mockFetch(
  handler: (url: string, method: string, body: Call["body"]) => Reply | Promise<Reply>,
) {
  calls = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body =
      typeof init?.body === "string"
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : undefined;
    calls.push({ url, method, body });
    const reply = await handler(url, method, body);
    return new Response(JSON.stringify(reply.json ?? {}), {
      status: reply.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const apiError = (status: number, code: string, message: string): Reply => ({
  status,
  json: { error: { code, message } },
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const message = (id: string, overrides: Partial<BookingChatMessage> = {}): BookingChatMessage => ({
  id,
  bookingId: "booking-1",
  senderRole: "customer",
  mine: false,
  body: `Message ${id}`,
  createdAt: "2026-12-18T10:30:00.000Z",
  ...overrides,
});

const chatPage = (items: BookingChatMessage[], overrides: Record<string, unknown> = {}): Reply => ({
  json: {
    items,
    pagination: { limit: 50, offset: 0, total: items.length },
    bookingStatus: "assigned",
    canSend: true,
    ...overrides,
  },
});

const photo = (id: string, overrides: Partial<BookingPhoto> = {}): BookingPhoto => ({
  id,
  bookingId: "booking-1",
  uploadedBy: "subject-me",
  contentType: "image/jpeg",
  byteSize: 1234,
  fileName: `${id}.jpg`,
  createdAt: "2026-12-18T10:30:00.000Z",
  downloadPath: `/api/v1/bookings/booking-1/photos/${id}`,
  ...overrides,
});

const photoList = (items: BookingPhoto[], overrides: Record<string, unknown> = {}): Reply => ({
  json: { items, maxPhotosPerBooking: 10, maxPhotoBytes: 5 * 1024 * 1024, ...overrides },
});

const renderChat = (bookingId = "booking-1") =>
  render(
    <FixHub24Provider>
      <BookingChat bookingId={bookingId} />
    </FixHub24Provider>,
  );

const fileInput = (container: HTMLElement) => {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("file input not rendered");
  return input;
};

const choose = (container: HTMLElement, files: File[]) =>
  fireEvent.change(fileInput(container), { target: { files } });

const imageFile = (name: string, contents = "x", type = "image/jpeg") =>
  new File([contents], name, { type });

let previewCount = 0;
const createObjectURL = vi.fn((file: File) => `blob:preview-${++previewCount}-${file.name}`);
const revokeObjectURL = vi.fn();

beforeEach(() => {
  previewCount = 0;
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  URL.createObjectURL = createObjectURL as typeof URL.createObjectURL;
  URL.revokeObjectURL = revokeObjectURL as typeof URL.revokeObjectURL;
  Element.prototype.scrollTo = vi.fn() as typeof Element.prototype.scrollTo;
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("booking chat", () => {
  it("loads an empty thread, marks it read, and sends a trimmed message with Enter", async () => {
    const sent = message("m1", { mine: true, body: "Hello, when can you come?" });
    mockFetch((url, method) => {
      if (url.endsWith("/chat/read")) return { json: {} };
      if (method === "POST") return { json: { item: sent } };
      return chatPage([]);
    });
    renderChat();

    expect(screen.getByText("Loading messages…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh messages" })).toBeDisabled();
    expect(await screen.findByText(/No messages yet/)).toBeInTheDocument();
    expect(calls).toContainEqual({
      url: "/api/v1/bookings/booking-1/chat/messages?limit=50&offset=0",
      method: "GET",
      body: undefined,
    });
    await waitFor(() =>
      expect(calls.some((call) => call.url.endsWith("/chat/read") && call.method === "POST")).toBe(
        true,
      ),
    );

    const input = screen.getByLabelText("Message");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "  Hello, when can you come?  " } });
    expect(screen.getByText("29 of 2000 characters")).toBeInTheDocument();

    // Shift+Enter is a newline, not a send.
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(
      calls.filter((call) => call.method === "POST" && call.url.endsWith("/messages")),
    ).toHaveLength(0);

    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByText("Hello, when can you come?")).toBeInTheDocument();
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(input).toHaveValue("");
    expect(calls).toContainEqual({
      url: "/api/v1/bookings/booking-1/chat/messages",
      method: "POST",
      body: { body: "Hello, when can you come?" },
    });
    expect(Element.prototype.scrollTo).toHaveBeenCalled();
  });

  it("labels every sender role, tolerates a bad timestamp, and refreshes the thread", async () => {
    let loads = 0;
    mockFetch((url) => {
      if (url.endsWith("/chat/read")) return { json: {} };
      loads += 1;
      if (loads > 1) return chatPage([message("fresh", { body: "Fresh update" })]);
      return chatPage([
        message("a", { senderRole: "customer", body: "From customer" }),
        message("b", { senderRole: "merchant", body: "From provider" }),
        message("c", {
          senderRole: "technician",
          body: "From technician",
          createdAt: "not-a-date",
        }),
        message("d", { senderRole: "merchant", mine: true, body: "From me" }),
      ]);
    });
    renderChat();

    expect(await screen.findByText("From customer")).toBeInTheDocument();
    expect(screen.getByText("Customer")).toBeInTheDocument();
    expect(screen.getByText("Provider")).toBeInTheDocument();
    expect(screen.getByText("Technician")).toBeInTheDocument();
    expect(screen.getByText("You")).toBeInTheDocument();
    const times = document.querySelectorAll("time");
    expect(times[0]).toHaveAttribute("dateTime", "2026-12-18T10:30:00.000Z");
    expect(times[0]?.textContent).not.toBe("");
    expect(times[2]?.textContent).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Refresh messages" }));
    expect(await screen.findByText("Fresh update")).toBeInTheDocument();
    expect(screen.queryByText("From customer")).not.toBeInTheDocument();
    expect(calls.filter((call) => call.url.endsWith("/chat/read"))).toHaveLength(2);
  });

  it("opens on the newest page of a long thread and loads earlier messages once", async () => {
    const newest = Array.from({ length: 50 }, (_, index) => message(`m${index + 11}`));
    let earlierAttempts = 0;
    mockFetch((url) => {
      if (url.endsWith("/chat/read")) return { json: {} };
      if (url.includes("limit=10&offset=0")) {
        earlierAttempts += 1;
        if (earlierAttempts === 1)
          return apiError(503, "UNAVAILABLE", "Earlier messages are unavailable");
        // Nine genuinely earlier messages plus one overlap the UI must dedupe.
        const earlier = Array.from({ length: 9 }, (_, index) => message(`m${index + 1}`));
        return chatPage([...earlier, message("m11")], {
          pagination: { limit: 10, offset: 0, total: 60 },
        });
      }
      if (url.includes("offset=10"))
        return chatPage(newest, { pagination: { limit: 50, offset: 10, total: 60 } });
      return chatPage(newest.slice(0, 1), { pagination: { limit: 50, offset: 0, total: 60 } });
    });
    renderChat();

    expect(await screen.findByText("Message m60")).toBeInTheDocument();
    expect(screen.queryByText("Message m1")).not.toBeInTheDocument();
    expect(screen.getByText("Showing 50 of 60 messages")).toBeInTheDocument();
    expect(calls.map((call) => call.url)).toContain(
      "/api/v1/bookings/booking-1/chat/messages?limit=50&offset=10",
    );

    fireEvent.click(screen.getByRole("button", { name: "Load earlier messages" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Earlier messages are unavailable");
    expect(screen.getByText("Message m60")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Load earlier messages" }));
    expect(await screen.findByText("Message m1")).toBeInTheDocument();
    expect(screen.getAllByText("Message m11")).toHaveLength(1);
    expect(screen.getByText("Showing 59 of 60 messages")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load earlier messages" })).not.toBeInTheDocument();
  });

  it("shows the server load error, then recovers through Try again", async () => {
    let loads = 0;
    mockFetch((url) => {
      if (url.endsWith("/chat/read")) return { json: {} };
      loads += 1;
      if (loads === 1) return apiError(403, "FORBIDDEN", "You are not on this booking");
      return chatPage([message("ok", { body: "Recovered thread" })]);
    });
    renderChat();

    expect(await screen.findByRole("alert")).toHaveTextContent("You are not on this booking");
    expect(screen.queryByText(/No messages yet/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Recovered thread")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falls back to local copy when the load fails without an API error", async () => {
    let loads = 0;
    mockFetch((url) => {
      if (url.endsWith("/chat/read")) return { json: {} };
      loads += 1;
      if (loads === 1) throw new TypeError("network down");
      return chatPage([]);
    });
    renderChat();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Messages could not be loaded. Please try again.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/No messages yet/)).toBeInTheDocument();
  });

  it.each([
    ["cancelled", "Chat is closed because this booking was cancelled."],
    ["requested", "Chat opens once a provider is assigned to this booking."],
  ])(
    "explains a closed chat for a %s booking instead of offering the form",
    async (status, copy) => {
      mockFetch((url) =>
        url.endsWith("/chat/read")
          ? { json: {} }
          : chatPage([], { bookingStatus: status, canSend: false }),
      );
      renderChat();
      expect(await screen.findByText(copy)).toBeInTheDocument();
      expect(screen.queryByLabelText("Message")).not.toBeInTheDocument();
    },
  );

  it("keeps the draft after a failed send and does not duplicate a repeated receipt", async () => {
    const existing = message("m1", { mine: true, body: "Already sent" });
    let sends = 0;
    mockFetch((url, method) => {
      if (url.endsWith("/chat/read")) return { json: {} };
      if (method === "POST") {
        sends += 1;
        if (sends === 1) return apiError(409, "CHAT_CLOSED", "This chat just closed");
        return { json: { item: existing } };
      }
      return chatPage([existing]);
    });
    renderChat();
    await screen.findByText("Already sent");

    const input = screen.getByLabelText("Message");
    fireEvent.change(input, { target: { value: "Retry me" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This chat just closed");
    expect(input).toHaveValue("Retry me");

    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(input).toHaveValue(""));
    expect(screen.getAllByText("Already sent")).toHaveLength(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows sending state, ignores a second Enter while sending, and uses local copy on a network failure", async () => {
    const pendingSend = deferred<Reply>();
    mockFetch((url, method) => {
      if (url.endsWith("/chat/read")) return { json: {} };
      if (method === "POST") return pendingSend.promise;
      return chatPage([]);
    });
    renderChat();
    await screen.findByText(/No messages yet/);

    const input = screen.getByLabelText("Message");
    fireEvent.change(input, { target: { value: "Are you nearby?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("button", { name: "Sending…" })).toBeDisabled();
    expect(input).toBeDisabled();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(
      calls.filter((call) => call.method === "POST" && call.url.endsWith("/messages")),
    ).toHaveLength(1);

    await act(async () => pendingSend.reject(new TypeError("offline")));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your message could not be sent. Please try again.",
    );
    expect(input).toHaveValue("Are you nearby?");
    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  });

  it("still reads the thread when the read receipt fails", async () => {
    mockFetch((url) =>
      url.endsWith("/chat/read")
        ? apiError(500, "INTERNAL", "receipt failed")
        : chatPage([message("m1", { body: "Readable anyway" })]),
    );
    renderChat();
    expect(await screen.findByText("Readable anyway")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toBeEnabled();
  });

  it("resets the thread and draft when the booking changes, encoding the new id", async () => {
    mockFetch((url) => {
      if (url.endsWith("/chat/read")) return { json: {} };
      if (url.includes("booking%202%2Fwest"))
        return chatPage([message("b", { bookingId: "booking 2/west", body: "Second booking" })]);
      return chatPage([message("a", { body: "First booking" })]);
    });
    const { rerender } = renderChat();
    await screen.findByText("First booking");
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "unsent draft" } });

    rerender(
      <FixHub24Provider>
        <BookingChat bookingId="booking 2/west" />
      </FixHub24Provider>,
    );
    expect(screen.queryByText("First booking")).not.toBeInTheDocument();
    expect(await screen.findByText("Second booking")).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toHaveValue("");
    expect(calls.map((call) => call.url)).toContain(
      "/api/v1/bookings/booking%202%2Fwest/chat/messages?limit=50&offset=0",
    );
  });

  it("aborts the in-flight load on unmount", async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        signal = init?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          signal?.addEventListener(
            "abort",
            () => reject(new DOMException("aborted", "AbortError")),
            { once: true },
          );
        });
      }),
    );
    const { unmount } = renderChat();
    expect(screen.getByText("Loading messages…")).toBeInTheDocument();
    unmount();
    await waitFor(() => expect(signal?.aborted).toBe(true));
  });

  it("renders Telugu copy, sender labels, counts, and the character counter", async () => {
    localStorage.setItem("fixhub24-locale", "te-IN");
    mockFetch((url) =>
      url.endsWith("/chat/read")
        ? { json: {} }
        : chatPage(
            [
              message("a", { senderRole: "merchant", body: "వస్తున్నాను" }),
              message("b", { senderRole: "technician", body: "దగ్గరలో ఉన్నాను" }),
              message("c", { mine: true, body: "సరే" }),
            ],
            { pagination: { limit: 50, offset: 0, total: 5 } },
          ),
    );
    renderChat();

    expect(await screen.findByRole("heading", { name: "సందేశాలు" })).toBeInTheDocument();
    expect(screen.getByText("సేవా ప్రదాత")).toBeInTheDocument();
    expect(screen.getByText("టెక్నీషియన్")).toBeInTheDocument();
    expect(screen.getByText("మీరు")).toBeInTheDocument();
    expect(screen.getByText("5 సందేశాలలో 3 చూపుతున్నాం")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("సందేశం"), { target: { value: "హలో" } });
    expect(screen.getByText("2000 అక్షరాలలో 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "పంపండి" })).toBeEnabled();
  });

  it("renders the Telugu closed-chat explanation while waiting for a provider", async () => {
    localStorage.setItem("fixhub24-locale", "te-IN");
    mockFetch((url) =>
      url.endsWith("/chat/read")
        ? { json: {} }
        : chatPage([], { bookingStatus: "requested", canSend: false }),
    );
    renderChat();
    expect(
      await screen.findByText("ఈ బుకింగ్‌కు సేవా ప్రదాత కేటాయించిన తర్వాత చాట్ తెరుచుకుంటుంది."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("సందేశం")).not.toBeInTheDocument();
  });
});

describe("booking photos", () => {
  it("loads an empty list with server limits and reports it through onChanged", async () => {
    const onChanged = vi.fn();
    const pendingLoad = deferred<Reply>();
    mockFetch(() => pendingLoad.promise);
    const { container } = render(<BookingPhotos bookingId="booking-1" onChanged={onChanged} />);

    expect(screen.getByText("Loading photos…")).toBeInTheDocument();
    expect(fileInput(container)).toBeDisabled();
    expect(fileInput(container)).toHaveAttribute("accept", BOOKING_PHOTO_ACCEPT);
    expect(screen.getByRole("button", { name: "Upload photos" })).toBeDisabled();

    await act(async () =>
      pendingLoad.resolve(
        photoList([], { maxPhotosPerBooking: 4, maxPhotoBytes: 2 * 1024 * 1024 }),
      ),
    );
    expect(await screen.findByText("No photos yet.")).toBeInTheDocument();
    expect(screen.getByText(/Add up to 4 photos/)).toBeInTheDocument();
    expect(screen.getByText(/2 MB each/)).toBeInTheDocument();
    expect(screen.getByText("0 of 4 photos")).toBeInTheDocument();
    expect(fileInput(container)).toBeEnabled();
    expect(onChanged).toHaveBeenCalledWith([]);
    expect(calls[0]?.url).toBe("/api/v1/bookings/booking-1/photos");
  });

  it("validates chosen files locally, previews and removes a pending photo, then uploads it as base64", async () => {
    const uploaded = photo("uploaded", { fileName: "leak.png", contentType: "image/png" });
    const onChanged = vi.fn();
    mockFetch((_url, method) =>
      method === "POST"
        ? { json: { item: uploaded } }
        : photoList([photo("existing")], { maxPhotosPerBooking: 3, maxPhotoBytes: 1024 * 1024 }),
    );
    const { container } = render(
      <BookingPhotos bookingId="booking-1" currentSubjectId="subject-me" onChanged={onChanged} />,
    );
    await screen.findByAltText("Booking issue photo: existing.jpg");

    const oversized = imageFile("huge.jpg");
    Object.defineProperty(oversized, "size", { value: 2 * 1024 * 1024 });
    const leak = imageFile("leak.png", "hello", "image/png");
    choose(container, [imageFile("notes.txt", "x", "text/plain"), oversized, leak]);

    expect(
      await screen.findByText("notes.txt is not a JPEG, PNG, or WebP photo."),
    ).toBeInTheDocument();
    expect(screen.getByText("huge.jpg is larger than 1 MB.")).toBeInTheDocument();
    expect(screen.getByAltText("Booking issue photo: leak.png")).toHaveAttribute(
      "src",
      "blob:preview-1-leak.png",
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove leak.png before uploading" }));
    expect(screen.queryByAltText("Booking issue photo: leak.png")).not.toBeInTheDocument();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1-leak.png");

    // The input value is reset after choosing, so the same file can be re-picked.
    choose(container, [leak]);
    expect(await screen.findByAltText("Booking issue photo: leak.png")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Upload photos" }));

    expect(await screen.findByText("Photo uploaded.")).toBeInTheDocument();
    expect(screen.getByAltText("Booking issue photo: leak.png")).toHaveAttribute(
      "src",
      uploaded.downloadPath,
    );
    expect(calls).toContainEqual({
      url: "/api/v1/bookings/booking-1/photos",
      method: "POST",
      body: { contentBase64: "aGVsbG8=", contentType: "image/png", fileName: "leak.png" },
    });
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-2-leak.png");
    expect(onChanged).toHaveBeenLastCalledWith([photo("existing"), uploaded]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("stops accepting files at the booking limit and disables the picker when full", async () => {
    mockFetch(() => photoList([photo("existing")], { maxPhotosPerBooking: 2 }));
    const { container } = render(<BookingPhotos bookingId="booking-1" />);
    await screen.findByAltText("Booking issue photo: existing.jpg");

    choose(container, [imageFile("one.jpg"), imageFile("two.jpg"), imageFile("three.jpg")]);
    expect(
      await screen.findByText("A booking can have at most 2 photos. Delete one to add another."),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Booking issue photo: one.jpg")).toBeInTheDocument();
    expect(screen.queryByAltText("Booking issue photo: two.jpg")).not.toBeInTheDocument();
    expect(fileInput(container)).toBeDisabled();
    expect(screen.getByText("1 of 2 photos")).toBeInTheDocument();
  });

  it("uploads several photos in order with progress and a plural confirmation", async () => {
    const uploads: Array<ReturnType<typeof deferred<Reply>>> = [];
    const onChanged = vi.fn();
    mockFetch((_url, method) => {
      if (method !== "POST") return photoList([]);
      const pending = deferred<Reply>();
      uploads.push(pending);
      return pending.promise;
    });
    const { container } = render(<BookingPhotos bookingId="booking-1" onChanged={onChanged} />);
    await screen.findByText("No photos yet.");

    choose(container, [imageFile("first.jpg", "1"), imageFile("second.webp", "2", "image/webp")]);
    fireEvent.click(screen.getByRole("button", { name: "Upload photos" }));

    expect(await screen.findByRole("progressbar", { name: "Upload photos" })).toHaveAttribute(
      "aria-valuemax",
      "2",
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getAllByText("Uploading photo 1 of 2…")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Remove first.jpg before uploading" }),
    ).toBeDisabled();
    await waitFor(() => expect(calls.filter((call) => call.method === "POST")).toHaveLength(1));
    // A second click while busy must not start a parallel upload.
    fireEvent.click(screen.getByRole("button", { name: "Uploading photo 1 of 2…" }));
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);

    await act(async () => uploads[0]?.resolve({ json: { item: photo("first") } }));
    await waitFor(() => expect(calls.filter((call) => call.method === "POST")).toHaveLength(2));
    expect(screen.getAllByText("Uploading photo 2 of 2…")).toHaveLength(2);
    await act(async () =>
      uploads[1]?.resolve({
        json: { item: photo("second", { fileName: "second.webp", contentType: "image/webp" }) },
      }),
    );

    expect(await screen.findByText("2 photos uploaded.")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(onChanged).toHaveBeenLastCalledWith([
      photo("first"),
      photo("second", { fileName: "second.webp", contentType: "image/webp" }),
    ]);
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it("maps each upload failure code to local copy and keeps failed photos pending", async () => {
    mockFetch((_url, method, body) => {
      if (method !== "POST") return photoList([]);
      switch (body?.fileName) {
        case "limit.jpg":
          return apiError(409, "PHOTO_LIMIT_REACHED", "server limit");
        case "large.jpg":
          return apiError(413, "PHOTO_TOO_LARGE", "server size");
        case "storage.jpg":
          return apiError(503, "PHOTO_STORAGE_UNCONFIGURED", "server storage");
        default:
          return apiError(500, "INTERNAL", "server boom");
      }
    });
    const { container } = render(<BookingPhotos bookingId="booking-1" />);
    await screen.findByText("No photos yet.");

    choose(container, [
      imageFile("limit.jpg"),
      imageFile("large.jpg"),
      imageFile("storage.jpg"),
      imageFile("other.jpg"),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Upload photos" }));

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("A booking can have at most 10 photos. Delete one to add another."),
    ).toBeInTheDocument();
    expect(within(alert).getByText("large.jpg is larger than 5 MB.")).toBeInTheDocument();
    expect(
      within(alert).getByText("Photo uploads are not available right now."),
    ).toBeInTheDocument();
    expect(
      within(alert).getByText("A photo could not be uploaded. Please try again."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^(Photo|\d+ photos) uploaded\.$/)).not.toBeInTheDocument();
    for (const name of ["limit.jpg", "large.jpg", "storage.jpg", "other.jpg"])
      expect(screen.getByAltText(`Booking issue photo: ${name}`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload photos" })).toBeEnabled();
  });

  it("offers delete only on own photos, reports a failed delete, then deletes an unnamed photo", async () => {
    const mine = photo("mine");
    const theirs = photo("theirs", { uploadedBy: "subject-other" });
    const unnamed = photo("unnamed", { fileName: null });
    const onChanged = vi.fn();
    let deletes = 0;
    const pendingDelete = deferred<Reply>();
    mockFetch((_url, method) => {
      if (method !== "DELETE") return photoList([mine, theirs, unnamed]);
      deletes += 1;
      if (deletes === 1) return apiError(500, "INTERNAL", "delete failed server-side");
      return pendingDelete.promise;
    });
    render(
      <BookingPhotos bookingId="booking-1" currentSubjectId="subject-me" onChanged={onChanged} />,
    );
    await screen.findByAltText("Booking issue photo: mine.jpg");
    expect(screen.getByAltText("Booking issue photo: theirs.jpg")).toBeInTheDocument();
    expect(screen.getByAltText("Booking issue photo: photo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete theirs.jpg" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Delete mine.jpg" }));
    expect(
      await screen.findByText("That photo could not be deleted. Please try again."),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Booking issue photo: mine.jpg")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Delete photo" }));
    expect(await screen.findByRole("button", { name: "Delete photo" })).toHaveTextContent(
      "Deleting…",
    );
    expect(screen.getByRole("button", { name: "Delete mine.jpg" })).toBeDisabled();
    await act(async () => pendingDelete.resolve({ json: {} }));

    expect(await screen.findByText("Photo deleted.")).toBeInTheDocument();
    expect(screen.queryByAltText("Booking issue photo: photo")).not.toBeInTheDocument();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.url)).toEqual([
      mine.downloadPath,
      unnamed.downloadPath,
    ]);
    expect(onChanged).toHaveBeenLastCalledWith([mine, theirs]);
  });

  it("hides every delete control when the viewer subject is unknown", async () => {
    mockFetch(() => photoList([photo("mine")]));
    render(<BookingPhotos bookingId="booking-1" />);
    await screen.findByAltText("Booking issue photo: mine.jpg");
    expect(screen.queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
  });

  it("shows a load error, retries, and falls back to default limits for a malformed list", async () => {
    const onChanged = vi.fn();
    let loads = 0;
    mockFetch(() => {
      loads += 1;
      if (loads === 1) return apiError(503, "UNAVAILABLE", "photos down");
      return { json: { items: "not-a-list", maxPhotosPerBooking: 0, maxPhotoBytes: 0 } };
    });
    render(<BookingPhotos bookingId="booking-1" onChanged={onChanged} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Photos could not be loaded. Please try again.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No photos yet.")).toBeInTheDocument();
    expect(screen.getByText(/Add up to 10 photos/)).toBeInTheDocument();
    expect(screen.getByText(/5 MB each/)).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledWith([]);
    expect(loads).toBe(2);
  });

  it("reloads when the booking or locale changes", async () => {
    mockFetch((url) =>
      url.includes("booking-2")
        ? photoList([photo("second", { bookingId: "booking-2" })])
        : photoList([photo("first")]),
    );
    const { rerender } = render(<BookingPhotos bookingId="booking-1" locale="en-IN" />);
    await screen.findByAltText("Booking issue photo: first.jpg");

    rerender(<BookingPhotos bookingId="booking-2" locale="te-IN" />);
    expect(await screen.findByRole("heading", { name: "సమస్య ఫోటోలు" })).toBeInTheDocument();
    expect(await screen.findByAltText("బుకింగ్ సమస్య ఫోటో: second.jpg")).toBeInTheDocument();
    expect(calls.map((call) => call.url)).toEqual([
      "/api/v1/bookings/booking-1/photos",
      "/api/v1/bookings/booking-2/photos",
    ]);
  });

  it("renders Telugu copy through validation, the limit, upload, and delete", async () => {
    const existing = photo("existing");
    const pendingUpload = deferred<Reply>();
    mockFetch((_url, method) => {
      if (method === "POST") return pendingUpload.promise;
      if (method === "DELETE") return { json: {} };
      return photoList([existing], { maxPhotosPerBooking: 2, maxPhotoBytes: 1024 * 1024 });
    });
    const { container } = render(
      <BookingPhotos bookingId="booking-1" locale="te-IN" currentSubjectId="subject-me" />,
    );
    await screen.findByAltText("బుకింగ్ సమస్య ఫోటో: existing.jpg");
    expect(screen.getByText(/గరిష్టంగా 2 జోడించండి/)).toBeInTheDocument();
    expect(screen.getByText("2లో 1 ఫోటోలు")).toBeInTheDocument();

    const oversized = imageFile("పెద్దది.jpg");
    Object.defineProperty(oversized, "size", { value: 2 * 1024 * 1024 });
    choose(container, [
      imageFile("notes.txt", "x", "text/plain"),
      oversized,
      imageFile("tap.jpg"),
      imageFile("extra.jpg"),
    ]);
    expect(await screen.findByText("notes.txt JPEG, PNG లేదా WebP ఫోటో కాదు.")).toBeInTheDocument();
    expect(screen.getByText("పెద్దది.jpg 1 MB కంటే పెద్దది.")).toBeInTheDocument();
    expect(
      screen.getByText("ఒక బుకింగ్‌కు గరిష్టంగా 2 ఫోటోలు మాత్రమే. మరొకటి జోడించడానికి ఒకటి తొలగించండి."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "అప్‌లోడ్‌కు ముందు tap.jpg తీసివేయండి" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ఫోటోలు అప్‌లోడ్ చేయండి" }));
    expect((await screen.findAllByText("1లో 1వ ఫోటో అప్‌లోడ్ అవుతోంది…")).length).toBeGreaterThan(0);
    await act(async () =>
      pendingUpload.resolve({ json: { item: photo("tap", { fileName: "tap.jpg" }) } }),
    );
    expect(await screen.findByText("ఫోటో అప్‌లోడ్ అయింది.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "existing.jpg తొలగించండి" }));
    expect(await screen.findByText("ఫోటో తొలగించబడింది.")).toBeInTheDocument();
    expect(screen.queryByAltText("బుకింగ్ సమస్య ఫోటో: existing.jpg")).not.toBeInTheDocument();
  });

  it("ignores an empty file selection and revokes pending previews on unmount", async () => {
    mockFetch(() => photoList([]));
    const { container, unmount } = render(<BookingPhotos bookingId="booking-1" />);
    await screen.findByText("No photos yet.");

    choose(container, []);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload photos" })).toBeDisabled();

    choose(container, [imageFile("pending.jpg")]);
    await screen.findByAltText("Booking issue photo: pending.jpg");
    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1-pending.jpg");
  });

  it("keeps the photo pending when the file cannot be read", async () => {
    vi.stubGlobal(
      "FileReader",
      class {
        result: string | ArrayBuffer | null = null;
        error: Error | null = new Error("unreadable");
        onerror: (() => void) | null = null;
        onload: (() => void) | null = null;
        readAsDataURL() {
          this.onerror?.();
        }
      },
    );
    mockFetch((_url, method) => (method === "POST" ? { json: {} } : photoList([])));
    const { container } = render(<BookingPhotos bookingId="booking-1" />);
    await screen.findByText("No photos yet.");
    choose(container, [imageFile("broken.jpg")]);
    fireEvent.click(screen.getByRole("button", { name: "Upload photos" }));

    expect(
      await screen.findByText("A photo could not be uploaded. Please try again."),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Booking issue photo: broken.jpg")).toBeInTheDocument();
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(0);
  });

  it("uploads an empty payload when the reader returns a non-string result", async () => {
    vi.stubGlobal(
      "FileReader",
      class {
        result: string | ArrayBuffer | null = new ArrayBuffer(4);
        error: Error | null = null;
        onerror: (() => void) | null = null;
        onload: (() => void) | null = null;
        readAsDataURL() {
          this.onload?.();
        }
      },
    );
    mockFetch((_url, method) =>
      method === "POST" ? { json: { item: photo("odd") } } : photoList([]),
    );
    const { container } = render(<BookingPhotos bookingId="booking-1" />);
    await screen.findByText("No photos yet.");
    choose(container, [imageFile("odd.jpg")]);
    fireEvent.click(screen.getByRole("button", { name: "Upload photos" }));

    expect(await screen.findByText("Photo uploaded.")).toBeInTheDocument();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      contentBase64: "",
      contentType: "image/jpeg",
      fileName: "odd.jpg",
    });
  });

  it("ignores a list response that arrives after unmount", async () => {
    const pendingLoad = deferred<Reply>();
    const onChanged = vi.fn();
    mockFetch(() => pendingLoad.promise);
    const { unmount } = render(<BookingPhotos bookingId="booking-1" onChanged={onChanged} />);
    expect(screen.getByText("Loading photos…")).toBeInTheDocument();
    unmount();
    await act(async () => pendingLoad.resolve(photoList([photo("late")])));
    expect(onChanged).not.toHaveBeenCalled();
  });
});
