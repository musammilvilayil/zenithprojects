import { z } from "zod";
import { keys, NOTIFICATION_TYPE, ROLE } from "../labels";
import { email, id, optionalPhone, optionalText, text } from "./fields";

export const password = z.string().min(10, "Use at least 10 characters").max(200, "Use fewer than 200 characters");

export const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password").max(200) });
export const forgotSchema = z.object({ email });

const matching = (value: { password: string; repeat: string }, ctx: z.RefinementCtx) => {
  if (value.password !== value.repeat) ctx.addIssue({ code: "custom", path: ["repeat"], message: "The passwords do not match" });
};

export const resetSchema = z.object({ token: z.string().min(10).max(200), password, repeat: z.string() }).superRefine(matching);
export const changePasswordSchema = z.object({ current: z.string().min(1, "Enter your current password").max(200), password, repeat: z.string() }).superRefine(matching);

export const profileSchema = z.object({ name: text("your name", 80), email, phone: optionalPhone });

export const userSchema = z.object({ id: id("an account"), name: text("a name", 80), email, phone: optionalPhone, role: z.enum(keys(ROLE)), isActive: z.boolean() });

export const notificationPreferencesSchema = z.object({
  preferences: z.array(z.object({ type: z.enum(keys(NOTIFICATION_TYPE)), inApp: z.boolean(), email: z.boolean() })).max(20),
});

export const businessFormSchema = z.object({
  name: text("the business name", 120),
  phone: optionalText(40),
  email: optionalText(120),
  website: optionalText(200),
  address: optionalText(400),
  deadlineWarningDays: z.coerce.number({ error: "Enter a number of days" }).int("Enter a whole number").min(1, "Use at least 1 day").max(60, "Use 60 days or fewer"),
});
