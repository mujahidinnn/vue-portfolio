<template>
  <section id="blog" class="wrap pt-8 lg:pt-20" lang="id">
    <h1 class="display text-h1">Blog</h1>
    <p class="mt-5 max-w-[45rem]">
      Catatan teknis seputar frontend, WebGIS, dan otomasi dari proyek yang
      saya kerjakan.
    </p>

    <div class="ruler mt-10" aria-hidden="true"></div>
    <p v-if="!posts.length" class="mt-10">Belum ada artikel.</p>
    <ol class="divide-y divide-border">
      <li v-for="post in posts" :key="post.slug">
        <RouterLink :to="`/blog/${post.slug}`" class="group block py-8">
          <time class="note" :datetime="post.date">{{ formatDate(post.date) }}</time>
          <h2 class="display mt-2 text-h3 transition-colors group-hover:text-accent">
            {{ post.title }}
          </h2>
          <p class="mt-2 max-w-[45rem]">{{ post.description }}</p>
        </RouterLink>
      </li>
    </ol>
  </section>
</template>

<script setup>
import { RouterLink } from "vue-router";
import { formatDate, posts } from "../blog";
</script>
