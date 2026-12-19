// @vitest-environment node
import { readFile } from "node:fs/promises";
import express from "express";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createBookingChatHandlers } from "../chat";

const customer = "11111111-1111-4111-8111-111111111111";
const otherCustomer = "22222222-2222-4222-8222-222222222222";
const merchant = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherMerchant = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const technician = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const stranger = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const booking = "10000000-0000-4000-8000-000000000001";
const unassignedBooking = "10000000-0000-4000-8000-000000000002";
const cancelledBooking = "10000000-0000-4000-8000-000000000003";
const secondBooking = "10000000-0000-4000-8000-000000000004";
const missingBooking = "99999999-9999-4999-8999-999999999999";

type Booking = {
  status: string;
  customerId: string;
  merchantId: string | null;
  technicianSubjectId: string | null;
  technicianActive: boolean;
};
type Message = {
  id: string;
  booking_id: string;
  sender_id: string;
  sender_role: string;
  body: string;
  created_at: Date;
};

/**
 * In-memory fake pool: it interprets only the statements api/chat.ts issues,
 * against seeded booking/message/read state, so participant membership,
 * unread counting, and pagination are exercised end to end over HTTP.
 */
function fixture() {
  const bookings = new Map<string, Booking>([
    [
      booking,
      {
        status: "in_progress",
        customerId: customer,
        merchantId: merchant,
        technicianSubjectId: technician,
        technicianActive: true,
      },
    ],
    [
      unassignedBooking,
      {
        status: "offered",
        customerId: customer,
        merchantId: null,
        technicianSubjectId: null,
        technicianActive: false,
      },
    ],
    [
      cancelledBooking,
      {
        status: "cancelled",
        customerId: customer,
        merchantId: merchant,
        technicianSubjectId: null,
        technicianActive: false,
      },
    ],
    [
      secondBooking,
      {
        status: "accepted",
        customerId: customer,
        merchantId: otherMerchant,
        technicianSubjectId: null,
        technicianActive: false,
      },
    ],
  ]);
  const messages: Message[] = [];
  const reads = new Map<string, Date>();
  const identityStatus = new Map<string, string>();
  const audit: unknown[][] = [];
  let tick = 0;
  const nextTime = () => new Date(Date.UTC(2026, 11, 19, 6, tick++));

  const unreadFor = (bookingId: string, subjectId: string) => {
    const readAt = reads.get(`${bookingId}:${subjectId}`);
    return messages.filter(
      (message) =>
        message.booking_id === bookingId &&
        message.sender_id !== subjectId &&
        (!readAt || message.created_at > readAt),
    ).length;
  };
  const participates = (
    entry: Booking,
    subjectId: string,
    roles: { customer: boolean; merchant: boolean; technician: boolean },
  ) =>
    (entry.customerId === subjectId && roles.customer) ||
    (entry.merchantId === subjectId && roles.merchant) ||
    (entry.technicianActive && entry.technicianSubjectId === subjectId && roles.technician);

  const query = vi.fn(async (statement: string, values: unknown[] = []) => {
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(statement.trim())) return { rows: [] };
    if (statement.includes("INSERT INTO audit_log")) {
      audit.push(values);
      return { rows: [] };
    }
    if (statement.includes("SELECT status FROM identity_subject"))
      return { rows: [{ status: identityStatus.get(String(values[0])) ?? "active" }] };
    if (statement.includes("INSERT INTO booking_chat_message")) {
      const [id, bookingId, senderId, senderRole, body] = values as string[];
      const row: Message = {
        id,
        booking_id: bookingId,
        sender_id: senderId,
        sender_role: senderRole,
        body,
        created_at: nextTime(),
      };
      messages.push(row);
      return { rows: [row] };
    }
    if (statement.includes("INSERT INTO booking_chat_read")) {
      const key = `${String(values[0])}:${String(values[1])}`;
      const at = nextTime();
      const previous = reads.get(key);
      const lastReadAt = previous && previous > at ? previous : at;
      reads.set(key, lastReadAt);
      return { rows: [{ last_read_at: lastReadAt }] };
    }
    // Total unread across bookings (joined participant check).
    if (statement.includes("AS unread_count") && statement.includes("JOIN service_booking")) {
      const [subjectId, isCustomer, isMerchant, isTechnician] = values as [
        string,
        boolean,
        boolean,
        boolean,
      ];
      const unread = [...bookings.entries()]
        .filter(([, entry]) =>
          participates(entry, subjectId, {
            customer: isCustomer,
            merchant: isMerchant,
            technician: isTechnician,
          }),
        )
        .reduce((sum, [bookingId]) => sum + unreadFor(bookingId, subjectId), 0);
      return { rows: [{ unread_count: unread }] };
    }
    if (statement.includes("AS unread_count"))
      return { rows: [{ unread_count: unreadFor(String(values[0]), String(values[1])) }] };
    if (statement.includes("technician_subject_id")) {
      const entry = bookings.get(String(values[0]));
      if (!entry) return { rows: [] };
      return {
        rows: [
          {
            id: values[0],
            status: entry.status,
            customer_id: entry.customerId,
            merchant_id: entry.merchantId,
            technician_subject_id: entry.technicianActive ? entry.technicianSubjectId : null,
          },
        ],
      };
    }
    if (statement.includes("SELECT count(*)::int AS total FROM booking_chat_message"))
      return {
        rows: [{ total: messages.filter((message) => message.booking_id === values[0]).length }],
      };
    if (statement.includes("FROM booking_chat_message")) {
      const [bookingId, limit, offset] = values as [string, number, number];
      const rows = messages
        .filter((message) => message.booking_id === bookingId)
        .sort(
          (a, b) => a.created_at.getTime() - b.created_at.getTime() || a.id.localeCompare(b.id),
        );
      return {
        rows: rows
          .slice(offset, offset + limit)
          .map((row) => ({ ...row, total_count: rows.length })),
      };
    }
    throw new Error(`Unexpected SQL in fake pool: ${statement}`);
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;

  const chat = createBookingChatHandlers(pool);
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const subject = req.get("x-subject-id");
    if (subject)
      res.locals.auth = {
        subjectId: subject,
        roles: (req.get("x-roles") ?? "customer").split(","),
      };
    next();
  });
  app.get("/bookings/:bookingId/chat/messages", chat.listBookingChatMessages);
  app.post("/bookings/:bookingId/chat/messages", chat.postBookingChatMessage);
  app.post("/bookings/:bookingId/chat/read", chat.markBookingChatRead);
  app.get("/bookings/:bookingId/chat/unread-count", chat.getBookingChatUnreadCount);
  app.get("/chat/unread-count", chat.getChatUnreadCount);

  return { app, pool, bookings, messages, audit, identityStatus };
}

