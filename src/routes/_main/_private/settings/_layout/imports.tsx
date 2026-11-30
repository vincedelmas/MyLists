import {Button} from "@/lib/client/components/ui/button";
import {createFileRoute, Link} from "@tanstack/react-router";
import {importSearchSchema} from "@/lib/schemas/imports.schema";
import {ArrowRightLeft, ExternalLink, Info} from "lucide-react";
import {IMPORT_CONVERTER_URL, IMPORT_RETENTION_DAYS} from "@/lib/utils/constants";
import {ImportUploadForm} from "@/lib/client/components/imports/ImportUploadForm";
import {Alert, AlertDescription, AlertTitle} from "@/lib/client/components/ui/alert";
import {Card, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {ExistingImportsPanel} from "@/lib/client/components/user-settings/ExistingImportsPanel";


export const Route = createFileRoute("/_main/_private/settings/_layout/imports")({
    validateSearch: importSearchSchema,
    component: SettingsImportsPage,
});


function SettingsImportsPage() {
    return (
        <div className="flex flex-col gap-8">
            <section className="flex flex-col gap-6">
                <Card>
                    <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1">
                            <CardTitle className="flex items-center gap-2 text-base">
                                <ArrowRightLeft className="size-4 text-brand"/>
                                Importing from another service?
                            </CardTitle>
                            <CardDescription>
                                Convert exports from Letterboxd, IMDb, TMDB, Goodreads, MyAnimeList, Steam, and more into
                                the MyLists JSON format right in your browser, then upload the file below.
                            </CardDescription>
                        </div>
                        <Button
                            variant="outline"
                            nativeButton={false}
                            className="shrink-0"
                            render={<a href={IMPORT_CONVERTER_URL} target="_blank" rel="noopener noreferrer"/>}
                        >
                            Open Import Converter
                            <ExternalLink data-icon="inline-end"/>
                        </Button>
                    </CardHeader>
                </Card>

                <Alert variant="branded">
                    <Info/>
                    <AlertTitle>General Info</AlertTitle>
                    <AlertDescription>
                        <ul className="flex list-disc flex-col gap-1.5 pl-4">
                            <li>One MyLists JSON file can contain any mix of movies, series, anime, books, games, and manga.</li>
                            <li>You can leave this page while the import runs; processing is scheduled every 2 min.</li>
                            <li>
                                Media already in your lists are kept untouched, and entries that cannot be matched automatically appear{" "}
                                in the issues table below.
                            </li>
                            <li>
                                Make sure the corresponding media types are enabled in{" "}
                                <Link to="/settings/content-lists">
                                    Content &amp; Lists
                                </Link> so they appear on your profile.
                            </li>
                            <li>
                                Finished imports are automatically deleted after {IMPORT_RETENTION_DAYS} days (entries already added to your lists stay).
                            </li>
                        </ul>
                    </AlertDescription>
                </Alert>

                <ImportUploadForm/>
            </section>

            <ExistingImportsPanel/>
        </div>
    );
}
