import type {MediaType} from "@/lib/utils/enums";
import {capitalize} from "@/lib/utils/formatting/text";
import {Button} from "@/lib/client/components/ui/button";
import {MAX_MEDIA_FILTER_VALUES} from "@/lib/utils/constants";
import type {IdNamePair} from "@/lib/types/media-common.types";
import type {DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import type {ScopedMediaFilterOptions} from "@/lib/types/media-list.types";
import {FieldGroup, FieldLegend, FieldSet} from "@/lib/client/components/ui/field";
import type {MediaMetadataFilters} from "@/lib/media-definitions/definition.registry";
import {MediaFilterSearch} from "@/lib/client/components/media/browse/MediaFilterSearch";
import {getMediaFilterDefinitions} from "@/lib/client/components/media/browse/media-filter.utils";
import {DynamicListTagFilters} from "@/lib/client/components/dynamic-lists/DynamicListTagFilters";
import {DynamicListEditorSection} from "@/lib/client/components/dynamic-lists/DynamicListEditorFields";
import {MediaFilterCheckboxGroup} from "@/lib/client/components/media/browse/MediaFilterCheckboxGroup";


type DynamicListMediaFilterValues = NonNullable<NonNullable<DynamicListSpec["filters"]["mediaFilters"]>[MediaType]>;


interface DynamicListMediaFiltersProps {
    username: string;
    disabled: boolean;
    mediaType: MediaType;
    optionsError: boolean;
    onRetryOptions: () => void;
    errors: Record<string, string>;
    tagNames: Record<number, string>;
    filters: DynamicListMediaFilterValues;
    options?: ScopedMediaFilterOptions<IdNamePair>[MediaType];
    onChange: (filters: Partial<DynamicListMediaFilterValues>) => void;
}


export const DynamicListMediaFilters = (props: DynamicListMediaFiltersProps) => {
    const { username, mediaType, filters, options, tagNames, errors, disabled, optionsError, onRetryOptions, onChange } = props;

    const metadataFilters: MediaMetadataFilters = filters;
    const errorPrefix = `filters.mediaFilters.${mediaType}.`;
    const scopedErrors = Object.fromEntries(Object.entries(errors)
        .filter(([key]) => key.startsWith(errorPrefix))
        .map(([key, error]) => [key.slice(errorPrefix.length), error]));

    return (
        <FieldSet>
            <FieldLegend variant="label" className="sr-only capitalize">
                {capitalize(mediaType)}
            </FieldLegend>
            <DynamicListEditorSection
                title="Media rules"
                description="These rules apply only to this media type. Other types keep their own rules."
            >
                <MediaFilterCheckboxGroup
                    title="Genres"
                    disabled={disabled}
                    error={scopedErrors.genres}
                    selected={filters.genres ?? []}
                    maxSelected={MAX_MEDIA_FILTER_VALUES}
                    items={options?.genres?.map(item => item.name) ?? []}
                    onChange={genres => onChange({ genres: genres.length ? genres : undefined })}
                />

                <DynamicListTagFilters
                    disabled={disabled}
                    tagNames={tagNames}
                    errors={scopedErrors}
                    options={options?.tags ?? []}
                    onChange={tagRules => onChange({ tagRules })}
                    rules={filters.tagRules?.length ? filters.tagRules : undefined}
                />

                <FieldGroup>
                    {getMediaFilterDefinitions(mediaType).map(filter => {
                        const values = metadataFilters[filter.key] ?? [];

                        const update = (selected: string[]) => {
                            return onChange({ [filter.key]: selected.length ? selected : undefined });
                        }

                        if (filter.type === "search") {
                            return (
                                <MediaFilterSearch
                                    value={values}
                                    key={filter.key}
                                    onChange={update}
                                    field={filter.key}
                                    disabled={disabled}
                                    label={filter.title}
                                    mediaType={mediaType}
                                    error={scopedErrors[filter.key]}
                                    maxSelected={MAX_MEDIA_FILTER_VALUES}
                                    source={{ type: "tracking", username }}
                                />
                            );
                        }

                        const items = options?.[filter.key];
                        if (!items?.length && !values.length) return null;

                        return (
                            <MediaFilterCheckboxGroup
                                key={filter.key}
                                selected={values}
                                onChange={update}
                                disabled={disabled}
                                title={filter.title}
                                renderLabel={filter.render}
                                error={scopedErrors[filter.key]}
                                maxSelected={MAX_MEDIA_FILTER_VALUES}
                                items={[...new Set([...(items?.map(item => item.name) ?? []), ...values])]}
                            />
                        );
                    })}
                </FieldGroup>

                {optionsError &&
                    <Alert variant="destructive">
                        <AlertDescription>
                            We couldn’t load filter options.
                            <Button size="sm" type="button" variant="ghost" onClick={onRetryOptions}>
                                Try again
                            </Button>
                        </AlertDescription>
                    </Alert>
                }
            </DynamicListEditorSection>
        </FieldSet>
    );
};
