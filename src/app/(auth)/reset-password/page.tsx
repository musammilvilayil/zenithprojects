import type { Metadata } from "next";
import { ResetForm } from "@/components/auth-forms";
import { Notice, TextLink } from "@/components/common";
import { findReset } from "@/server/auth/service";

export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const valid = token.length > 10 && !!(await findReset(token));
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Choose a new password</h1>
      {valid ? (
        <ResetForm token={token} />
      ) : (
        <Notice tone="warning" title="This link no longer works" action={<TextLink href="/forgot-password">Ask for a new link</TextLink>}>
          It has expired or was already used.
        </Notice>
      )}
    </>
  );
}
