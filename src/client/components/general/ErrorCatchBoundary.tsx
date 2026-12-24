import React from "react";
import {Skull} from "lucide-react";
import {MalformedResponseError} from "@orpc/client";
import {isAuthRedirectError, ProfileAccessDeniedError, RpcNotFoundError, UpstreamError} from "@/shared/schemas/rpc-errors.schema";
import {type ErrorComponentProps} from "@tanstack/react-router";
import {NotFound} from "@/client/components/general/NotFound";
import {ErrorComponent} from "@/client/components/general/ErrorComponent";
import {UnauthorizedComponent} from "@/client/components/general/UnauthorizedComponent";


export function ErrorCatchBoundary({ error }: Readonly<ErrorComponentProps>) {
    if (isAuthRedirectError(error)) {
        return null;
    }

    if (error instanceof RpcNotFoundError) {
        return <NotFound/>;
    }

    if (error instanceof ProfileAccessDeniedError) {
        return (
            <div className="py-20">
                <UnauthorizedComponent
                    type={error.data.visibility}
                />
            </div>
        );
    }

    const message = getErrorMessage(error);
    const statusCode = getStatusCode(error);
    const upstreamFailure = error instanceof UpstreamError
        || error instanceof MalformedResponseError
        || isUpstreamFailure(message, statusCode);

    if (!message) {
        return (
            <ErrorComponent
                icon={<Skull/>}
                title="Well, This is Awkward"
                text="Sorry, it looks like something isn't working right now. Please try refreshing the page or come back later."
            />
        );
    }

    return (
        <ErrorComponent
            title={upstreamFailure
                ? "App Temporarily Unavailable"
                : "An Error Occurred"
            }
            text={upstreamFailure
                ? "Sorry, the app is temporarily unavailable. Please refresh the page or try again in a few minutes."
                : message
            }
        />
    );
}


function getErrorMessage(error: unknown) {
    if (error instanceof Error) {
        return error.message;
    }

    if (typeof error === "string") {
        return error;
    }

    if (error && typeof error === "object" && "message" in error) {
        const message = error.message;
        if (typeof message === "string") {
            return message;
        }
    }

    return "";
}


function getStatusCode(error: unknown) {
    if (!error || typeof error !== "object") return undefined;

    const err = error as Record<string, unknown>;
    const cause = err.cause && typeof err.cause === "object" ? err.cause as Record<string, unknown> : undefined;
    const candidates = [err.status, err.statusCode, cause?.status, cause?.statusCode];

    return candidates.find((value): value is number => typeof value === "number");
}


function isUpstreamFailure(message: string, statusCode?: number) {
    if ([502, 503, 504].includes(statusCode ?? 0)) {
        return true;
    }

    return (
        /<(?:!doctype|html|head|body|title|div|p|style)\b/i.test(message) ||
        /(?:502|503|504)\s+(?:bad gateway|service unavailable|gateway time-?out)/i.test(message) ||
        /bad gateway|service unavailable|gateway time-?out|upstream|nginx|failed to fetch|fetch failed|networkerror/i.test(message)
    );
}
