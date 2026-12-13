import { renderOg, siteOgImage } from "@/lib/og";

export async function GET() {
  return renderOg(await siteOgImage());
}
