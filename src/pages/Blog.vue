<template>
  <section id="blog" class="wrap pt-8 lg:pt-20" :lang="lang">
    <h1 class="display text-h1">Blog</h1>
    <p class="mt-5 max-w-[45rem]">{{ t.intro }}</p>
    <RouterLink :to="t.otherBase" class="link mt-4 inline-block" :hreflang="t.other" :lang="t.other">
      {{ t.switch }}
    </RouterLink>

    <div class="ruler mt-10" aria-hidden="true"></div>
    <p v-if="!list.length" class="mt-10">{{ t.empty }}</p>
    <ol class="divide-y divide-border">
      <li v-for="post in list" :key="post.slug">
        <RouterLink :to="`${t.base}/${post.slug}`" class="group flex flex-col gap-5 py-8 sm:flex-row sm:gap-8">
          <img
            v-if="post.thumbnail"
            :src="post.thumbnail"
            alt=""
            width="1200"
            height="630"
            loading="lazy"
            class="h-auto w-full self-start border border-border sm:w-72"
          />
          <div>
          <time class="note" :datetime="post.date">{{ formatDate(post.date, lang) }}</time>
          <h2 class="display mt-2 text-h3 transition-colors group-hover:text-accent">
            {{ post.title }}
          </h2>
          <p class="mt-2 max-w-[45rem]">{{ post.description }}</p>
          </div>
        </RouterLink>
      </li>
    </ol>
  </section>
</template>

<script setup>
import { RouterLink } from "vue-router";
import { computed } from "vue";
import { formatDate, postsFor } from "../blog";

const props = defineProps({ lang: { type: String, default: "id" } });
const strings = {
  id: {
    intro: "Catatan teknis seputar frontend, WebGIS, dan otomasi dari proyek yang saya kerjakan.",
    empty: "Belum ada artikel.",
    base: "/blog",
    other: "en",
    otherBase: "/en/blog",
    switch: "Read in English",
  },
  en: {
    intro: "Technical notes on frontend, WebGIS, and automation, written from the projects I work on.",
    empty: "No articles yet.",
    base: "/en/blog",
    other: "id",
    otherBase: "/blog",
    switch: "Baca dalam bahasa Indonesia",
  },
};
// computed: rute /blog dan /en/blog memakai komponen yang sama, jadi instance dipakai ulang
const t = computed(() => strings[props.lang]);
const list = computed(() => postsFor(props.lang));
</script>
