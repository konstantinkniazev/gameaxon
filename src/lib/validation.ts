import { z } from "zod";

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("Укажите корректный email.").max(254),
  nickname: z
    .string()
    .trim()
    .min(2, "Имя: от 2 до 20 символов.")
    .max(20, "Имя: от 2 до 20 символов.")
    .regex(/^[\p{L}\p{N} _.-]+$/u, "Имя может содержать буквы, цифры, пробел, точку, дефис и подчёркивание."),
  password: z.string().min(8, "Пароль: минимум 8 символов.").max(72, "Пароль: максимум 72 символа."),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(72),
});

const int = z.number().int();

export const buildSchema = z.object({
  kind: z.string().max(20),
  gx: int,
  gy: int,
  amount: int,
  minutes: int,
});

export const investSchema = z.object({ mineId: z.uuid(), amount: int, minutes: int });
export const upgradeSchema = z.object({ mineId: z.uuid() });

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Некорректные данные.";
}
