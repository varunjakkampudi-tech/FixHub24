import { Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PageShell, PageTop, Notice } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt, categoryLabel, statusLabel } from "../demo-copy";
import { money, type Role } from "../demo-model";
import { offerState, placeLabel } from "../location-model";
import { lt } from "../location-copy";
import { DemoWorkspace, RoleGate } from "./shared";
import { DemoBookingDetail } from "./booking-detail";

export function DemoBookings({
  role = "customer",
  detail = false,
}: {
  role?: Role;
  detail?: boolean;
  mode?: string;
}) {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const id = path.split("/")[3] ?? "";
  const b = demo.state.bookings.find((b) => b.id === (id === "demo" ? demo.lastBookingId : id));
  return (
    <PageShell role={role}>
      <DemoWorkspace role={role}>
        <RoleGate role={role}>
          <PageTop title={dt("bookings", locale)} />
          {detail ? (
            b ? (
              <DemoBookingDetail key={b.id} booking={b} />
            ) : (
              <Notice>{dt("notFound", locale)}</Notice>
            )
          ) : (
            <>
              <Button asChild>
                <Link to="/customer/book/new">{dt("newBooking", locale)}</Link>
              </Button>
              <BookingList role={role} />
            </>
          )}
        </RoleGate>
      </DemoWorkspace>
    </PageShell>
  );
}

export function BookingList({ role, targetId }: { role: Role; targetId?: string | undefined }) {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const records = demo.state.bookings
    .filter((b) =>
      role === "customer"
        ? b.customerId === demo.persona?.id
        : role === "merchant"
          ? b.offers.includes(demo.persona?.merchantId ?? "") ||
            b.merchantId === demo.persona?.merchantId
          : role === "technician"
            ? b.technicianId === demo.persona?.id
            : true,
    )
    .filter((b) => `${b.id} ${b.problem} ${b.zone}`.toLowerCase().includes(search.toLowerCase()));
  const b = targetId
    ? records.find((b) => b.id === targetId)
    : (records.find((b) => b.id === selected) ?? records[0]);
  return (
    <>
      <label className="form-label mt-5" htmlFor="demo-search">
        {locale === "te-IN" ? "అభ్యర్థనలు వెతకండి" : "Search requests"}
      </label>
      <input
        id="demo-search"
        className="form-input mb-5"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="demo-master-detail">
        <div className="demo-job-list">
          {records.map((job) => (
            <Button
              variant={job.id === b?.id ? "secondary" : "outline"}
              key={job.id}
              className="demo-job-button"
              onClick={() => {
                setSelected(job.id);
                demo.clearError();
              }}
            >
              <span>
                <strong>
                  {job.id} · {categoryLabel(job.category, locale)}
                </strong>
                <span>
                  {role === "merchant" && job.merchantId !== demo.persona?.merchantId
                    ? lt(
                        offerState(job, demo.persona?.merchantId ?? "") as
                          | "closed"
                          | "offered"
                          | "viewed"
                          | "declined"
                          | "expired"
                          | "cancelled"
                          | "no_availability",
                        locale,
                      )
                    : statusLabel(job.status, locale)}
                </span>
                <span>
                  {placeLabel(job.zone, locale)} · {job.date} ·{" "}
                  {money((job.quote ?? job.estimate).total, locale)}
                </span>
              </span>
            </Button>
          ))}
          {!records.length && <p>{dt("noJobs", locale)}</p>}
        </div>
        {targetId && !b && <Notice>{dt("notFound", locale)}</Notice>}
        {b && (
          <section className="demo-detail-region">
            <DemoBookingDetail key={b.id} booking={b} />
          </section>
        )}
      </div>
    </>
  );
}
