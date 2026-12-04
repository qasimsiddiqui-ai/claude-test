"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { NewVideoButton } from "./new-video-dialog";

function crumbsFor(pathname: string): { label: string; href?: string }[] {
  if (pathname === "/") return [{ label: "Overview" }];
  if (pathname.startsWith("/board")) return [{ label: "Board" }];
  if (pathname.startsWith("/settings")) return [{ label: "Settings" }];
  if (pathname === "/styles") return [{ label: "Styles" }];
  if (pathname.startsWith("/library")) return [{ label: "Library" }];
  if (pathname.startsWith("/styles/")) return [{ label: "Styles", href: "/styles" }, { label: "Style" }];
  if (pathname.startsWith("/videos/")) return [{ label: "Board", href: "/board" }, { label: "Video" }];
  return [{ label: "Shorts Studio" }];
}

export function SiteHeader({ workspaceName }: { workspaceName: string }) {
  const pathname = usePathname();
  const crumbs = crumbsFor(pathname);
  return (
    <header className="sticky top-0 z-20 flex h-(--header-height) shrink-0 items-center gap-2 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 md:rounded-t-xl">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-2 h-4 data-vertical:self-auto" />
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap">
            <BreadcrumbItem className="hidden md:inline-flex">
              <span className="max-w-40 truncate text-muted-foreground">{workspaceName}</span>
            </BreadcrumbItem>
            <BreadcrumbSeparator className="hidden md:block" />
            {crumbs.map((c, i) => (
              <Fragment key={c.label}>
                {i > 0 ? <BreadcrumbSeparator /> : null}
                <BreadcrumbItem>
                  {c.href ? (
                    <BreadcrumbLink render={<Link href={c.href} />}>{c.label}</BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage>{c.label}</BreadcrumbPage>
                  )}
                </BreadcrumbItem>
              </Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
        <div className="ml-auto flex items-center gap-2">
          <NewVideoButton />
        </div>
      </div>
    </header>
  );
}
