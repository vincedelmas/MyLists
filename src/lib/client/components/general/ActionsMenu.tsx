import {cn} from "@/lib/utils/classnames";
import type {ComponentProps, ReactNode} from "react";
import {EllipsisVertical} from "lucide-react";
import {Button} from "@/lib/client/components/ui/button";
import {DropdownMenu, DropdownMenuContent, DropdownMenuTrigger} from "@/lib/client/components/ui/dropdown-menu";


interface ActionsMenuProps {
    label: string;
    children: ReactNode;
    contentClassName?: string;
    size?: ComponentProps<typeof Button>["size"];
    variant?: ComponentProps<typeof Button>["variant"];
}


export const ActionsMenu = ({ label, children, size = "icon", variant = "hover", contentClassName }: ActionsMenuProps) => (
    <DropdownMenu>
        <DropdownMenuTrigger render={<Button size={size} variant={variant} aria-label={label}/>}>
            <EllipsisVertical/>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={cn("w-50", contentClassName)}>
            {children}
        </DropdownMenuContent>
    </DropdownMenu>
);
