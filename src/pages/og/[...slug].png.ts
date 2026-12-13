import { getCollection, render } from "astro:content";
import type { CollectionEntry } from "astro:content";
import { countChars, postOgImage, renderOg } from "@/lib/og";

export async function getStaticPaths() {
  const posts = await getCollection("blog", ({ data }) => !data.draft);
  return posts.map((post) => ({
    params: { slug: post.id },
    props: post,
  }));
}

// 記事ページの目次と同じ見出し（h1〜h3）と本文の文字数を画像に入れる
export async function GET({ props: post }: { props: CollectionEntry<"blog"> }) {
  const { headings } = await render(post);
  return renderOg(
    await postOgImage({
      title: post.data.title,
      date: post.data.pubDate,
      categories: post.data.categories,
      headings: headings.filter(
        (heading) => heading.depth >= 1 && heading.depth <= 3,
      ),
      charCount: countChars(post.body ?? ""),
    }),
  );
}
