import {toast} from "@/client/components/ui/toast";
import {Button} from "@/client/components/ui/button";
import {Download, RefreshCw, Share2} from "lucide-react";
import {Spinner} from "@/client/components/ui/spinner";
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/client/components/ui/dialog";
import {useObjectUrl} from "@/client/hooks/use-object-url";
import {canShareYearRecapImage, downloadYearRecapImage, shareYearRecapImage} from "@/client/components/year-recap/share-image";


interface ShareMediaOfYearDialogProps {
    isPending: boolean;
    image: File | null;
    year: number | null;
    error: Error | null;
    onRetry: () => void;
    onOpenChange: (open: boolean) => void;
}


export const ShareMediaOfYearDialog = (props: ShareMediaOfYearDialogProps) => {
    const { year, image, error, isPending, onRetry, onOpenChange } = props;
    const previewUrl = useObjectUrl(image);

    const canShare = image !== null && canShareYearRecapImage();
    const isLoading = isPending || (image !== null && !previewUrl);

    return (
        <Dialog open={year !== null} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle>
                        Share Media of The Year {year}
                    </DialogTitle>
                    <DialogDescription>
                        Download or share your {year} showcase image.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="overflow-hidden rounded-lg border bg-card">
                        {isLoading ?
                            <div className="grid aspect-4/5 place-items-center p-6 text-center">
                                <div className="flex flex-col items-center gap-3">
                                    <Spinner className="size-6 text-gold"/>
                                    <p className="text-sm text-muted-foreground">
                                        Creating your {year} image…
                                    </p>
                                </div>
                            </div>
                            : previewUrl ?
                                <img
                                    src={previewUrl}
                                    alt={`Media of The Year ${year} showcase`}
                                    className="mx-auto max-h-[70vh] w-full object-contain"
                                />
                                :
                                <div className="grid aspect-4/5 place-items-center p-6 text-center">
                                    <div className="space-y-3">
                                        <p className="text-sm text-destructive">
                                            {error?.message ?? "Could not generate the showcase image."}
                                        </p>
                                        <Button size="sm" variant="outline" onClick={onRetry}>
                                            <RefreshCw data-icon="inline-start" aria-hidden="true"/>
                                            Try again
                                        </Button>
                                    </div>
                                </div>
                        }
                    </div>

                    {image && !isPending &&
                        <div className="flex flex-wrap justify-end gap-2">
                            {canShare &&
                                <Button
                                    variant="outline"
                                    onClick={async () => {
                                        const result = await shareYearRecapImage(image, `MyLists Media of The Year ${year}`);
                                        if (result === "failed") {
                                            toast.add({ type: "error", title: "The image could not be shared." });
                                        }
                                    }}
                                >
                                    <Share2 data-icon="inline-start" aria-hidden="true"/>
                                    Share
                                </Button>
                            }
                            <Button onClick={() => downloadYearRecapImage(image)}>
                                <Download data-icon="inline-start" aria-hidden="true"/>
                                Download PNG
                            </Button>
                        </div>
                    }
                </div>
            </DialogContent>
        </Dialog>
    );
};
