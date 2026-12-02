import {UploadCloud} from "lucide-react";
import Cropper, {type Area} from "react-easy-crop";
import {toast} from "@/lib/client/components/ui/toast";
import {Button} from "@/lib/client/components/ui/button";
import {type ChangeEvent, useId, useRef, useState} from "react";
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/lib/client/components/ui/dialog";


interface ImageCropperDialogProps {
    open: boolean;
    title: string;
    aspect?: number;
    fileName: string;
    description: string;
    sliceHeight?: number;
    cropShape: "round" | "rect";
    onCropApplied: (file: File) => void;
    onOpenChange: (open: boolean) => void;
}


interface CropState {
    zoom: number;
    imageSrc: string;
    imageWidth: number | null;
    crop: { x: number; y: number };
    croppedAreaPixels: Area | null;
}


const INITIAL_STATE: CropState = {
    zoom: 1,
    imageSrc: "",
    imageWidth: null,
    crop: { x: 0, y: 0 },
    croppedAreaPixels: null,
};


const createImage = (url: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
        const image = new window.Image();
        image.addEventListener("load", () => resolve(image));
        image.addEventListener("error", reject);
        image.src = url;
    });
};


export function ImageCropperDialog(props: ImageCropperDialogProps) {
    const { open, title, aspect, fileName, cropShape, description, sliceHeight, onOpenChange, onCropApplied } = props;

    const inputId = useId();
    const inputRef = useRef<HTMLInputElement>(null);
    const [state, setState] = useState<CropState>(INITIAL_STATE);
    const [isApplying, setIsApplying] = useState(false);

    const computedAspect = (sliceHeight && state.imageWidth)
        ? state.imageWidth / sliceHeight
        : aspect ?? 1;

    const resetState = () => {
        setState(INITIAL_STATE);
        if (inputRef.current) inputRef.current.value = "";
    };

    const handleOpenChange = (nextOpen: boolean) => {
        if (isApplying) return;
        if (!nextOpen) resetState();
        onOpenChange(nextOpen);
    };

    const onFileChange = (ev: ChangeEvent<HTMLInputElement>) => {
        const file = ev.target.files?.[0];
        ev.target.value = "";
        if (!file) return;

        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = reader.result as string;

            createImage(dataUrl)
                .then((img) => {
                    setState({
                        zoom: 1,
                        imageSrc: dataUrl,
                        crop: { x: 0, y: 0 },
                        croppedAreaPixels: null,
                        imageWidth: img.naturalWidth,
                    });
                })
                .catch(() => {
                    toast.add({ title: "Could not load the selected image.", type: "error" });
                });
        };
        reader.onerror = () => {
            toast.add({ title: "Could not read the selected file.", type: "error" });
        };
        reader.readAsDataURL(file);
    };

    const handleApplyCrop = async () => {
        if (!state.croppedAreaPixels || !state.imageSrc || isApplying) return;

        setIsApplying(true);

        try {
            const image = await createImage(state.imageSrc);
            const canvas = document.createElement("canvas");

            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Could not get canvas context");

            const crop = state.croppedAreaPixels;
            if (sliceHeight) {
                canvas.height = sliceHeight;
                canvas.width = image.naturalWidth;
                ctx.drawImage(image, 0, crop.y, image.naturalWidth, crop.height, 0, 0, image.naturalWidth, sliceHeight);
            }
            else {
                canvas.width = crop.width;
                canvas.height = crop.height;
                ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
            }

            const croppedBlob = await new Promise<Blob>((resolve, reject) => {
                canvas.toBlob((blob) => {
                    if (blob) resolve(blob);
                    else reject(new Error("Canvas is empty"));
                }, "image/jpeg");
            });

            onCropApplied(new File([croppedBlob], `${fileName}.jpg`, { type: "image/jpeg" }));
            resetState();
            onOpenChange(false);
        }
        catch {
            toast.add({ title: "Could not crop the selected image.", type: "error" });
        }
        finally {
            setIsApplying(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="sm:max-w-lg" showCloseButton={!isApplying}>
                <DialogHeader>
                    <DialogTitle>
                        {title}
                    </DialogTitle>
                    <DialogDescription>
                        {description}
                    </DialogDescription>
                </DialogHeader>

                <input
                    type="file"
                    id={inputId}
                    ref={inputRef}
                    accept="image/*"
                    className="sr-only"
                    onChange={onFileChange}
                />

                {!state.imageSrc ?
                    <label
                        htmlFor={inputId}
                        className="group flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl
                        border border-dashed border-muted-foreground/40 bg-muted/25 p-6 text-center transition
                        hover:border-brand hover:bg-brand/5"
                    >
                        <UploadCloud className="size-8 text-muted-foreground transition group-hover:text-brand"/>
                        <span className="text-sm font-medium text-foreground">
                            Click to choose an image
                        </span>
                        <span className="text-xs text-muted-foreground">
                            JPG, PNG, or WebP · Max 10 MB
                        </span>
                    </label>
                    :
                    <div className="space-y-3">
                        <div className="relative h-64 w-full overflow-hidden rounded-lg bg-muted">
                            <Cropper
                                minZoom={1}
                                crop={state.crop}
                                cropShape={cropShape}
                                image={state.imageSrc}
                                aspect={computedAspect}
                                showGrid={!sliceHeight}
                                maxZoom={sliceHeight ? 1 : 3}
                                zoom={sliceHeight ? 1 : state.zoom}
                                onCropChange={(crop) => setState(prev => ({ ...prev, crop }))}
                                onZoomChange={(zoom) => !sliceHeight && setState(prev => ({ ...prev, zoom }))}
                                onCropComplete={(_, croppedAreaPixels) => setState(prev => ({ ...prev, croppedAreaPixels }))}
                            />
                        </div>
                        {!sliceHeight ?
                            <label className="flex items-center gap-3 text-xs text-muted-foreground">
                                <span>Zoom</span>
                                <input
                                    min={1} max={3}
                                    value={state.zoom}
                                    step={0.05} type="range"
                                    className="flex-1 accent-primary"
                                    onChange={(ev) => setState(prev => ({ ...prev, zoom: Number(ev.target.value) }))}
                                />
                            </label>
                            :
                            <p className="text-xs text-muted-foreground">
                                Drag vertically to adjust the cover slice.
                            </p>
                        }
                    </div>
                }

                <DialogFooter className="sm:items-center">
                    {state.imageSrc &&
                        <Button
                            type="button"
                            variant="outline"
                            disabled={isApplying}
                            className="sm:mr-auto"
                            onClick={() => inputRef.current?.click()}
                        >
                            Replace image
                        </Button>
                    }
                    <Button type="button" variant="outline" disabled={isApplying} onClick={() => handleOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button type="button" onClick={() => void handleApplyCrop()} disabled={!state.croppedAreaPixels || isApplying}>
                        Apply crop
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
