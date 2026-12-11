import { type Instrumentation } from "next";
import * as Sentry from "@sentry/nextjs";

export const onRequestError: Instrumentation.onRequestError = (err, request, context) => {
    const log = {
        level: "error",
        message: err instanceof Error ? err.message : String(err),
        cause: causeCode(err),
        method: request.method,
        path: request.path.split("?")[0],
        userId: Sentry.getIsolationScope().getUser()?.id,
    };

    console.error(JSON.stringify(log));
    Sentry.captureRequestError(err, request, context)
}

export async function register() {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        await import("./sentry.server.config")
    }
}

function causeCode(err: unknown) {
    if (!(err instanceof Error)) return undefined;

    const cause = err.cause;

    if (cause instanceof Error && "code" in cause) {
        return cause.code;
    }
    return undefined;
}