const as = (req: request.Test, subjectId: string, roles: string) =>
  req.set("x-subject-id", subjectId).set("x-roles", roles);
const asCustomer = (req: request.Test) => as(req, customer, "customer");
const asMerchant = (req: request.Test) => as(req, merchant, "merchant");
const asTechnician = (req: request.Test) => as(req, technician, "technician");
const thread = (id = booking) => `/bookings/${id}/chat/messages`;

describe("booking chat", () => {
  it("requires sign-in and never touches the database without an actor", async () => {
    const { app, pool } = fixture();
    await request(app).get(thread()).expect(401);
    await request(app).post(thread()).send({ body: "hello" }).expect(401);
    await request(app).post(`/bookings/${booking}/chat/read`).send({}).expect(401);
    await request(app).get(`/bookings/${booking}/chat/unread-count`).expect(401);
    await request(app).get("/chat/unread-count").expect(401);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("lets customer, assigned merchant, and assigned technician exchange messages", async () => {
    const { app, audit } = fixture();
    const sent = await asCustomer(request(app).post(thread()))
      .send({ body: "  Please come after 5 pm.  " })
      .expect(201);
    expect(sent.headers["cache-control"]).toBe("no-store");
    expect(sent.body.item).toMatchObject({
      bookingId: booking,
      senderRole: "customer",
      mine: true,
      body: "Please come after 5 pm.", // trimmed before storing
    });
    expect(sent.body.item).not.toHaveProperty("senderId");

    await asMerchant(request(app).post(thread()))
      .send({ body: "Our technician is on the way." })
      .expect(201);
    await asTechnician(request(app).post(thread()))
      .send({ body: "I will reach in 20 minutes." })
      .expect(201);

    const listed = await asCustomer(request(app).get(thread())).expect(200);
    expect(listed.body.pagination).toEqual({ limit: 50, offset: 0, total: 3 });
    expect(listed.body.canSend).toBe(true);
    expect(listed.body.bookingStatus).toBe("in_progress");
    expect(
      listed.body.items.map((item: { senderRole: string; mine: boolean }) => [
        item.senderRole,
        item.mine,
      ]),
    ).toEqual([
      ["customer", true],
      ["merchant", false],
      ["technician", false],
    ]);
    expect(JSON.stringify(listed.body)).not.toContain(merchant);
    expect(JSON.stringify(listed.body)).not.toContain(technician);

    // Every send is audited with role/length only, never the message text.
    expect(audit.map((entry) => entry[3])).toEqual([
      "booking.chat_message_sent",
      "booking.chat_message_sent",
      "booking.chat_message_sent",
    ]);
    expect(JSON.stringify(audit)).not.toContain("Please come after");
    expect(JSON.parse(String(audit[0][6]))).toEqual({ senderRole: "customer", bodyLength: 23 });
  });

  it("hides the thread from non-participants exactly like a missing booking", async () => {
    const { app, messages } = fixture();
    await asCustomer(request(app).post(thread())).send({ body: "private" }).expect(201);
    for (const [subjectId, roles] of [
      [otherCustomer, "customer"],
      [otherMerchant, "merchant"],
      [stranger, "technician"],
      [stranger, "admin,support"],
    ] as const) {
      const listed = await as(request(app).get(thread()), subjectId, roles).expect(404);
      expect(listed.body.error.code).toBe("BOOKING_NOT_FOUND");
      await as(request(app).post(thread()), subjectId, roles)
        .send({ body: "let me in" })
        .expect(404);
      await as(request(app).post(`/bookings/${booking}/chat/read`), subjectId, roles)
        .send({})
        .expect(404);
      await as(request(app).get(`/bookings/${booking}/chat/unread-count`), subjectId, roles).expect(
        404,
      );
    }
    const missing = await asCustomer(request(app).get(thread(missingBooking))).expect(404);
    expect(missing.body.error.code).toBe("BOOKING_NOT_FOUND");
    expect(messages).toHaveLength(1);
  });

  it("fails closed when the session role does not match the participant slot", async () => {
    const { app } = fixture();
    // The booking's customer signed in with only a merchant role, and the
    // assigned merchant with only a customer role: both 403, never chat.
    const res = await as(request(app).get(thread()), customer, "merchant").expect(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    await as(request(app).post(thread()), merchant, "customer").send({ body: "hello" }).expect(403);
    // Holding the matching role among others works.
    await as(request(app).get(thread()), customer, "customer,merchant").expect(200);
  });

  it("revokes a deactivated technician immediately", async () => {
    const { app, bookings } = fixture();
    await asTechnician(request(app).get(thread())).expect(200);
    bookings.get(booking)!.technicianActive = false;
    await asTechnician(request(app).get(thread())).expect(404);
    await asTechnician(request(app).post(thread())).send({ body: "still here?" }).expect(404);
  });

  it("validates message length and shape before storing anything", async () => {
    const { app, messages } = fixture();
    for (const body of [
      {},
      { body: "" },
      { body: "   " },
      { body: "x".repeat(2001) },
      { body: 42 },
      { body: "ok", senderId: merchant },
      { message: "wrong field" },
    ])
      await asCustomer(request(app).post(thread())).send(body).expect(400);
    await asCustomer(request(app).post(thread("not-a-uuid")))
      .send({ body: "hello" })
      .expect(400);
    await asCustomer(request(app).get(`${thread()}?limit=0`)).expect(400);
    await asCustomer(request(app).get(`${thread()}?limit=101`)).expect(400);
    expect(messages).toHaveLength(0);
    // Exactly at the limit is accepted.
    await asCustomer(request(app).post(thread()))
      .send({ body: "x".repeat(2000) })
      .expect(201);
    expect(messages).toHaveLength(1);
  });

  it("opens chat only once a provider is assigned and closes it on cancellation", async () => {
    const { app, bookings } = fixture();
    const waiting = await asCustomer(request(app).get(thread(unassignedBooking))).expect(200);
    expect(waiting.body).toMatchObject({ items: [], canSend: false, bookingStatus: "offered" });
    const refused = await asCustomer(request(app).post(thread(unassignedBooking)))
      .send({ body: "anyone there?" })
      .expect(409);
    expect(refused.body.error.code).toBe("CHAT_NOT_AVAILABLE");

    const cancelled = await asCustomer(request(app).get(thread(cancelledBooking))).expect(200);
    expect(cancelled.body.canSend).toBe(false);
    await asCustomer(request(app).post(thread(cancelledBooking)))
      .send({ body: "why cancelled?" })
      .expect(409);
    // History stays readable after completion and follow-ups can be sent.
    bookings.get(booking)!.status = "completed";
    await asCustomer(request(app).post(thread()))
      .send({ body: "Thank you, it works now." })
      .expect(201);
  });

  it("refuses new messages for a non-active identity", async () => {
    const { app, identityStatus, messages } = fixture();
    identityStatus.set(customer, "deletion_pending");
    const res = await asCustomer(request(app).post(thread())).send({ body: "hello" }).expect(403);
    expect(res.body.error.code).toBe("ACCOUNT_UNAVAILABLE");
    expect(messages).toHaveLength(0);
  });

  it("counts unread per participant and mark-read clears only your own", async () => {
    const { app } = fixture();
    await asMerchant(request(app).post(thread())).send({ body: "We accepted." }).expect(201);
    await asTechnician(request(app).post(thread())).send({ body: "On my way." }).expect(201);

    const customerUnread = await asCustomer(
      request(app).get(`/bookings/${booking}/chat/unread-count`),
    ).expect(200);
    expect(customerUnread.body).toEqual({ bookingId: booking, unreadCount: 2 });
    // Own messages never count; the merchant has only the technician's unread.
    const merchantUnread = await asMerchant(
      request(app).get(`/bookings/${booking}/chat/unread-count`),
    ).expect(200);
    expect(merchantUnread.body.unreadCount).toBe(1);

    const marked = await asCustomer(request(app).post(`/bookings/${booking}/chat/read`))
      .send({})
      .expect(200);
    expect(marked.body).toMatchObject({ bookingId: booking, unreadCount: 0 });
    expect(marked.body.readAt).toBeTruthy();
    // The technician's unread is untouched by the customer reading.
    const technicianUnread = await asTechnician(
      request(app).get(`/bookings/${booking}/chat/unread-count`),
    ).expect(200);
    expect(technicianUnread.body.unreadCount).toBe(1);

    // A later message becomes unread again; re-marking is idempotent.
    await asMerchant(request(app).post(thread())).send({ body: "Reached?" }).expect(201);
    const again = await asCustomer(
      request(app).get(`/bookings/${booking}/chat/unread-count`),
    ).expect(200);
    expect(again.body.unreadCount).toBe(1);
    await asCustomer(request(app).post(`/bookings/${booking}/chat/read`))
      .send({})
      .expect(200);
    const remarked = await asCustomer(request(app).post(`/bookings/${booking}/chat/read`))
      .send({})
      .expect(200);
    expect(remarked.body.unreadCount).toBe(0);
  });

  it("totals unread across the actor's bookings only", async () => {
    const { app } = fixture();
    await asMerchant(request(app).post(thread())).send({ body: "one" }).expect(201);
    await as(request(app).post(thread(secondBooking)), otherMerchant, "merchant")
      .send({ body: "two" })
      .expect(201);
    // A thread the customer is not part of must not inflate their badge.
    await asCustomer(request(app).post(thread())).send({ body: "mine" }).expect(201);

    const total = await asCustomer(request(app).get("/chat/unread-count")).expect(200);
    expect(total.body).toEqual({ unreadCount: 2 });
    const merchantTotal = await asMerchant(request(app).get("/chat/unread-count")).expect(200);
    expect(merchantTotal.body.unreadCount).toBe(1); // only the customer's reply
    const strangerTotal = await as(
      request(app).get("/chat/unread-count"),
      stranger,
      "customer,merchant,technician",
    ).expect(200);
    expect(strangerTotal.body.unreadCount).toBe(0);
    // Reading one thread drops the total by that thread's unread only.
    await asCustomer(request(app).post(`/bookings/${booking}/chat/read`))
      .send({})
      .expect(200);
    const after = await asCustomer(request(app).get("/chat/unread-count")).expect(200);
    expect(after.body.unreadCount).toBe(1);
  });

  it("paginates oldest first with a true total beyond the last page", async () => {
    const { app } = fixture();
    for (const body of ["first", "second", "third"])
      await asCustomer(request(app).post(thread())).send({ body }).expect(201);
    const page = await asCustomer(request(app).get(`${thread()}?limit=2&offset=0`)).expect(200);
    expect(page.body.items.map((item: { body: string }) => item.body)).toEqual(["first", "second"]);
    expect(page.body.pagination).toEqual({ limit: 2, offset: 0, total: 3 });
    const last = await asCustomer(request(app).get(`${thread()}?limit=2&offset=2`)).expect(200);
    expect(last.body.items.map((item: { body: string }) => item.body)).toEqual(["third"]);
    const beyond = await asCustomer(request(app).get(`${thread()}?limit=2&offset=9`)).expect(200);
    expect(beyond.body.items).toEqual([]);
    expect(beyond.body.pagination.total).toBe(3);
  });
});

describe("migration 015", () => {
  it("creates message and per-participant read tables with constraints and indexes", async () => {
    const migration = await readFile(
      new URL("../migrations/015_booking_chat.sql", import.meta.url),
      "utf8",
    );
    expect(migration).toContain("CREATE TABLE booking_chat_message");
    expect(migration).toContain("CREATE TABLE booking_chat_read");
    expect(migration).toContain(
      "booking_id uuid NOT NULL REFERENCES service_booking(id) ON DELETE RESTRICT",
    );
    expect(migration).toContain(
      "sender_id uuid NOT NULL REFERENCES identity_subject(id) ON DELETE RESTRICT",
    );
    expect(migration).toContain("CHECK (sender_role IN ('customer', 'merchant', 'technician'))");
    expect(migration).toContain("CHECK (length(btrim(body)) BETWEEN 1 AND 2000)");
    expect(migration).toContain("PRIMARY KEY (booking_id, subject_id)");
    for (const index of ["booking_chat_message_booking_idx", "booking_chat_message_sender_idx"])
      expect(migration).toContain(index);
  });
});
