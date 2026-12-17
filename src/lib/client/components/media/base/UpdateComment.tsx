import {useState} from "react";
import {UpdateType} from "@/lib/utils/enums";
import {Maximize2, Pencil} from "lucide-react";
import {COMMENT_MAX_LENGTH} from "@/lib/utils/constants";
import {Button} from "@/lib/client/components/ui/button";
import {Textarea} from "@/lib/client/components/ui/textarea";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {StructuredComment} from "@/lib/client/components/media/base/StructuredComment";
import {useUpdateUserMediaMutation} from "@/lib/client/react-query/query-mutations/user-media.mutations";
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/lib/client/components/ui/dialog";


type CommentEditorState =
    | { mode: "idle" }
    | { mode: "dialog-view" }
    | { mode: "inline-edit"; draft: string }
    | { mode: "dialog-edit"; draft: string };


interface CommentaryProps {
    disabled?: boolean;
    content: string | null | undefined;
    updateComment: ReturnType<typeof useUpdateUserMediaMutation>;
}


export const UpdateComment = ({ content, updateComment, disabled = false }: CommentaryProps) => {
    const [state, setState] = useState<CommentEditorState>({ mode: "idle" });
    const shouldShowExpandedReader = !!content && content.trim().length >= 280;

    const isDialogOpen = state.mode === "dialog-view" || state.mode === "dialog-edit";
    const savingComment = updateComment.isPending && updateComment.variables?.payload.type === UpdateType.COMMENT;

    const handleEditToggle = () => {
        if (disabled) return;
        setState((curr) => (curr.mode === "inline-edit"
            ? { mode: "idle" }
            : { mode: "inline-edit", draft: content ?? "" }));
    };

    const handleDialogOpenChange = (open: boolean) => {
        setState(open ? { mode: "dialog-view" } : { mode: "idle" });
    };

    const handleOpenExpandedReader = () => {
        if (disabled) return;
        setState({ mode: "dialog-view" });
    };

    const handleDialogEditToggle = () => {
        setState((curr) => (curr.mode === "dialog-edit"
            ? { mode: "dialog-view" }
            : { mode: "dialog-edit", draft: content ?? "" }));
    };

    const handleSave = () => {
        if (state.mode !== "inline-edit" && state.mode !== "dialog-edit") return;
        if (state.draft === (content ?? "") || state.draft.length > COMMENT_MAX_LENGTH) return;

        updateComment.mutate({ payload: { comment: state.draft, type: UpdateType.COMMENT } }, {
            onSuccess: () => {
                setState((curr) => (curr.mode === "dialog-edit" ? { mode: "dialog-view" } : { mode: "idle" }));
            },
        });
    };

    const renderEditor = (draft: string, textareaClassName: string, onCancel: () => void) => {
        const currentLength = draft.length;
        const isUnchanged = draft === (content ?? "");
        const isOverLimit = currentLength > COMMENT_MAX_LENGTH;

        return (
            <div className="space-y-2">
                <Textarea
                    value={draft}
                    className={textareaClassName}
                    disabled={updateComment.isPending}
                    placeholder={"Enter your comment, you can:\n\n- Add bullet points\n- Leave blank lines between paragraphs"}
                    onChange={(ev) => setState(curr => (curr.mode === "inline-edit" || curr.mode === "dialog-edit"
                        ? { ...curr, draft: ev.target.value }
                        : curr))}
                />
                <div className="flex items-center justify-between">
                    <span className={`-mt-4 text-xs ${isOverLimit ? "text-destructive" : "text-muted-foreground"}`}>
                        {currentLength} / {COMMENT_MAX_LENGTH}
                    </span>
                    <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={onCancel} disabled={updateComment.isPending}>
                            Cancel
                        </Button>
                        <LoadingButton
                            size="sm"
                            onClick={handleSave}
                            isLoading={savingComment}
                            disabled={isUnchanged || isOverLimit || (updateComment.isPending && !savingComment)}
                        >
                            Save
                        </LoadingButton>
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className="mt-5 border-t pt-4">
            <h4 className="mb-1 flex items-center justify-between text-sm font-medium">
                <span>Your comment</span>
                <div className="flex items-center gap-1 text-muted-foreground">
                    {shouldShowExpandedReader && state.mode !== "inline-edit" &&
                        <Button variant="ghost" size="xs" onClick={handleOpenExpandedReader}>
                            <Maximize2/>
                        </Button>
                    }
                    <Button type="button" size="icon-sm" variant="ghost" disabled={disabled} onClick={handleEditToggle}>
                        <Pencil/>
                    </Button>
                </div>
            </h4>
            {state.mode === "inline-edit" ?
                renderEditor(state.draft, "mt-2 h-35 scrollbar-thin", handleEditToggle)
                :
                <div className="mt-1 text-muted-foreground text-xs leading-relaxed wrap-break-word max-h-37 overflow-y-auto scrollbar-thin pr-1">
                    {content
                        ? <StructuredComment content={content}/>
                        : "No comments added yet."
                    }
                </div>
            }

            <Dialog open={isDialogOpen} onOpenChange={handleDialogOpenChange}>
                <DialogContent className="max-h-[90vh] gap-3 overflow-hidden sm:max-w-xl">
                    <DialogHeader>
                        <div className="flex items-center justify-between gap-3 pr-6">
                            <DialogTitle>Comment</DialogTitle>
                            {state.mode === "dialog-view" &&
                                <Button variant="ghost" size="sm" onClick={handleDialogEditToggle} disabled={updateComment.isPending}>
                                    Edit
                                </Button>
                            }
                        </div>
                        <DialogDescription className="sr-only">
                            Full comment view
                        </DialogDescription>
                    </DialogHeader>
                    {state.mode === "dialog-edit" ?
                        renderEditor(state.draft, "min-h-80 max-h-[65vh] scrollbar-thin", handleDialogEditToggle)
                        :
                        <div className="-mr-3 max-h-[70vh] overflow-y-auto pr-4 text-sm leading-relaxed scrollbar-thin sm:text-sm">
                            {content &&
                                <StructuredComment
                                    content={content}
                                    className="wrap-break-word"
                                />
                            }
                        </div>
                    }
                </DialogContent>
            </Dialog>
        </div>
    );
};
