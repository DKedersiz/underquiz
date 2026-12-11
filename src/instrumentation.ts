import { type Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = (err, request) => {
    const log = {
        level: "error",
        message: err instanceof Error ? err.message : String(err),
        cause: causeCode(err),
        method: request.method,
        path: request.path.split("?")[0],
    };

    console.error(JSON.stringify(log));
}

function causeCode(err: unknown) {
    if (!(err instanceof Error)) return undefined;

    const cause = err.cause;

    if (cause instanceof Error && "code" in cause) {
        return cause.code;
    }
    return undefined;
}