import { redirect } from "next/navigation";

// Videos live on the board; /videos/[id] is one video.
export default function VideosIndex() {
  redirect("/board");
}
