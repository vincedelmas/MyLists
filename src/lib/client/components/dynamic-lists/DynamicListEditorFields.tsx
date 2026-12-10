import type {ReactNode} from "react";
import {FieldGroup} from "@/lib/client/components/ui/field";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";


interface DynamicListEditorSectionProps {
    title: string;
    number?: string;
    description: string;
    children: ReactNode;
}


export const DynamicListEditorSection = ({ number, title, description, children }: DynamicListEditorSectionProps) => {
    return (
        <Card className="overflow-visible">
            <CardHeader>
                <CardTitle>
                    <h2 className="flex items-center gap-3">
                        {number && <span className="text-xs tabular-nums text-muted-foreground">{number}</span>}
                        {title}
                    </h2>
                </CardTitle>
                <CardDescription>
                    {description}
                </CardDescription>
            </CardHeader>
            <CardContent>
                <FieldGroup>
                    {children}
                </FieldGroup>
            </CardContent>
        </Card>
    );
}
