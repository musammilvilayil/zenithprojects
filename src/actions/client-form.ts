"use server";

import { after } from "next/server";
import type { z } from "zod";
import { clientFileSchema, clientFormSchema } from "@/lib/schemas/client-form";
import { open } from "@/server/action";
import { clientIp } from "@/server/auth/session";
import { fillFromAbstract } from "@/server/crm/client-abstract";
import { limitClientForm, submitClientForm } from "@/server/crm/client-form";
import { startClientUpload } from "@/server/documents/service";

/** The public client form. These two only add; nothing stored is ever sent back. */
export async function startClientFile(input: z.input<typeof clientFileSchema>) {
  return open(clientFileSchema, input, async (file) => {
    await limitClientForm("file", await clientIp());
    return startClientUpload(file);
  });
}

export async function sendClientForm(input: Omit<z.input<typeof clientFormSchema>, "file">) {
  return open(clientFormSchema, input, async (form) => {
    await limitClientForm("send", await clientIp());
    const sent = await submitClientForm(form);
    if (sent) after(() => fillFromAbstract(sent.leadId, sent.documentId));
    return null;
  });
}
