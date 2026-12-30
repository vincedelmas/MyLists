import {useQuery} from "@tanstack/react-query";
import {toast} from "@/client/components/ui/toast";
import type {YearRecap} from "@/client/rpc/types";
import {Download, ImageDown, Share2} from "lucide-react";
import {Button} from "@/client/components/ui/button";
import {orpc} from "@/client/rpc/client";
import {useObjectUrl} from "@/client/hooks/use-object-url";
import {
    canShareYearRecapImage,
    downloadYearRecapImage,
    shareYearRecapImage,
} from "@/client/components/year-recap/share-image";


interface YearRecapShareCardProps {
    color: string;
    recap: YearRecap;
}


export function YearRecapShareCard({ recap, color }: YearRecapShareCardProps) {
    const imageQuery = useQuery(orpc.stats.generateYearRecapImage.queryOptions({
        input: {
            year: recap.year,
            mediaType: recap.scope === "all" ? undefined : recap.scope,
        },
    }));

    const generating = imageQuery.isFetching;
    const generatedImage = imageQuery.data ?? null;
    const previewUrl = useObjectUrl(generatedImage);
    const canShareImage = generatedImage !== null && canShareYearRecapImage();

    const generate = async () => {
        const result = await imageQuery.refetch();
        if (result.error) {
            toast.add({
                type: "error",
                priority: "high",
                title: result.error instanceof Error ? result.error.message : "Could not generate the recap image.",
            });
        }
    };

    return (
        <div className="grid gap-7 lg:grid-cols-[minmax(0,0.65fr)_minmax(300px,0.35fr)] lg:items-start">
            <div className="overflow-hidden rounded-lg">
                {previewUrl ?
                    <img
                        className={`h-auto w-full transition-opacity ${generating ? "opacity-60" : ""}`}
                        src={previewUrl}
                        alt={`${recap.year} recap`}
                    />
                    :
                    <div className="grid min-h-96 place-items-center p-8 text-center">
                        <div>
                            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-muted" style={{ color }}>
                                <ImageDown className="size-6"/>
                            </div>
                            <div className="mt-4 font-bold">
                                Recap image
                            </div>
                            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                                Create an image of your year to download or share.
                            </p>
                        </div>
                    </div>
                }
            </div>

            <div className="lg:sticky lg:top-24">
                <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                    Share recap
                </div>
                <h3 className="mt-2 text-2xl font-black">
                    Create a recap image
                </h3>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                    Include your stats and top titles in an image you can share.
                </p>
                <Button className="mt-5" size="lg" onClick={generate} disabled={generating}>
                    <ImageDown data-icon="inline-start"/>
                    {generating ? "Generating…" : generatedImage ? "Regenerate image" : "Generate image"}
                </Button>

                {generatedImage &&
                    <div className="mt-3">
                        <div className="flex flex-wrap gap-2">
                            {canShareImage &&
                                <Button
                                    variant="outline"
                                    disabled={generating}
                                    onClick={async () => {
                                        const result = await shareYearRecapImage(generatedImage);
                                        if (result === "failed") {
                                            toast.add({
                                                type: "error",
                                                title: "The image could not be shared.",
                                            });
                                        }
                                    }}
                                >
                                    <Share2 data-icon="inline-start"/> Share
                                </Button>
                            }
                            <Button variant="outline" disabled={generating} onClick={() => downloadYearRecapImage(generatedImage)}>
                                <Download data-icon="inline-start"/> Download
                            </Button>
                        </div>
                        {!canShareImage &&
                            <p className="mt-2 text-xs leading-5 text-muted-foreground">
                                Download the image to share it from your device.
                            </p>
                        }
                    </div>
                }
            </div>
        </div>
    );
}
