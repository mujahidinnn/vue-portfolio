<template>
  <article class="wrap pt-8 lg:pt-20" lang="id">
    <RouterLink to="/blog" class="link">
      <FontAwesomeIcon :icon="['fas', 'arrow-right']" class="rotate-180" />
      Semua artikel
    </RouterLink>
    <time class="note mt-6 block" :datetime="post.date">{{ formatDate(post.date) }}</time>
    <h1 class="display mt-3 max-w-[22ch] text-h1">{{ post.title }}</h1>

    <div class="ruler mt-10" aria-hidden="true"></div>
    <div class="prose mt-10 max-w-[45rem]" v-html="post.html"></div>
  </article>
</template>

<script setup>
import { RouterLink } from "vue-router";
import { formatDate, posts } from "../blog";

const props = defineProps({ slug: { type: String, required: true } });
const post = posts.find((item) => item.slug === props.slug);
</script>
