import type { Metadata } from "next";
import { SignOutButton } from "@/components/accounts/auth-forms";
import { PanelPage, Section } from "@/components/accounts/shell";
import { roleName } from "@/lib/accounts/roles";
import { requireViewer } from "@/lib/accounts/viewer";

export const metadata: Metadata = { title: "Account — Nebulion" };

export default async function AccountPage() {
  const viewer = await requireViewer("/account");
  const rows = [
    ["Name", viewer.name],
    ["Email", viewer.email],
    ["Role", roleName(viewer)],
    ...(viewer.member ? [["Organization", viewer.member.organizationName]] : []),
  ];
  return (
    <PanelPage title="Account" about="Who you are signed in as.">
      <Section title="Your details">
        <dl className="mb-4 grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <SignOutButton />
      </Section>
    </PanelPage>
  );
}
