import {clientEnv} from "@/env/client";
import {PrivacyType} from "@/lib/utils/enums";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {zodResolver} from "@hookform/resolvers/zod";
import {Badge} from "@/lib/client/components/ui/badge";
import {createFileRoute, Link} from "@tanstack/react-router";
import {useQuery} from "@tanstack/react-query";
import {useEffect, useId, useRef, useState} from "react";
import {Button} from "@/lib/client/components/ui/button";
import {handleServerFormErrors} from "@/lib/client/forms";
import {Camera, ImageIcon, Link2, RotateCcw} from "lucide-react";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import {Separator} from "@/lib/client/components/ui/separator";
import {Card, CardFooter} from "@/lib/client/components/ui/card";
import {RadioGroup} from "@/lib/client/components/ui/radio-group";
import {FormError} from "@/lib/client/components/forms/FormError";
import {GeneralSettings, generalSettingsSchema} from "@/lib/schemas/user-settings.schema";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import {ProfileIcon} from "@/lib/client/components/general/ProfileIcon";
import {FormTextField} from "@/lib/client/components/forms/FormTextField";
import {SectionHeader} from "@/lib/client/components/general/SectionHeader";
import {Controller, FormProvider, useForm, useWatch} from "react-hook-form";
import {Field, FieldError, FieldSet} from "@/lib/client/components/ui/field";
import {RadioOptionCard} from "@/lib/client/components/forms/RadioOptionCard";
import {ImageCropperDialog} from "@/lib/client/components/user-settings/ImageCropper";
import {SettingsUnsavedBar} from "@/lib/client/components/user-settings/SettingsUnsavedBar";
import {useGeneralSettingsMutation} from "@/lib/client/react-query/query-mutations/user.mutations";
import {ownSharedLinksOptions} from "@/lib/client/react-query/query-options/shared-links.options";


export const Route = createFileRoute("/_main/_private/settings/_layout/profile")({
    component: ProfileSettingsPage,
});


const privacyOptions = [
    {
        label: "Public",
        value: PrivacyType.PUBLIC,
        badgeVariant: "success" as const,
        description: "Anyone can see your profile, lists, stats, and media updates.",
    },
    {
        label: "Restricted",
        value: PrivacyType.RESTRICTED,
        badgeVariant: "warning" as const,
        description: "Only logged-in users can see your profile, lists, stats, and media updates.",
    },
    {
        label: "Private",
        value: PrivacyType.PRIVATE,
        badgeVariant: "destructive" as const,
        description: "Only approved followers can see your profile, lists, stats, and media updates.",
    },
] as const;


const profileUrlPrefix = `${new URL(clientEnv.VITE_BASE_URL).host}/profile/`;


const CROP_TARGET_CONFIG = {
    avatar: {
        aspect: 1,
        sliceHeight: undefined,
        cropShape: "round" as const,
        fileName: "profileImage",
        title: "Update profile image",
        description: "Choose a square photo and drag or zoom to frame your avatar.",
    },
    cover: {
        aspect: undefined,
        sliceHeight: 256,
        cropShape: "rect" as const,
        fileName: "backgroundImage",
        title: "Update profile cover",
        description: "Choose a wide backdrop image and drag vertically to pick the slice.",
    },
} as const;


