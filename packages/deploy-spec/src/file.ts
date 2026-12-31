import { z } from "zod";

export const DeployFileSchema = z
  .object({
    path: z.string(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    size: z.int().min(0),
  })
  .strict();
