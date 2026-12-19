<template>
  <article class="wrap pt-8 lg:pt-20" :lang="lang">
    <RouterLink :to="t.base" class="link">
      <FontAwesomeIcon :icon="['fas', 'arrow-right']" class="rotate-180" />
      {{ t.all }}
    </RouterLink>
    <RouterLink v-if="other" :to="`${t.otherBase}/${slug}`" :hreflang="t.other" :lang="t.other" class="link ml-6">
      {{ t.switch }}
    </RouterLink>
    <time class="note mt-6 block" :datetime="post.date">{{ formatDate(post.date, lang) }}</time>
    <h1 class="display mt-3 text-h1">{{ post.title }}</h1>
    <img
      v-if="post.thumbnail"
      :src="post.thumbnail"
      alt=""
      width="1200"
      height="630"
      class="mt-8 h-auto w-full max-w-3xl border border-border"
    />

    <div class="ruler mt-10" aria-hidden="true"></div>
    <div class="prose mt-10" v-html="post.html" @click="copy"></div>
  </article>
</template>

<script setup>
import { computed } from "vue";
import { RouterLink } from "vue-router";
import { formatDate, posts, postsEn, postsFor } from "../blog";

const props = defineProps({
  slug: { type: String, required: true },
  lang: { type: String, default: "id" },
});
const post = computed(() => postsFor(props.lang).find((item) => item.slug === props.slug));
const strings = {
  id: { all: "Semua artikel", base: "/blog", other: "en", otherBase: "/en/blog", switch: "Read in English", fail: "Gagal menyalin" },
  en: { all: "All articles", base: "/en/blog", other: "id", otherBase: "/blog", switch: "Baca dalam bahasa Indonesia", fail: "Copy failed" },
};
const t = computed(() => strings[props.lang]);
const other = computed(() => (props.lang === "en" ? posts : postsEn).some((item) => item.slug === props.slug));

// Satu listener untuk semua tombol salin di dalam v-html
async function copy({ target }) {
  const button = target.closest(".copy");
  if (!button) return;
  try {
    await navigator.clipboard.writeText(button.nextElementSibling.textContent);
    button.classList.add("copied");
    setTimeout(() => button.classList.remove("copied"), 2000);
  } catch {
    button.title = t.value.fail;
  }
}
</script>
