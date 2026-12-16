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
        <RouterLink :to="`/blog/${post.slug}`" class="group flex flex-col gap-5 py-8 sm:flex-row sm:gap-8">
          <img
            v-if="post.thumbnail"
            :src="post.thumbnail"
            alt=""
            width="1200"
            height="630"
            loading="lazy"
            class="h-auto w-full self-start border border-border sm:w-56"
          />
          <div>
          <time class="note" :datetime="post.date">{{ formatDate(post.date) }}</time>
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
import { formatDate, posts } from "../blog";
</script>
