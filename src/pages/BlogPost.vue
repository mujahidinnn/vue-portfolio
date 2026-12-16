<template>
  <article class="wrap pt-8 lg:pt-20" lang="id">
    <RouterLink to="/blog" class="link">
      <FontAwesomeIcon :icon="['fas', 'arrow-right']" class="rotate-180" />
      Semua artikel
    </RouterLink>
    <time class="note mt-6 block" :datetime="post.date">{{ formatDate(post.date) }}</time>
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
import { RouterLink } from "vue-router";
import { formatDate, posts } from "../blog";

const props = defineProps({ slug: { type: String, required: true } });
const post = posts.find((item) => item.slug === props.slug);

// Satu listener untuk semua tombol salin di dalam v-html
async function copy({ target }) {
  const button = target.closest(".copy");
  if (!button) return;
  try {
    await navigator.clipboard.writeText(button.nextElementSibling.textContent);
    button.classList.add("copied");
    setTimeout(() => button.classList.remove("copied"), 2000);
  } catch {
    button.title = "Gagal menyalin";
  }
}
</script>
