"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  acceptRequest, cancelInvitation, closeRequest, createOrganization, deleteReport, invitePerson, removeMember, setLimits, setOrganizationLimit, setPaused, setPersonPaused, type Result,
} from "@/lib/accounts/actions";
import type { ReportKind } from "@/lib/accounts/dashboard";
import type { LimitSet } from "@/lib/accounts/usage";
import { AccountForm } from "./account-form";

/** A small button that acts; with `sure`, it asks once more in place first. */
function Act({ label, sure, act }: { label: string; sure?: string; act: () => Promise<Result> }) {
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const go = () =>
    start(async () => {
      const { error } = await act();
      if (error) toast.error(error);
      setAsking(false);
    });
  if (!asking) {
    return (
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => (sure ? setAsking(true) : go())}>
        {label}
      </Button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <Button size="sm" variant="destructive" disabled={busy} onClick={go}>
        {sure}
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(false)}>
        Keep
      </Button>
    </span>
  );
}

export const RemoveMember = ({ id }: { id: string }) => <Act label="Remove" sure="Remove this person" act={() => removeMember(id)} />;
export const CancelInvitation = ({ id }: { id: string }) => <Act label="Cancel" act={() => cancelInvitation(id)} />;
export const CloseRequest = ({ id }: { id: string }) => <Act label="Mark as done" act={() => closeRequest(id)} />;
export const PauseButton = ({ id, paused }: { id: string; paused: boolean }) => (
  <Act label={paused ? "Start again" : "Pause"} sure={paused ? undefined : "Pause and sign everyone out"} act={() => setPaused(id, !paused)} />
);

export const PausePerson = ({ id, paused }: { id: string; paused: boolean }) => (
  <Act label={paused ? "Start again" : "Pause"} sure={paused ? undefined : "Pause and sign out"} act={() => setPersonPaused(id, !paused)} />
);
export const DeleteReport = ({ kind, id }: { kind: ReportKind; id: string }) => <Act label="Delete" sure="Delete for good" act={() => deleteReport(kind, id)} />;

/** Makes the organization and shows the link for the person who asked. */
export const AcceptRequest = ({ id }: { id: string }) => <AccountForm inline button="Create organization" fields={[]} submit={() => acceptRequest(id)} />;

export function LimitsForm({ limits }: { limits: LimitSet }) {
  const field = (name: keyof LimitSet, label: string) => ({ name, label, type: "number" as const, autoComplete: "off", value: String(limits[name]) });
  return (
    <AccountForm
      inline
      button="Save"
      saved="Saved. It counts from the next run."
      fields={[field("organization", "Each organization"), field("person", "Each individual"), field("total", "Everyone together")]}
      submit={setLimits}
    />
  );
}

export function OrganizationLimitForm({ id, limit, standard }: { id: string; limit: number | null; standard: number }) {
  return (
    <AccountForm
      button="Save"
      saved="Saved. It counts from the next run."
      fields={[{ name: "limit", label: "Companies a month", type: "number", autoComplete: "off", optional: true, value: limit === null ? "" : String(limit), hint: `Leave empty for the standard ${standard}.` }]}
      submit={(form) => setOrganizationLimit(id, form)}
    />
  );
}

export function InviteForm({ organizationId, who }: { organizationId: string; who: string }) {
  return (
    <AccountForm
      inline
      button={`Invite ${who}`}
      fields={[{ name: "email", label: `Email of the new ${who}`, type: "email", autoComplete: "off" }]}
      submit={(form) => invitePerson(organizationId, form)}
    />
  );
}

export function NewOrganizationForm() {
  return (
    <AccountForm
      inline
      button="Create"
      fields={[
        { name: "name", label: "Organization", autoComplete: "off" },
        { name: "email", label: "Email of its admin", type: "email", autoComplete: "off" },
      ]}
      submit={createOrganization}
    />
  );
}
