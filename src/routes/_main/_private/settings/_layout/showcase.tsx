import {useState} from "react";
import {cn} from "@/lib/utils/classnames";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {zodResolver} from "@hookform/resolvers/zod";
import {toItemKey} from "@/lib/utils/media/item-key";
import {toast} from "@/lib/client/components/ui/toast";
import {Badge} from "@/lib/client/components/ui/badge";
import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {handleServerFormErrors} from "@/lib/client/forms";
import {FieldSet} from "@/lib/client/components/ui/field";
import {TabNav} from "@/lib/client/components/general/TabNav";
import {Separator} from "@/lib/client/components/ui/separator";
import {profileCustomizationSettingsSchema} from "@/lib/schemas";
import {FormError} from "@/lib/client/components/forms/FormError";
import {getActiveMediaTypes} from "@/lib/utils/media/list-activation";
import {SectionHeader} from "@/lib/client/components/general/SectionHeader";
import {profileCustomOptions} from "@/lib/client/react-query/query-options";
import {FormSwitchField} from "@/lib/client/components/forms/FormSwitchField";
import {type FieldErrors, FormProvider, useForm, useWatch} from "react-hook-form";
import {createMediaTabItems} from "@/lib/client/components/general/media-type-options";
import {TabCustomContent} from "@/lib/client/components/user-settings/TabCustomContent";
import {SettingsUnsavedBar} from "@/lib/client/components/user-settings/SettingsUnsavedBar";
import {useProfileCustomMutation} from "@/lib/client/react-query/query-mutations/user.mutations";
import {
    HIGHLIGHTED_MEDIA_TABS,
    HighlightedMediaSearchItem,
    HighlightedMediaTab,
    PROFILE_MAX_HIGHLIGHTED_MEDIA,
    ProfileCustomizationSettings,
} from "@/lib/types/profile-custom.types";


export const Route = createFileRoute("/_main/_private/settings/_layout/showcase")({
    loader: ({ context }) => {
        return context.queryClient.query({ ...profileCustomOptions, staleTime: "static" });
    },
    component: ProfileShowcasePage,
});


function ProfileShowcasePage() {
    const { currentUser } = useAuth();
    const apiData = useSuspenseQuery(profileCustomOptions).data;
    const mutation = useProfileCustomMutation({ noErrorToast: true });
    const [activeTab, setActiveTab] = useState<HighlightedMediaTab>("overview");
    const [localPreviewCache, setLocalPreviewCache] = useState<Record<string, HighlightedMediaSearchItem>>({});

    const activeMediaTypes = getActiveMediaTypes(currentUser!.settings);
    const mediaTabs = createMediaTabItems(activeMediaTypes, { leading: "overview", size: 15 });

    const form = useForm<ProfileCustomizationSettings, unknown, ProfileCustomizationSettings>({
        resolver: zodResolver<ProfileCustomizationSettings, unknown, ProfileCustomizationSettings>(profileCustomizationSettingsSchema),
        values: structuredClone(apiData.settings),
    });

    const allFormValues = useWatch({ control: form.control });
    const combinedPreviewCache = {
        ...Object.fromEntries(
            Object.values(apiData.previews).flatMap(({ items }) => items.map((item) => [toItemKey(item), item])),
        ),
        ...localPreviewCache,
    };

    const handleDiscard = () => {
        setLocalPreviewCache({});
        form.reset(structuredClone(apiData.settings));
    };

    const onSubmit = (formData: ProfileCustomizationSettings) => {
        mutation.mutate({ data: formData }, {
            onError: (error) => {
                handleServerFormErrors(form, error);
            },
            onSuccess: () => {
                setLocalPreviewCache({});
                form.reset(structuredClone(formData));
                toast.add({ title: "Customization updated", type: "success" });
            },
        });
    };

    const onInvalid = (errors: FieldErrors<ProfileCustomizationSettings>) => {
        const invalidTab = HIGHLIGHTED_MEDIA_TABS.find((tab) => errors[tab]);
        if (invalidTab) {
            setActiveTab(invalidTab);
        }
        form.setError("root", {
            message: getFirstErrorMessage(errors) ?? "Customization could not be saved.",
        });
    };

    return (
        <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="flex w-full max-w-3xl flex-col gap-6">
                <FieldSet disabled={mutation.isPending} className="gap-7">
                    <section className="space-y-4">
                        <SectionHeader title="Continue Preview"/>
                        <FormSwitchField
                            name="showContinue"
                            control={form.control}
                            disabled={mutation.isPending}
                            label="Show Continue on my profile"
                            description="Show your current media in your profile overview, for you and your visitors.
                            Continue is always available from MyMedia."
                        />
                    </section>

                    <Separator/>

                    <section className="space-y-4">
                        <SectionHeader title="Media of the Year"/>
                        <FormSwitchField
                            name="showMediaOfYear"
                            control={form.control}
                            disabled={mutation.isPending}
                            label="Show Media of the Year on my profile"
                            description="Show your latest Media of the Year (MOTY) showcase in your profile overview.
                            Your full yearly archive stays accessible from your profile."
                        />
                    </section>

                    <Separator/>

                    <section className="space-y-5">
                        <SectionHeader
                            title="Highlighted Media"
                            description="Configure the highlighted shelf for your profile overview and each active media tab."
                        />

                        <TabNav
                            tabs={mediaTabs}
                            value={activeTab}
                            triggerClassName="px-3.5 py-2.5 text-xs sm:text-sm"
                            renderTrigger={(tab, props) => {
                                const tabConfig = allFormValues[tab.id];
                                const tabMode = tabConfig?.mode ?? "random";
                                const tabItemsCount = tabConfig?.items?.length ?? 0;
                                const hasError = Boolean(form.formState.errors[tab.id]);

                                return (
                                    <button
                                        {...props}
                                        type="button"
                                        onClick={() => setActiveTab(tab.id)}
                                        className={cn(props.className, hasError && "text-destructive")}
                                    >
                                        {props.children}
                                        {tabMode === "curated" &&
                                            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                                                {tabItemsCount}/{PROFILE_MAX_HIGHLIGHTED_MEDIA}
                                            </Badge>
                                        }
                                        {tabMode === "disabled" &&
                                            <Badge variant="outline" className="h-4 px-1.5 text-[10px] text-muted-foreground">
                                                Hidden
                                            </Badge>
                                        }
                                    </button>
                                );
                            }}
                        />

                        <TabCustomContent
                            key={activeTab}
                            activeTab={activeTab}
                            disabled={mutation.isPending}
                            previewCache={combinedPreviewCache}
                            setPreviewCache={setLocalPreviewCache}
                        />
                    </section>
                </FieldSet>

                <FormError/>

                <SettingsUnsavedBar
                    onDiscard={handleDiscard}
                    isPending={mutation.isPending}
                    isDirty={form.formState.isDirty}
                />
            </form>
        </FormProvider>
    );
}


const getFirstErrorMessage = (error: unknown): string | undefined => {
    if (!error || typeof error !== "object") {
        return undefined;
    }

    if ("message" in error && typeof error.message === "string") {
        return error.message;
    }

    for (const value of Object.values(error)) {
        const message = getFirstErrorMessage(value);
        if (message) {
            return message;
        }
    }
};
