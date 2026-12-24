import {Skull} from "lucide-react";
import {MalformedResponseError} from "@orpc/client";
import {type ErrorComponentProps} from "@tanstack/react-router";
import {NotFound} from "@/client/components/general/NotFound";
import {ErrorComponent} from "@/client/components/general/ErrorComponent";
import {UnauthorizedComponent} from "@/client/components/general/UnauthorizedComponent";
import {isAuthRedirectError, ProfileAccessDeniedError, RpcNotFoundError, UpstreamError} from "@/shared/schemas/rpc-errors.schema";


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

    const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
    const upstreamFailure = error instanceof UpstreamError
        || error instanceof MalformedResponseError
        || /failed to fetch|fetch failed|networkerror/i.test(message);

    if (!message && !upstreamFailure) {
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
