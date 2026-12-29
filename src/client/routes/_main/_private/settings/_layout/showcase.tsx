import {useState} from "react";
import {cn} from "@/client/utils/classnames";
import {useAuth} from "@/client/hooks/use-auth";
import {zodResolver} from "@hookform/resolvers/zod";
import {toItemKey} from "@/shared/utils/media/item-key";
import {toast} from "@/client/components/ui/toast";
import {Badge} from "@/client/components/ui/badge";
import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {handleServerFormErrors} from "@/client/utils/forms";
import {FieldSet} from "@/client/components/ui/field";
import {TabNav} from "@/client/components/general/TabNav";
import {Separator} from "@/client/components/ui/separator";
import {profileCustomizationSettingsSchema} from "@/shared/schemas/user-settings.schema";
import {FormError} from "@/client/components/forms/FormError";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import {orpc} from "@/client/rpc/client";
import {SectionHeader} from "@/client/components/general/SectionHeader";
import {FormSwitchField} from "@/client/components/forms/FormSwitchField";
import {type FieldErrors, FormProvider, useForm, useWatch} from "react-hook-form";
import {createMediaTabItems} from "@/client/components/general/media-type-options";
import {TabCustomContent} from "@/client/components/user-settings/TabCustomContent";
import {SettingsUnsavedBar} from "@/client/components/user-settings/SettingsUnsavedBar";
import {useProfileCustomMutation} from "@/client/rpc/mutations/user.mutations";
import {
    HIGHLIGHTED_MEDIA_TABS,
    HighlightedMediaResolvedItem,
    HighlightedMediaTab,
    PROFILE_MAX_HIGHLIGHTED_MEDIA,
    ProfileCustomizationSettings,
} from "@/shared/types/profile-custom.types";


export const Route = createFileRoute("/_main/_private/settings/_layout/showcase")({
    loader: ({ context: { queryClient } }) => {
        return queryClient.query({ ...orpc.settings.getProfileCustom.queryOptions(), staleTime: "static" });
    },
    component: ProfileShowcasePage,
});


function ProfileShowcasePage() {
    const { currentUser } = useAuth();
    const apiData = useSuspenseQuery(orpc.settings.getProfileCustom.queryOptions()).data;
    const mutation = useProfileCustomMutation({ noErrorToast: true });
    const [activeTab, setActiveTab] = useState<HighlightedMediaTab>("overview");
    const [localPreviewCache, setLocalPreviewCache] = useState<Record<string, HighlightedMediaResolvedItem>>({});

    const activeMediaTypes = getActiveMediaTypes(currentUser!.settings);
    const mediaTabs = createMediaTabItems(activeMediaTypes, { leading: "overview", size: 15 });

    const form = useForm({
        values: apiData.settings,
        resolver: zodResolver(profileCustomizationSettingsSchema),
    });

    const allFormValues = useWatch({ control: form.control });
    const combinedPreviewCache = {
        ...Object.fromEntries(Object.values(apiData.previews)
            .flatMap(({ items }) => items.map(item => [toItemKey(item), item])),
        ),
        ...localPreviewCache,
    };

    const handleDiscard = () => {
        setLocalPreviewCache({});
        form.reset(apiData.settings);
    };

    const onSubmit = (formData: ProfileCustomizationSettings) => {
        mutation.mutate(formData, {
            onError: (error) => {
                handleServerFormErrors(form, error);
            },
            onSuccess: () => {
                setLocalPreviewCache({});
                form.reset(formData);
                toast.add({ title: "Customization updated", type: "success" });
            },
        });
    };

    const onInvalid = (errors: FieldErrors<typeof apiData.settings>) => {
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
