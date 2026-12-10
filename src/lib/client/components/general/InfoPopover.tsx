import {CircleHelp} from "lucide-react";
import {cn} from "@/lib/utils/classnames";
import {ComponentProps, ReactNode} from "react";
import {Button} from "@/lib/client/components/ui/button";
import {Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger} from "@/lib/client/components/ui/popover";


interface InfoPopoverProps {
    label: string;
    title?: ReactNode;
    children?: ReactNode;
    iconClassName?: string;
    side?: ComponentProps<typeof PopoverContent>["side"];
    align?: ComponentProps<typeof PopoverContent>["align"];
}


export const InfoPopover = ({ label, title, children, align, side, iconClassName }: InfoPopoverProps) => {
    return (
        <Popover>
            <PopoverTrigger
                render={
                    <Button
                        size="bare"
                        type="button"
                        variant="ghost"
                        aria-label={label}
                        className="inline-flex cursor-help opacity-70 hover:opacity-100"
                    />
                }
            >
                <CircleHelp
                    aria-hidden="true"
                    className={cn("size-4", iconClassName)}
                />
            </PopoverTrigger>
            <PopoverContent className="w-80 p-4" align={align} side={side}>
                {title &&
                    <PopoverHeader>
                        <PopoverTitle>{title}</PopoverTitle>
                    </PopoverHeader>
                }
                {children}
            </PopoverContent>
        </Popover>
    );
}
