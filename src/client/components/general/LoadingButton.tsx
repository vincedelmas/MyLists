import type React from "react";
import {Button} from "@/client/components/ui/button";
import {Spinner} from "@/client/components/ui/spinner";
import {useDelayedLoading} from "@/client/hooks/use-delayed-loading";


type LoadingButtonProps = React.ComponentProps<typeof Button> & {
    isLoading?: boolean;
    icon?: React.ReactNode;
};


export function LoadingButton({ children, disabled, icon, isLoading = false, ...props }: LoadingButtonProps) {
    const showLoading = useDelayedLoading(isLoading);

    return (
        <Button
            {...props}
            aria-busy={isLoading || showLoading}
            disabled={disabled || isLoading || showLoading}
            data-save-feedback={isLoading && !showLoading && !disabled ? "waiting" : undefined}
        >
            {showLoading
                ? <Spinner data-icon="inline-start" aria-hidden="true" className="text-current"/>
                : icon
            }
            {children}
        </Button>
    );
}
