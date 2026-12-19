import type { ReactNode } from "react";
import type { Command } from "../demo-model";
import type { Entity } from "../location-model";
import type { LocationKey } from "../location-copy";
import type { FieldOption } from "./fields";
import type { RecordRow } from "./model";

/** Shared prop shapes for the extracted registry-admin sections. */
export type PendingAction = {
  type: Command["type"];
  payload: Record<string, unknown>;
} | null;

export type PriceEdit = {
  visit: string;
  labor: string;
  parts: string;
  fee: string;
  commissionBps: string;
  discount: string;
};

export type FilterRenderer = (
  label: LocationKey,
  value: string,
  set: (value: string) => void,
  options: FieldOption[],
) => ReactNode;

export type StartEdit = (kind: string, record: RecordRow, which?: Entity) => void;
