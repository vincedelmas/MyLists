import {useQuery} from "@tanstack/react-query";
import {useRouter} from "@tanstack/react-router";
import {type ReactElement, useState} from "react";
import {Check, Pen, Trash2, X} from "lucide-react";
import {Tag} from "@/lib/types/media-common.types";
import {MediaType, TagAction} from "@/lib/utils/enums";
import {Input} from "@/lib/client/components/ui/input";
import {Button} from "@/lib/client/components/ui/button";
import {DialogRootChangeEventDetails} from "@base-ui/react";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {MEDIA_FILTER_NAME_MAX_LENGTH} from "@/lib/utils/constants";
import {tagNamesOptions} from "@/lib/client/react-query/query-options";
import {Dialog, DialogTrigger} from "@/lib/client/components/ui/dialog";
import {ActionsMenu} from "@/lib/client/components/general/ActionsMenu";
import type {ScopedMediaFilters} from "@/lib/schemas/media-filters.schema";
import {useMutationFeedback} from "@/lib/client/hooks/use-mutation-feedback";
import {FilterOptionRow} from "@/lib/client/components/media/browse/FilterPrimitives";
import {searchMediaFilterOptions} from "@/lib/client/components/media/browse/filter-search";
import {SaveFeedbackIndicator} from "@/lib/client/components/general/SaveFeedbackIndicator";
import {MembershipSearchInput} from "@/lib/client/components/media/base/MembershipSearchInput";
import {DropdownMenuGroup, DropdownMenuItem} from "@/lib/client/components/ui/dropdown-menu";
import {useEditTagMutation} from "@/lib/client/react-query/query-mutations/user-media.mutations";
import {MembershipDialogContent} from "@/lib/client/components/media/base/MembershipDialogContent";
import {mergeScopedMediaFilter} from "@/lib/client/components/media/browse/media-filter.utils";


interface TagsDialogProps {
    tags?: Tag[];
    open?: boolean;
    mediaId?: number;
    mediaType: MediaType;
    trigger?: ReactElement;
    onOpenChange?: (open: boolean) => void;
}


