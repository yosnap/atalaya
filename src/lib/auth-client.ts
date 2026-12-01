import { createAuthClient } from "better-auth/react";

/** Cliente de Better Auth contra la propia aplicación (`/api/auth`). */
export const authClient = createAuthClient();
