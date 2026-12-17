// @vitest-environment node
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApiApp } from "../app";
import { defaultRepository } from "../db/repository";
import { defaultAuthService } from "../services/auth-service";

describe("Complete Booking & Service Lifecycle", () => {
  const app = createApiApp({ environment: "test", allowedOrigins: ["http://localhost:5173"] });

  beforeEach(() => {
    defaultRepository.reset();
  });

  it("keeps booking and invoice references unique for simultaneous local demo requests", async () => {
    const customer = defaultRepository.users.get("usr-cust-001")!;
    const token = defaultAuthService.generateToken(customer);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
    try {
      const book = (serviceTitle: string) =>
        request(app)
          .post("/api/v1/bookings")
          .set("Authorization", `Bearer ${token}`)
          .send({
            category: "electrician",
            serviceTitle,
            description: "Synthetic demo booking",
            address: "Test fixture address, Tanuku",
            latitude: 16.7565,
            longitude: 81.6812,
          })
          .expect(201);
      const results = await Promise.all([book("Inspect first outlet"), book("Inspect second outlet")]);
      const bookings = results.map(({ body }) => body.booking);
      expect(bookings[0].bookingReference).not.toBe(bookings[1].bookingReference);
      expect(bookings.every((booking) => booking.bookingReference.startsWith("FIX-ELE-"))).toBe(true);
      const invoices = await Promise.all(
        bookings.map((booking) =>
          request(app)
            .get(`/api/v1/bookings/${booking.id}/invoice`)
            .set("Authorization", `Bearer ${token}`)
            .expect(200),
        ),
      );
      expect(invoices.map(({ body }) => body.invoice.invoiceNumber)).toEqual(
        bookings.map((booking) => `INV-${booking.bookingReference}`),
      );
      const repeat = await request(app)
        .get(`/api/v1/bookings/${bookings[0].id}/invoice`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
      expect(repeat.body.invoice.invoiceNumber).toBe(
        invoices[0].body.invoice.invoiceNumber,
      );
    } finally {
      clock.mockRestore();
    }
  });

  it("requires a timezone-qualified time for a local scheduled demo booking", async () => {
    const customer = defaultRepository.users.get("usr-cust-001")!;
    const token = defaultAuthService.generateToken(customer);
    const bookingCount = defaultRepository.bookings.size;
    const book = (scheduledTime?: string) =>
      request(app)
        .post("/api/v1/bookings")
        .set("Authorization", `Bearer ${token}`)
        .send({
          category: "plumbing",
          serviceTitle: "Scheduled tap inspection",
          description: "Check a leaking tap during a synthetic booking.",
          address: "Synthetic address, Tanuku",
          latitude: 16.758,
          longitude: 81.679,
          scheduledType: "scheduled",
          scheduledTime,
        });
    for (const value of [undefined, "next morning", "2030-01-12T10:00:00"]) {
      const result = await book(value).expect(400);
      expect(result.body.error.code).toBe("INVALID_INPUT");
    }
    expect(defaultRepository.bookings.size).toBe(bookingCount);

    const validTime = "2030-01-12T10:00:00+05:30";
    const valid = await book(validTime).expect(201);
    expect(valid.body.booking).toMatchObject({ scheduledType: "scheduled", scheduledTime: validTime });
  });

  it("completes full end-to-end service lifecycle from request to settlement and review", async () => {
    // Users & Tokens
    const customer = defaultRepository.users.get("usr-cust-001")!;
    const custToken = defaultAuthService.generateToken(customer);

    const merchantUser = defaultRepository.users.get("usr-merch-001")!;
    const merchToken = defaultAuthService.generateToken(merchantUser);

    // 1. Customer creates booking
    const createRes = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${custToken}`)
      .send({
        category: "electrician",
        serviceTitle: "Main Board Short Circuit Repair",
        description: "Power cut in living room and burning smell from MCB.",
        address: "Near Tanuku Head Post Office, Tanuku",
        latitude: 16.7565,
        longitude: 81.6812,
      })
      .expect(201);

    const bookingId = createRes.body.booking.id;
    expect(createRes.body.booking.status).toBe("offered");

    // 2. Merchant accepts booking
    const acceptRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/accept`)
      .set("Authorization", `Bearer ${merchToken}`)
      .send({ merchantId: "mch-001" })
      .expect(200);

    expect(acceptRes.body.booking.status).toBe("accepted");
    expect(acceptRes.body.booking.merchantId).toBe("mch-001");

    // 3. Merchant assigns technician
    const assignRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/assign-technician`)
      .set("Authorization", `Bearer ${merchToken}`)
      .send({ technicianId: "tch-001" })
      .expect(200);

    expect(assignRes.body.booking.status).toBe("technician_assigned");
    expect(assignRes.body.booking.technicianId).toBe("tch-001");

    // Progress is monotonic and replaying the same update does not notify twice.
    const progress = (status: "on_the_way" | "arrived") =>
      request(app)
        .post(`/api/v1/bookings/${bookingId}/progress`)
        .set("Authorization", `Bearer ${merchToken}`)
        .send({ status });
    const notificationCount = defaultRepository.notifications.size;
    const earlyArrival = await progress("arrived").expect(409);
    expect(earlyArrival.body.error.code).toBe("PROGRESS_CONFLICT");
    expect(defaultRepository.bookings.get(bookingId)).toMatchObject({ status: "technician_assigned", updatedAt: assignRes.body.booking.updatedAt });
    expect(defaultRepository.notifications.size).toBe(notificationCount);

    const departure = await progress("on_the_way").expect(200);
    const duplicate = await progress("on_the_way").expect(200);
    expect(duplicate.body.booking).toEqual(departure.body.booking);
    expect(defaultRepository.notifications.size).toBe(notificationCount + 1);

    const arrivedRes = await progress("arrived").expect(200);
    expect(arrivedRes.body.booking.status).toBe("arrived");
    await progress("on_the_way").expect(409);
    expect(defaultRepository.bookings.get(bookingId)).toMatchObject({ status: "arrived", updatedAt: arrivedRes.body.booking.updatedAt });
    expect(defaultRepository.notifications.size).toBe(notificationCount + 2);

    // 5. Technician submits inspection quote
    const quoteRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/quote`)
      .set("Authorization", `Bearer ${merchToken}`)
      .send({
        technicianId: "tch-001",
        items: [
          { description: "63A 2-Pole MCB Replacement", amount: 450 },
          { description: "Short circuit wiring labor", amount: 250 },
        ],
        laborAmount: 250,
        partsAmount: 450,
      })
      .expect(201);

    const quoteId = quoteRes.body.quote.id;
    expect(quoteRes.body.quote.totalAmount).toBe(149 + 250 + 450 + 50); // Inspection + Labor + Parts + Platform fee

    // 6. Customer accepts quote
    const quoteRespondRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/quote/respond`)
      .set("Authorization", `Bearer ${custToken}`)
      .send({ quoteId, accept: true })
      .expect(200);

    expect(quoteRespondRes.body.booking.status).toBe("in_progress");

    // 7. Technician completes work
    const completeRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/complete`)
      .set("Authorization", `Bearer ${merchToken}`)
      .expect(200);

    expect(completeRes.body.booking.status).toBe("completed");

    const recipients = [[custToken, customer.id, 6], [merchToken, merchantUser.id, 1]] as const;
    for (const [token, ownerId, minimum] of recipients) {
      const getNotifications = () =>
        request(app).get("/api/v1/notifications").set("Authorization", `Bearer ${token}`).expect(200);
      const inbox = await getNotifications();
      expect(inbox.body.notifications.length).toBeGreaterThanOrEqual(minimum);
      for (const notification of inbox.body.notifications) {
        expect(notification.userId).toBe(ownerId);
        const result = await request(app)
          .post(`/api/v1/notifications/${notification.id}/read`)
          .set("Authorization", `Bearer ${token}`)
          .expect(200);
        expect(result.body.notification).toMatchObject({ id: notification.id, status: "read" });
      }
      const readInbox = await getNotifications();
      expect(readInbox.body.notifications.map((item: { status: string }) => item.status))
        .toEqual(inbox.body.notifications.map(() => "read"));
    }

    // 8. Payment settlement (Cash on completion)
    const paymentRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/payment`)
      .set("Authorization", `Bearer ${custToken}`)
      .send({ paymentMethod: "cash_on_completion" })
      .expect(200);

    expect(paymentRes.body.booking.status).toBe("settled");
    expect(paymentRes.body.booking.paymentStatus).toBe("paid");

    // 9. Customer retrieves invoice breakdown
    const invoiceRes = await request(app)
      .get(`/api/v1/bookings/${bookingId}/invoice`)
      .set("Authorization", `Bearer ${custToken}`)
      .expect(200);

    expect(invoiceRes.body.invoice.invoiceNumber).toContain("INV-FIX");
    expect(invoiceRes.body.invoice.paymentStatus).toBe("paid");
    expect(invoiceRes.body.invoice.items.length).toBeGreaterThanOrEqual(4);

    const merchantBeforeReview = await request(app).get("/api/v1/merchants/mch-001").expect(200);

    // Overlapping identical submissions must agree on one receipt.
    const samePayload = {
      rating: 5,
      comment: "Excellent timely work by Prasad Rao. Problem solved professionally.",
    };
    const submitReview = () =>
      request(app)
        .post(`/api/v1/bookings/${bookingId}/review`)
        .set("Authorization", `Bearer ${custToken}`)
        .send(samePayload);
    const responses = await Promise.all([submitReview(), submitReview()]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    const [reviewRes, replay] = responses;
    expect(reviewRes.body.review.rating).toBe(5);
    expect(replay.body.review).toEqual(reviewRes.body.review);


    const conflict = await request(app)
      .post(`/api/v1/bookings/${bookingId}/review`)
      .set("Authorization", `Bearer ${custToken}`)
      .send({ ...samePayload, rating: 1 })
      .expect(409);
    expect(conflict.body.error.code).toBe("REVIEW_ALREADY_EXISTS");

    // Verify merchant rating was updated
    const merchantProfile = await request(app).get("/api/v1/merchants/mch-001").expect(200);
    expect(merchantProfile.body.merchant.totalReviews).toBe(
      merchantBeforeReview.body.merchant.totalReviews + 1,
    );
  });

  it("allows cancellation before work completion", async () => {
    const customer = defaultRepository.users.get("usr-cust-001")!;
    const custToken = defaultAuthService.generateToken(customer);

    const createRes = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${custToken}`)
      .send({
        category: "plumbing",
        serviceTitle: "Kitchen Sink Blockage",
        description: "Water backing up into sink.",
        address: "Rashtrapathy Road, Tanuku",
        latitude: 16.758,
        longitude: 81.679,
      })
      .expect(201);

    const bookingId = createRes.body.booking.id;

    const cancelRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/cancel`)
      .set("Authorization", `Bearer ${custToken}`)
      .send({ reason: "Issue was resolved by family plumber." })
      .expect(200);

    expect(cancelRes.body.booking.status).toBe("cancelled");
    expect(cancelRes.body.booking.cancellationReason).toContain("resolved by family plumber");

    const submitCancellation = (reason: string) =>
      request(app)
        .post(`/api/v1/bookings/${bookingId}/cancel`)
        .set("Authorization", `Bearer ${custToken}`)
        .send({ reason });
    const replay = await submitCancellation("Issue was resolved by family plumber.").expect(200);
    expect(replay.body.booking).toEqual(cancelRes.body.booking);

    const declined = await submitCancellation("Different reason, no receipt replacement.").expect(409);
    expect(declined.body.error.code).toBe("CANCELLATION_ALREADY_RECORDED");
    expect(defaultRepository.bookings.get(bookingId)).toMatchObject({
      cancelledBy: customer.id,
      cancellationReason: cancelRes.body.booking.cancellationReason,
      updatedAt: cancelRes.body.booking.updatedAt,
    });
    const original = await submitCancellation("Issue was resolved by family plumber.").expect(200);
    expect(original.body.booking).toEqual(cancelRes.body.booking);
  });
});
