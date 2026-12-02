import {useState} from "react";
import {Trash2} from "lucide-react";
import authClient from "@/lib/client/auth-client";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {zodResolver} from "@hookform/resolvers/zod";
import {FormProvider, useForm} from "react-hook-form";
import {Badge} from "@/lib/client/components/ui/badge";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {Button} from "@/lib/client/components/ui/button";
import {handleServerFormErrors} from "@/lib/client/forms";
import {Separator} from "@/lib/client/components/ui/separator";
import {FormError} from "@/lib/client/components/forms/FormError";
import {FieldGroup, FieldSet} from "@/lib/client/components/ui/field";
import {FormTextField} from "@/lib/client/components/forms/FormTextField";
import {SectionHeader} from "@/lib/client/components/general/SectionHeader";
import {accountSecurityOptions} from "@/lib/client/react-query/query-options";
import {FormSubmitButton} from "@/lib/client/components/forms/FormSubmitButton";
import {DeleteAccountForm, PasswordSettingsForm, passwordSettingsFormSchema} from "@/lib/schemas";
import {Card, CardDescription, CardFooter, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {useDeleteAccountMutation, usePasswordSettingsMutation} from "@/lib/client/react-query/query-mutations/user.mutations";
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/lib/client/components/ui/dialog";


export const Route = createFileRoute("/_main/_private/settings/_layout/security")({
    context: () => ({
        accountSecurityOptions,
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.accountSecurityOptions, staleTime: "static" });
    },
    component: SecurityAccountPage,
});


