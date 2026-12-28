"use client";

import { useState } from "react";
import { changePassword, forgotPassword, login, resetPassword } from "@/actions/auth";
import { Notice, TextLink } from "@/components/common";
import { AutoForm } from "@/components/form/auto-form";
import { changePasswordSchema, forgotSchema, loginSchema, resetSchema } from "@/lib/schemas/account";

/** Only paths inside this app. Anything else goes to the dashboard. */
function safePath(next: string | undefined): string {
  return next && /^\/(?![/\\])/.test(next) ? next : "/";
}

export function LoginForm({ next }: { next?: string }) {
  return (
    <AutoForm
      compact
      schema={loginSchema}
      action={login}
      defaults={{ email: "", password: "" }}
      submitLabel="Sign in"
      redirectTo={() => safePath(next)}
      groups={[
        {
          fields: [
            { name: "email", label: "Email", type: "email", autoComplete: "username", full: true },
            { name: "password", label: "Password", type: "password", autoComplete: "current-password", full: true },
          ],
        },
      ]}
    />
  );
}

export function ForgotForm() {
  const [sent, setSent] = useState(false);
  if (sent) return <Notice title="Check your email">If that address has an account, a reset link is on its way. It works for one hour.</Notice>;
  return <AutoForm compact schema={forgotSchema} action={forgotPassword} defaults={{ email: "" }} submitLabel="Send reset link" onSuccess={() => setSent(true)} groups={[{ fields: [{ name: "email", label: "Email", type: "email", autoComplete: "username", full: true }] }]} />;
}

const newPassword = [
  { name: "password", label: "New password", type: "password" as const, autoComplete: "new-password", full: true, hint: "At least 10 characters." },
  { name: "repeat", label: "Repeat new password", type: "password" as const, autoComplete: "new-password", full: true },
];

export function ResetForm({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  if (done) {
    return (
      <Notice title="Password changed" action={<TextLink href="/login">Sign in</TextLink>}>
        Every other session has been signed out.
      </Notice>
    );
  }
  return <AutoForm compact schema={resetSchema} action={resetPassword} defaults={{ token, password: "", repeat: "" }} submitLabel="Save new password" onSuccess={() => setDone(true)} groups={[{ fields: newPassword }]} />;
}

export function ChangePasswordForm({ first }: { first?: boolean }) {
  const [round, setRound] = useState(0);
  return (
    <AutoForm
      key={round}
      compact
      schema={changePasswordSchema}
      action={changePassword}
      defaults={{ current: "", password: "", repeat: "" }}
      submitLabel="Save new password"
      successMessage="Password changed"
      redirectTo={first ? () => "/" : undefined}
      onSuccess={() => !first && setRound(round + 1)}
      groups={[{ fields: [{ name: "current", label: first ? "Temporary password" : "Current password", type: "password", autoComplete: "current-password", full: true }, ...newPassword] }]}
    />
  );
}
