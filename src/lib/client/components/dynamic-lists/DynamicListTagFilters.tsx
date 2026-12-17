import {useId} from "react";
import {MAX_MEDIA_FILTER_VALUES} from "@/lib/utils/constants";
import type {IdNamePair} from "@/lib/types/media-common.types";
import type {MediaFilterMatch} from "@/lib/schemas/media-filters.schema";
import type {DynamicListTagRule} from "@/lib/schemas/dynamic-lists.schema";
import {Field, FieldGroup, FieldLabel} from "@/lib/client/components/ui/field";
import {MediaTagBrowser} from "@/lib/client/components/media/browse/MediaTagBrowser";
import {ToggleGroup, ToggleGroupItem} from "@/lib/client/components/ui/toggle-group";


interface DynamicListTagFiltersProps {
    disabled: boolean;
    options: IdNamePair[];
    rules?: DynamicListTagRule[];
    errors: Record<string, string>;
    tagNames: Record<number, string>;
    onChange: (rules: DynamicListTagRule[]) => void;
}


export const DynamicListTagFilters = ({ rules = [{}], options, tagNames, disabled, errors, onChange }: DynamicListTagFiltersProps) => {
    const id = useId();
    const optionNames = options.map(tag => tag.name);

    const idsByName = new Map([
        ...rules.flatMap(rule => [...(rule.tags ?? []), ...(rule.excludeTags ?? [])]
            .map(tagId => [tagNames[tagId], tagId] as const)),
        ...options.map(tag => [tag.name, tag.id] as const),
    ]);

    const updateRule = (index: number, patch: Partial<DynamicListTagRule>) => {
        onChange(rules.map((current, rIdx) => rIdx !== index ? current : { ...current, ...patch }));
    };

    const toTagIds = (names: string[]) => {
        return (names.length ? names.map(name => idsByName.get(name)!) : undefined);
    }

    return rules.map((rule, index) => {
        const matchLabelId = `${id}-${index}`;
        const tags = rule.tags?.map(tagId => tagNames[tagId]) ?? [];
        const excludeTags = rule.excludeTags?.map(tagId => tagNames[tagId]) ?? [];

        return (
            <FieldGroup key={index}>
                <MediaTagBrowser
                    label="Tags"
                    value={tags}
                    disabled={disabled}
                    options={optionNames}
                    maxSelected={MAX_MEDIA_FILTER_VALUES}
                    error={errors[`tagRules.${index}.tags`]}
                    onChange={next => updateRule(index, { tags: toTagIds(next) })}
                />

                <Field>
                    <FieldLabel id={matchLabelId}>
                        Tag matching
                    </FieldLabel>
                    <ToggleGroup
                        variant="outline"
                        aria-labelledby={matchLabelId}
                        value={[rule.tagsMatch ?? "any"]}
                        disabled={disabled || !tags.length}
                        onValueChange={values => values[0] && updateRule(index, { tagsMatch: values[0] as MediaFilterMatch })}
                    >
                        <ToggleGroupItem value="any">
                            Any included tag
                        </ToggleGroupItem>
                        <ToggleGroupItem value="all">
                            Every included tag
                        </ToggleGroupItem>
                    </ToggleGroup>
                </Field>

                <MediaTagBrowser
                    value={excludeTags}
                    disabled={disabled}
                    label="Exclude tags"
                    options={optionNames}
                    maxSelected={MAX_MEDIA_FILTER_VALUES}
                    error={errors[`tagRules.${index}.excludeTags`]}
                    onChange={next => updateRule(index, { excludeTags: toTagIds(next) })}
                />
            </FieldGroup>
        );
    });
};
