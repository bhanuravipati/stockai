"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cancelInvitation, closeRequest, createOrganization, invitePerson, removeMember, setPaused, type Result } from "@/lib/accounts/actions";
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
