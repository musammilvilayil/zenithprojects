import { z } from "zod";

/** Loose shapes for Meta's webhook. Unknown fields are kept in the stored event and ignored here. */

const media = z.object({ id: z.string().optional(), mime_type: z.string().optional(), sha256: z.string().optional(), caption: z.string().optional(), filename: z.string().optional() }).optional();

export const messageSchema = z.object({
  id: z.string().min(1),
  from: z.string().optional(),
  from_user_id: z.string().optional(),
  to: z.string().optional(),
  to_user_id: z.string().optional(),
  timestamp: z.coerce.string(),
  type: z.string().default("unknown"),
  text: z.object({ body: z.string() }).optional(),
  button: z.object({ text: z.string().optional() }).optional(),
  interactive: z
    .object({ button_reply: z.object({ title: z.string().optional() }).optional(), list_reply: z.object({ title: z.string().optional() }).optional() })
    .optional(),
  reaction: z.object({ emoji: z.string().optional() }).optional(),
  location: z.object({ latitude: z.number(), longitude: z.number(), name: z.string().optional(), address: z.string().optional() }).optional(),
  image: media,
  video: media,
  audio: media,
  voice: media,
  sticker: media,
  document: media,
  errors: z.array(z.object({ title: z.string().optional(), message: z.string().optional() })).optional(),
  referral: z
    .object({ source_url: z.string().optional(), source_id: z.string().optional(), source_type: z.string().optional(), headline: z.string().optional(), body: z.string().optional(), ctwa_clid: z.string().optional() })
    .optional(),
  history_context: z.object({ status: z.string().optional() }).optional(),
});
export type IncomingMessage = z.infer<typeof messageSchema>;

const contactSchema = z.object({ profile: z.object({ name: z.string().optional(), username: z.string().optional() }).optional(), wa_id: z.string().optional(), user_id: z.string().optional() });

export const statusSchema = z.object({
  id: z.string(),
  status: z.string(),
  errors: z.array(z.object({ code: z.number().optional(), title: z.string().optional(), message: z.string().optional(), error_data: z.object({ details: z.string().optional() }).optional() })).optional(),
});

export const changeSchema = z.object({
  field: z.string(),
  value: z
    .object({
      metadata: z.object({ display_phone_number: z.string().optional(), phone_number_id: z.string().optional() }).optional(),
      contacts: z.array(contactSchema).optional(),
      messages: z.array(z.unknown()).optional(),
      statuses: z.array(z.unknown()).optional(),
      message_echoes: z.array(z.unknown()).optional(),
      state_sync: z
        .array(z.object({ type: z.string().optional(), action: z.string().optional(), contact: z.object({ full_name: z.string().optional(), first_name: z.string().optional(), phone_number: z.string().optional(), user_id: z.string().optional(), username: z.string().optional() }).optional() }))
        .optional(),
      history: z
        .array(
          z.object({
            threads: z.array(z.object({ id: z.string().optional(), context: z.object({ wa_id: z.string().optional(), user_id: z.string().optional(), username: z.string().optional() }).optional(), messages: z.array(z.unknown()).optional() })).optional(),
            errors: z.array(z.object({ code: z.number().optional(), message: z.string().optional() })).optional(),
          }),
        )
        .optional(),
      event: z.string().optional(),
    })
    .loose(),
});

export const payloadSchema = z.object({ object: z.string(), entry: z.array(z.object({ id: z.string().optional(), changes: z.array(z.unknown()).default([]) })).default([]) });

/** Readable text for any message type. Null when the message carries nothing but a file. */
export function messageText(message: IncomingMessage): string | null {
  const file = message.image ?? message.video ?? message.document ?? message.audio ?? message.voice ?? message.sticker;
  if (message.text) return message.text.body;
  if (message.button?.text) return message.button.text;
  const reply = message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title;
  if (reply) return reply;
  if (message.reaction) return message.reaction.emoji ? `Reacted ${message.reaction.emoji}` : "Removed a reaction";
  if (message.location) return [message.location.name, message.location.address, `${message.location.latitude}, ${message.location.longitude}`].filter(Boolean).join("\n");
  if (file) return file.caption ?? null;
  if (message.type === "unsupported" || message.errors?.length) return "This message type cannot be shown here. Open WhatsApp to see it.";
  return null;
}

export function messageMedia(message: IncomingMessage) {
  const file = message.image ?? message.video ?? message.document ?? message.audio ?? message.voice ?? message.sticker;
  return { mediaId: file?.id ?? null, mediaMimeType: file?.mime_type ?? null, mediaFilename: file?.filename ?? null, mediaSha256: file?.sha256 ?? null };
}

export function messageTime(message: IncomingMessage): Date {
  const seconds = Number(message.timestamp);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date();
}
