import { z } from 'zod';
export const playerName = z.string().trim().min(1).max(20)
  .regex(/^[^<>\p{Cc}\p{Bidi_Control}]+$/u);