function ProfileSettingsPage() {
    const fieldId = useId();
    const { currentUser, refreshCurrentUser } = useAuth();
    const [previewUrls, setPreviewUrls] = useState<{ avatar: string | null; cover: string | null }>({ avatar: null, cover: null });
    const [cropDialog, setCropDialog] = useState<{ kind: "avatar" | "cover"; open: boolean }>({ kind: "avatar", open: false });
    const previewUrlsRef = useRef<{ avatar: string | null; cover: string | null }>({ avatar: null, cover: null });

    const generalSettingsMutation = useGeneralSettingsMutation({ noErrorToast: true });
    const defaultValues: GeneralSettings = {
        username: currentUser!.name,
        privacy: currentUser!.privacy,
        profileImage: undefined,
        backgroundImage: undefined,
    };

    const form = useForm<GeneralSettings>({
        resolver: zodResolver(generalSettingsSchema),
        values: defaultValues,
    });

    const watchedPrivacy = useWatch({ control: form.control, name: "privacy" });
    const watchedUsername = useWatch({ control: form.control, name: "username" });
    const sharedLinksCount = useQuery(ownSharedLinksOptions).data?.length ?? 0;

    useEffect(() => {
        const urls = previewUrlsRef.current;
        return () => {
            if (urls.avatar) URL.revokeObjectURL(urls.avatar);
            if (urls.cover) URL.revokeObjectURL(urls.cover);
        };
    }, []);

    const setPreviewUrl = (kind: "avatar" | "cover", nextUrl: string | null) => {
        const previous = previewUrlsRef.current[kind];
        if (previous) URL.revokeObjectURL(previous);
        previewUrlsRef.current[kind] = nextUrl;
        setPreviewUrls((prev) => ({ ...prev, [kind]: nextUrl }));
    };

    const handleCropApplied = (kind: "avatar" | "cover", file: File) => {
        const fieldName = kind === "avatar" ? "profileImage" : "backgroundImage";
        form.setValue(fieldName, file, { shouldDirty: true, shouldValidate: true });
        setPreviewUrl(kind, URL.createObjectURL(file));
    };

    const clearStagedImage = (kind: "avatar" | "cover") => {
        const fieldName = kind === "avatar" ? "profileImage" : "backgroundImage";
        form.setValue(fieldName, undefined, { shouldDirty: true, shouldValidate: true });
        setPreviewUrl(kind, null);
    };

    const handleDiscard = () => {
        setPreviewUrl("avatar", null);
        setPreviewUrl("cover", null);
        form.reset(defaultValues);
    };

    const onSubmit = (submittedData: GeneralSettings) => {
        const formData = new FormData();

        Object.entries(submittedData).forEach(([key, value]) => {
            if (value !== undefined) {
                formData.append(key, value);
            }
        });

        generalSettingsMutation.mutate({ data: formData }, {
            onError: (error) => {
                handleServerFormErrors(form, error);
            },
            onSuccess: async () => {
                await refreshCurrentUser();
                setPreviewUrl("avatar", null);
                setPreviewUrl("cover", null);
                form.reset({
                    username: submittedData.username,
                    privacy: submittedData.privacy,
                    profileImage: undefined,
                    backgroundImage: undefined,
                });
            },
        });
    };

    const displayName = watchedUsername || currentUser!.name;
    const hasStagedImages = Boolean(previewUrls.avatar || previewUrls.cover);
    const activePrivacyMeta = privacyOptions.find((option) => option.value === watchedPrivacy) ?? privacyOptions[1];
    const imageErrors = [form.formState.errors.profileImage, form.formState.errors.backgroundImage];

    return (
        <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex w-full max-w-3xl flex-col gap-6">
                <FieldSet disabled={generalSettingsMutation.isPending} className="gap-7">
                    <Card className="gap-0 py-0">
                        <div className="relative h-32 w-full overflow-hidden border-b bg-muted">
                            <img
                                alt="Profile cover preview"
                                src={previewUrls.cover ?? currentUser!.backgroundImage}
                                className="h-full w-full object-cover opacity-85"
                            />
                            <div className="absolute inset-0 bg-linear-to-t from-black/45 via-transparent to-black/15"/>
                            <Button
                                size="sm"
                                type="button"
                                variant="overlay"
                                className="absolute top-3 right-3"
                                onClick={() => setCropDialog({ kind: "cover", open: true })}
                            >
                                <ImageIcon data-icon="inline-start" aria-hidden="true"/>
                                Change cover
                            </Button>
                        </div>

                        <div className="flex flex-wrap items-start gap-4 px-4 pb-4">
                            <button
                                type="button"
                                aria-label="Change profile image"
                                onClick={() => setCropDialog({ kind: "avatar", open: true })}
                                className="group relative -mt-10 shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2
                                focus-visible:ring-ring"
                            >
                                <ProfileIcon
                                    fallbackSize="text-2xl"
                                    className="size-20 border-4 border-card shadow-md transition group-hover:brightness-90"
                                    user={{
                                        name: displayName,
                                        image: previewUrls.avatar ?? currentUser!.image ?? null,
                                    }}
                                />
                                <span
                                    aria-hidden="true"
                                    className="absolute right-0 bottom-0 flex size-7 items-center justify-center rounded-full
                                    border border-border bg-card text-foreground shadow-sm transition group-hover:border-brand/50
                                    group-hover:text-brand"
                                >
                                    <Camera className="size-3.5"/>
                                </span>
                            </button>

                            <div className="min-w-0 pt-2.5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="truncate text-base font-bold text-foreground">
                                        {displayName}
                                    </span>
                                    <Badge variant={activePrivacyMeta.badgeVariant}>
                                        <PrivacyIcon type={activePrivacyMeta.value} className="size-3"/>
                                        {activePrivacyMeta.label}
                                    </Badge>
                                </div>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    Click your avatar or cover to upload and crop a new image.
                                </p>
                            </div>
                        </div>

                        {hasStagedImages &&
                            <CardFooter className="flex-wrap justify-between gap-2 py-2.5 text-xs text-muted-foreground">
                                <span>
                                    Previewing unsaved image{previewUrls.avatar && previewUrls.cover ? "s" : ""}
                                </span>
                                <div className="flex items-center gap-2">
                                    {previewUrls.avatar &&
                                        <Button
                                            size="xs"
                                            type="button"
                                            variant="outline"
                                            onClick={() => clearStagedImage("avatar")}
                                        >
                                            <RotateCcw data-icon="inline-start" aria-hidden="true"/>
                                            Reset avatar
                                        </Button>
                                    }
                                    {previewUrls.cover &&
                                        <Button
                                            size="xs"
                                            type="button"
                                            variant="outline"
                                            onClick={() => clearStagedImage("cover")}
                                        >
                                            <RotateCcw data-icon="inline-start" aria-hidden="true"/>
                                            Reset cover
                                        </Button>
                                    }
                                </div>
                            </CardFooter>
                        }

                        {(imageErrors[0] || imageErrors[1]) &&
                            <div className="border-t px-4 py-3">
                                <FieldError errors={imageErrors}/>
                            </div>
                        }
                    </Card>

                    <section className="space-y-4">
                        <SectionHeader
                            title="Identity"
                            description="The handle other users see across profiles, lists, and feeds."
                        />
                        <FormTextField
                            name="username"
                            label="Username"
                            control={form.control}
                            id={`${fieldId}-username`}
                            className="max-w-md"
                            disabled={generalSettingsMutation.isPending}
                            description={`Profile URL: ${profileUrlPrefix}${displayName}`}
                        />
                    </section>

                    <Separator/>

                    <section className="space-y-4">
                        <SectionHeader
                            title="Profile Visibility"
                            description="Determine who can view your profile, lists, stats, and media updates."
                        />
                        <Controller
                            name="privacy"
                            control={form.control}
                            render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid} data-disabled={generalSettingsMutation.isPending}>
                                    <RadioGroup
                                        value={field.value}
                                        onValueChange={field.onChange}
                                        aria-label="Profile visibility"
                                        aria-invalid={fieldState.invalid}
                                        className="grid gap-3 sm:grid-cols-3"
                                        disabled={generalSettingsMutation.isPending}
                                    >
                                        {privacyOptions.map((option) => (
                                            <RadioOptionCard
                                                key={option.value}
                                                value={option.value}
                                                description={option.description}
                                                id={`${fieldId}-privacy-${option.value}`}
                                                disabled={generalSettingsMutation.isPending}
                                                label={
                                                    <>
                                                        <PrivacyIcon type={option.value} className="size-3.5"/>
                                                        {option.label}
                                                    </>
                                                }
                                            />
                                        ))}
                                    </RadioGroup>
                                    <FieldError errors={[fieldState.error]}/>
                                </Field>
                            )}
                        />

                        {sharedLinksCount > 0 &&
                            <Alert variant="branded">
                                <Link2/>
                                <AlertDescription className="text-xs">
                                    You have <b>{sharedLinksCount}</b> active secret {sharedLinksCount === 1 ? "share link" : "share links"}.
                                    Changing profile visibility does not revoke them —{" "}
                                    <Link to="/settings/shared-links" className="font-medium text-foreground">
                                        manage shared links
                                    </Link>
                                    .
                                </AlertDescription>
                            </Alert>
                        }
                    </section>
                </FieldSet>

                <FormError/>

                <SettingsUnsavedBar
                    onDiscard={handleDiscard}
                    isDirty={form.formState.isDirty}
                    isPending={generalSettingsMutation.isPending}
                />

                <ImageCropperDialog
                    open={cropDialog.open}
                    {...CROP_TARGET_CONFIG[cropDialog.kind]}
                    onCropApplied={(file) => handleCropApplied(cropDialog.kind, file)}
                    onOpenChange={(open) => setCropDialog((prev) => ({ ...prev, open }))}
                />
            </form>
        </FormProvider>
    );
}