function SecurityAccountPage() {
    const { currentUser, clearSession, signOut } = useAuth();
    const { accountSecurityOptions } = Route.useRouteContext();
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const passwordMutation = usePasswordSettingsMutation({ noErrorToast: true });

    const [changeEmailSuccess, setChangeEmailSuccess] = useState(false);
    const deleteAccountMutation = useDeleteAccountMutation({ noErrorToast: true });
    const { hasPassword, providers } = useSuspenseQuery(accountSecurityOptions).data;

    const emailForm = useForm<{ email: string }>({
        defaultValues: { email: "" },
    });

    const passwordForm = useForm<PasswordSettingsForm>({
        resolver: zodResolver(passwordSettingsFormSchema),
        defaultValues: {
            newPassword: "",
            currentPassword: "",
            confirmNewPassword: "",
        },
    });

    const deleteForm = useForm<DeleteAccountForm>({
        defaultValues: {
            confirmation: "",
            currentPassword: "",
        },
    });

    const providerNames = providers.map((provider) => provider === "google" ? "Google" : "GitHub");
    const signInMethods = [
        ...(hasPassword ? ["Password"] : []),
        ...providerNames,
    ];

    const onEmailSubmit = async (values: { email: string }) => {
        setChangeEmailSuccess(false);

        await authClient.changeEmail({ newEmail: values.email.trim() }, {
            onError: (ctx) => {
                handleServerFormErrors(emailForm, ctx.error);
            },
            onSuccess: () => {
                setChangeEmailSuccess(true);
                emailForm.reset();
            },
        });
    };

    const onPasswordSubmit = (values: PasswordSettingsForm) => {
        passwordMutation.mutate({
            data: {
                newPassword: values.newPassword,
                currentPassword: values.currentPassword,
            },
        }, {
            onError: (error) => {
                handleServerFormErrors(passwordForm, error);
            },
            onSuccess: () => {
                passwordForm.reset();
            },
        });
    };

    const onDeleteDialogOpenChange = (nextOpen: boolean) => {
        if (deleteAccountMutation.isPending) return;
        setDeleteDialogOpen(nextOpen);
        deleteForm.reset();
    };

    const onDeleteSubmit = (values: DeleteAccountForm) => {
        if (deleteAccountMutation.isPending) return;

        deleteAccountMutation.mutate({
            data: hasPassword
                ? { currentPassword: values.currentPassword }
                : { confirmation: values.confirmation },
        }, {
            onError: (error) => {
                handleServerFormErrors(deleteForm, error);
            },
            onSuccess: async () => {
                deleteForm.reset();
                setDeleteDialogOpen(false);
                try {
                    await signOut();
                }
                catch {
                    await clearSession();
                }
            },
        });
    };

    return (
        <div className="flex w-full max-w-3xl flex-col gap-7">
            <FormProvider {...emailForm}>
                <form onSubmit={emailForm.handleSubmit(onEmailSubmit)} className="space-y-4">
                    <SectionHeader
                        title="Email & Sign-in"
                        description="Approve email changes from your current address first, then verify the new one."
                        action={currentUser!.emailVerified &&
                            <Badge variant="success">Verified</Badge>
                        }
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3.5 py-2.5">
                        <div className="min-w-0">
                            <div className="text-xs text-muted-foreground">Current email</div>
                            <div className="truncate text-sm font-medium text-foreground">
                                {currentUser!.email}
                            </div>
                        </div>
                        {signInMethods.length > 0 &&
                            <div className="flex flex-wrap items-center gap-1.5">
                                {signInMethods.map((method) => (
                                    <Badge key={method} variant="info">
                                        {method}
                                    </Badge>
                                ))}
                            </div>
                        }
                    </div>

                    <FieldSet disabled={emailForm.formState.isSubmitting}>
                        <FieldGroup>
                            <FormTextField
                                name="email"
                                type="email"
                                className="max-w-md"
                                label="New email address"
                                control={emailForm.control}
                                placeholder="new-email@example.com"
                                rules={{ required: "Email is required" }}
                                disabled={emailForm.formState.isSubmitting}
                            />
                        </FieldGroup>
                    </FieldSet>

                    {changeEmailSuccess &&
                        <p className="text-xs font-medium text-success">
                            Check your current inbox to approve the change.
                            After approval, check your new inbox to verify the new address.
                        </p>
                    }
                    <FormError/>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <span className="text-xs text-muted-foreground">
                            Confirmation links are sent to both addresses.
                        </span>
                        <FormSubmitButton size="sm" isLoading={emailForm.formState.isSubmitting}>
                            Change Email
                        </FormSubmitButton>
                    </div>
                </form>
            </FormProvider>

            <Separator/>

            {hasPassword ?
                <FormProvider {...passwordForm}>
                    <form onSubmit={passwordForm.handleSubmit(onPasswordSubmit)} className="space-y-4">
                        <SectionHeader
                            title="Password"
                            description="Confirm your current password before choosing a new one."
                        />

                        <FieldSet disabled={passwordMutation.isPending}>
                            <FieldGroup>
                                <FormTextField
                                    type="password"
                                    className="max-w-md"
                                    name="currentPassword"
                                    placeholder="********"
                                    label="Current password"
                                    control={passwordForm.control}
                                    autoComplete="current-password"
                                    disabled={passwordMutation.isPending}
                                />
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <FormTextField
                                        type="password"
                                        name="newPassword"
                                        label="New password"
                                        placeholder="********"
                                        autoComplete="new-password"
                                        control={passwordForm.control}
                                        disabled={passwordMutation.isPending}
                                    />
                                    <FormTextField
                                        type="password"
                                        placeholder="********"
                                        name="confirmNewPassword"
                                        autoComplete="new-password"
                                        label="Confirm new password"
                                        control={passwordForm.control}
                                        disabled={passwordMutation.isPending}
                                    />
                                </div>
                            </FieldGroup>
                        </FieldSet>

                        <FormError/>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <span className="text-xs text-muted-foreground">
                                8–50 characters · Signs out other active sessions.
                            </span>
                            <FormSubmitButton size="sm" isLoading={passwordMutation.isPending}>
                                Update Password
                            </FormSubmitButton>
                        </div>
                    </form>
                </FormProvider>
                :
                <section>
                    <SectionHeader
                        title="Password"
                        description={`Your account has no password because you sign in with ${providerNames.join(" or ")}. Manage your credentials through your sign-in provider.`}
                    />
                </section>
            }

            <Separator/>

            <Card className="ring-destructive/35">
                <CardHeader>
                    <CardTitle className="text-destructive">Danger Zone</CardTitle>
                    <CardDescription>
                        Permanently remove your account and all associated lists, ratings, and profile data.
                        This action is not reversible.
                    </CardDescription>
                </CardHeader>
                <CardFooter className="flex-wrap justify-between gap-3 border-destructive/25 bg-destructive/5">
                    <span className="text-xs text-destructive/90">
                        {hasPassword ? "Requires your current password to confirm." : "Requires typing DELETE to confirm."}
                    </span>
                    <Button size="sm" variant="destructive" onClick={() => setDeleteDialogOpen(true)}>
                        <Trash2 data-icon="inline-start"/>
                        Delete Account
                    </Button>
                </CardFooter>
            </Card>

            <Dialog open={deleteDialogOpen} onOpenChange={onDeleteDialogOpenChange}>
                <DialogContent showCloseButton={!deleteAccountMutation.isPending}>
                    <FormProvider {...deleteForm}>
                        <form onSubmit={deleteForm.handleSubmit(onDeleteSubmit)} className="flex flex-col gap-4">
                            <DialogHeader>
                                <DialogTitle>Delete Your Account?</DialogTitle>
                                <DialogDescription>
                                    All your data will be permanently deleted.
                                    This action cannot be undone.
                                    {hasPassword
                                        ? " Enter your current password to confirm."
                                        : " Type DELETE to confirm."
                                    }
                                </DialogDescription>
                            </DialogHeader>

                            {hasPassword ?
                                <FieldGroup>
                                    <FormTextField
                                        type="password"
                                        name="currentPassword"
                                        control={deleteForm.control}
                                        label="Current password"
                                        autoComplete="current-password"
                                        disabled={deleteAccountMutation.isPending}
                                        rules={{ required: "Current password is required." }}
                                    />
                                </FieldGroup>
                                :
                                <FieldGroup>
                                    <FormTextField
                                        spellCheck={false}
                                        autoComplete="off"
                                        label="Type DELETE"
                                        name="confirmation"
                                        control={deleteForm.control}
                                        disabled={deleteAccountMutation.isPending}
                                        rules={{ validate: (val) => val === "DELETE" || "Type DELETE to confirm account deletion." }}
                                    />
                                </FieldGroup>
                            }

                            <FormError/>
                            <DialogFooter>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={deleteAccountMutation.isPending}
                                    onClick={() => {
                                        deleteForm.reset();
                                        setDeleteDialogOpen(false);
                                    }}
                                >
                                    Cancel
                                </Button>
                                <FormSubmitButton isLoading={deleteAccountMutation.isPending} variant="destructive">
                                    Delete Account
                                </FormSubmitButton>
                            </DialogFooter>
                        </form>
                    </FormProvider>
                </DialogContent>
            </Dialog>
        </div>
    );
}
