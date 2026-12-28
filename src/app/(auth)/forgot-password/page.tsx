import type { Metadata } from "next";
import { ForgotForm } from "@/components/auth-forms";
import { Notice, TextLink } from "@/components/common";
import { getIntegration, missingFields } from "@/server/integrations/store";

export const metadata: Metadata = { title: "Reset password" };
export const dynamic = "force-dynamic";

export default async function ForgotPage() {
  const ready = !missingFields("email", await getIntegration("email")).length;
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">Reset your password</h1>
      {ready ? (
        <>
          <p className="mb-6 text-sm text-muted-foreground">Enter the email you sign in with.</p>
          <ForgotForm />
        </>
      ) : (
        <Notice tone="warning" title="Reset emails are not set up yet">
          The owner can give you a temporary password from Settings, Users. On the server, run npm run user:password with your email.
        </Notice>
      )}
      <p className="mt-6 text-sm text-muted-foreground">
        <TextLink href="/login">Back to sign in</TextLink>
      </p>
    </>
  );
}
