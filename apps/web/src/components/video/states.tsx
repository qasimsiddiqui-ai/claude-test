import Link from "next/link";
import { FileQuestionIcon, LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export function VideoNotFound({ reference }: { reference: string }) {
  const label = /^#?\d+$/.test(reference) ? `#${reference.replace(/^#/, "")}` : reference;
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileQuestionIcon />
          </EmptyMedia>
          <EmptyTitle>Video not found</EmptyTitle>
          <EmptyDescription>
            There is no video {label} in this workspace. It may have been archived, or it may belong to another workspace: switch workspace
            in the sidebar to look there.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button nativeButton={false} render={<Link href="/board" />}>Back to the board</Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}

export function VideoNoAccess({ message }: { message: string }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LockIcon />
          </EmptyMedia>
          <EmptyTitle>No access</EmptyTitle>
          <EmptyDescription>{message} Ask a workspace owner to invite you.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
            Go to overview
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}