export const TagsDialog = ({ mediaType, mediaId, tags = [], trigger, open: controlledOpen, onOpenChange: controlledOnOpenChange }: TagsDialogProps) => {
    const router = useRouter();
    const confirm = useConfirm();
    const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [editingTag, setEditingTag] = useState<{ oldName: string; value: string } | null>(null);
    const isControlled = controlledOpen !== undefined;
    const isOpen = isControlled ? controlledOpen : uncontrolledOpen;
    const isAssignMode = mediaId !== undefined;

    const setOpen = (next: boolean) => {
        if (!isControlled) setUncontrolledOpen(next);
        controlledOnOpenChange?.(next);
    };

    const mutation = useEditTagMutation(mediaType, mediaId, { noErrorToast: true });
    const feedback = useMutationFeedback(mutation, true);
    const { data: allTags = [], isLoading, error } = useQuery(tagNamesOptions(mediaType, isOpen));

    const waiting = !error && feedback.pending && !feedback.loading;
    const isBusy = !!error || feedback.pending;
    const trimmedQuery = searchQuery.trim();
    const activeNames = new Set(tags.map(tag => tag.name));

    const allTagNames = allTags.map(tag => tag.name);
    const filteredTagNames = searchMediaFilterOptions(allTagNames, searchQuery);
    const showCreateButton = !error && !isLoading && trimmedQuery.length > 0
        && !allTagNames.some(name => name.toLowerCase() === trimmedQuery.toLowerCase());

    const syncTagInUrl = (oldName: string, newName?: string) => {
        const currentSearch = router.state.location.search as { mediaFilters?: ScopedMediaFilters };
        const currentTags = currentSearch.mediaFilters?.[mediaType]?.tags;
        if (!currentTags?.includes(oldName)) return;

        const nextTags = currentTags.flatMap(name => (name === oldName ? (newName ? [newName] : []) : [name]));
        const nextScoped = mergeScopedMediaFilter(currentSearch.mediaFilters, mediaType, { tags: nextTags });

        void router.navigate({
            replace: true,
            resetScroll: false,
            search: prev => ({ ...prev, page: 1, mediaFilters: nextScoped }) as never,
        });
    };

    const handleAction = (tag: Tag, action: TagAction) => {
        mutation.mutate({ tag, action }, {
            onSuccess: () => {
                if (action === TagAction.ADD) {
                    setSearchQuery("");
                }
            },
        });
    };

    const saveRename = async () => {
        if (!editingTag || mutation.isPending) return;
        const nextName = editingTag.value.trim();
        if (!nextName) return;

        try {
            if (nextName !== editingTag.oldName) {
                await mutation.mutateAsync({ tag: { oldName: editingTag.oldName, name: nextName }, action: TagAction.RENAME });
                syncTagInUrl(editingTag.oldName, nextName);
            }
            setEditingTag(null);
        }
        catch {
            // Keep editing open so the user can adjust the name after an error.
        }
    };

    const deleteTag = async (name: string) => {
        if (mutation.isPending) return;

        const ok = await confirm({
            variant: "destructive",
            confirmLabel: "Delete tag",
            title: `Delete "${name}"?`,
            description: "This tag will be removed from matching list items.",
        });
        if (!ok) return;

        try {
            await mutation.mutateAsync({ tag: { name }, action: TagAction.DELETE_ALL });
            syncTagInUrl(name);
        }
        catch {
            // Mutation handles error feedback.
        }
    };

    const cancelRename = () => {
        setEditingTag(null);
        mutation.reset();
    };

    const closeDialog = () => {
        setEditingTag(null);
        setSearchQuery("");
        mutation.reset();
        setOpen(false);
    };

    const handleOpenChange = (open: boolean, ev: DialogRootChangeEventDetails) => {
        if (!open && ev.reason === "escape-key") {
            if (editingTag) {
                ev.cancel();
                cancelRename();
                return;
            }
            if (searchQuery.length > 0) {
                ev.cancel();
                setSearchQuery("");
                return;
            }
        }
        if (!open) {
            closeDialog();
            return;
        }
        setOpen(true);
    };

    return (
        <Dialog open={isOpen} onOpenChange={handleOpenChange}>
            {!isControlled &&
                <DialogTrigger
                    render={trigger ??
                        <Button type="button" size="bare" variant="ghost" className="text-xs text-muted-foreground">
                            Manage
                        </Button>
                    }
                />
            }
            <MembershipDialogContent
                title="Manage Tags"
                isLoading={isLoading}
                emptyTitle="No tag found"
                error={error ?? mutation.error}
                description={isAssignMode
                    ? <>Add this {mediaType} to your tags to organize your list.</>
                    : <>Create, rename, or delete your {mediaType} tags.</>
                }
                emptyDescription={searchQuery
                    ? `Click 'create' to create '${trimmedQuery}' tag.`
                    : "Start typing to create your first tag."
                }
                search={
                    <div data-save-feedback={waiting ? "waiting" : undefined}>
                        <MembershipSearchInput
                            value={searchQuery}
                            onChange={setSearchQuery}
                            canCreate={showCreateButton}
                            disabled={isLoading || isBusy}
                            placeholder="Find or create a tag..."
                            maxLength={MEDIA_FILTER_NAME_MAX_LENGTH}
                            isCreating={feedback.loading && mutation.variables?.action === TagAction.ADD}
                            onCreate={() => handleAction({ name: trimmedQuery }, TagAction.ADD)}
                        />
                    </div>
                }
                footer={
                    <div className="ml-auto flex items-center gap-2">
                        <SaveFeedbackIndicator {...feedback}/>
                        <Button size="sm" variant="secondary" onClick={closeDialog}>
                            Done
                        </Button>
                    </div>
                }
            >
                {filteredTagNames.map(tagName => {
                    if (editingTag?.oldName === tagName) {
                        return (
                            <div key={tagName} className="flex h-9 shrink-0 items-center gap-1 px-2">
                                <Input
                                    autoFocus
                                    disabled={isBusy}
                                    value={editingTag.value}
                                    className="h-7 text-xs"
                                    aria-label="New tag name"
                                    maxLength={MEDIA_FILTER_NAME_MAX_LENGTH}
                                    onChange={ev => setEditingTag(curr => curr ? { ...curr, value: ev.target.value } : null)}
                                    onKeyDown={ev => {
                                        if (ev.key === "Enter" && !ev.nativeEvent.isComposing) {
                                            ev.preventDefault();
                                            void saveRename();
                                        }
                                        if (ev.key === "Escape") {
                                            ev.preventDefault();
                                            ev.stopPropagation();
                                            cancelRename();
                                        }
                                    }}
                                />
                                <Button
                                    type="button"
                                    size="icon-xs"
                                    variant="ghost"
                                    disabled={isBusy}
                                    aria-label="Save tag name"
                                    onClick={() => void saveRename()}
                                >
                                    <Check className="size-3.5"/>
                                </Button>
                                <Button
                                    type="button"
                                    size="icon-xs"
                                    variant="ghost"
                                    disabled={isBusy}
                                    aria-label="Cancel rename"
                                    onClick={cancelRename}
                                >
                                    <X className="size-3.5"/>
                                </Button>
                            </div>
                        );
                    }

                    const isActive = isAssignMode && activeNames.has(tagName);

                    return (
                        <FilterOptionRow
                            key={tagName}
                            checked={isActive}
                            disabled={isBusy}
                            className="h-9 px-2"
                            label={`# ${tagName}`}
                            checkboxRole={isAssignMode}
                            dataDisabled={!!error || feedback.loading}
                            dataSaveFeedback={waiting ? "waiting" : undefined}
                            labelClassName={isActive ? "text-brand" : undefined}
                            onToggle={isAssignMode ? () => handleAction({ name: tagName }, isActive ? TagAction.DELETE_ONE : TagAction.ADD) : undefined}
                            trailing={
                                <div className="shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                                    <ActionsMenu
                                        size="icon-sm"
                                        variant="ghost"
                                        label={`Actions for ${tagName}`}
                                        contentClassName="w-auto min-w-36"
                                    >
                                        <DropdownMenuGroup>
                                            <DropdownMenuItem
                                                disabled={isBusy}
                                                className="whitespace-nowrap text-xs"
                                                onClick={() => setEditingTag({ oldName: tagName, value: tagName })}
                                            >
                                                <Pen/>
                                                Rename
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                                disabled={isBusy}
                                                variant="destructive"
                                                className="whitespace-nowrap text-xs"
                                                onClick={() => void deleteTag(tagName)}
                                            >
                                                <Trash2/>
                                                Delete
                                            </DropdownMenuItem>
                                        </DropdownMenuGroup>
                                    </ActionsMenu>
                                </div>
                            }
                        />
                    );
                })}
            </MembershipDialogContent>
        </Dialog>
    );
};
