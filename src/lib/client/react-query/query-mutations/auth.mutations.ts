import authClient from "@/lib/client/auth-client";
import {useMutation} from "@tanstack/react-query";
import {disconnectApp} from "@/lib/server/functions/mcp";
import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";


export type SocialProvider = "google" | "github";
type AuthMutationError = Error & { code?: string };
type Login = { email: string; password: string };
type ForgotPassword = { email: string };
type Register = { username: string; email: string; password: string; confirmPassword: string };


export const useDisconnectAppMutation = createMutationHook((clientId: string) => disconnectApp({ data: { clientId } }),
    { invalidation: "active", successToastMessage: "App disconnected." },
);


export const useEmailLoginMutation = () => {
    return useMutation<string | undefined, AuthMutationError, Login>({
        mutationFn: async (submitted) => {
            const { data, error } = await authClient.signIn.email({
                rememberMe: true,
                email: submitted.email.trim(),
                password: submitted.password,
            });

            if (error) throw error;
            if ("url" in data && typeof data.url === "string") return data.url;
        },
        meta: { noErrorToast: true, invalidation: "none" },
    });
};


export const useEmailRegistrationMutation = (callbackURL: string) => {
    return useMutation<void, AuthMutationError, Register>({
        mutationFn: async (submitted) => {
            const { error } = await authClient.signUp.email({
                callbackURL,
                email: submitted.email.trim(),
                name: submitted.username.trim(),
                password: submitted.password,
            });

            if (error) throw error;
        },
        meta: { noErrorToast: true, invalidation: "none" },
    });
};


export const useResendVerificationEmailMutation = (callbackURL: string) => {
    return useMutation<void, AuthMutationError, ForgotPassword>({
        mutationFn: async ({ email }) => {
            const { error } = await authClient.sendVerificationEmail({ email: email.trim(), callbackURL });
            if (error) throw error;
        },
        meta: {
            invalidation: "none",
            successToastMessage: "If the account still needs verification, a new email is on its way.",
        },
    });
};


export const useMcpConsentMutation = ({ oauthQuery, scopes, readOnly }: { oauthQuery: string; scopes: string[]; readOnly: boolean }) => {
    return useMutation({
        mutationFn: async (accept: boolean) => {
            const { data, error } = await authClient.oauth2.consent({
                accept,
                oauth_query: oauthQuery,
                ...(readOnly ? { scope: scopes.filter(scope => scope !== "mylists:write").join(" ") } : {}),
            });

            if (error) throw error;

            return data;
        },
        meta: { invalidation: "none" },
        onSuccess: result => window.location.assign(result.url),
    });
};


export const useSocialSignInMutation = (callbacks: { callbackURL: string; errorCallbackURL: string; newUserCallbackURL: string }) => {
    return useMutation<void, AuthMutationError, SocialProvider>({
        mutationFn: async (provider) => {
            const { error } = await authClient.signIn.social({ provider, ...callbacks });
            if (error) throw error;
        },
        meta: { invalidation: "none" },
    });
};
