<template>
  <header class="page-header">
    <div class="page-header__text">
      <h1 class="page-header__title">{{ title }}</h1>
      <p class="page-header__subtitle">Todos os canais chegam aqui.</p>
    </div>
  </header>
</template>

<script setup lang="ts">
defineProps<{ title: string }>();
</script>

<style scoped>
.page-header {
  display: flex;
}

.page-header__title {
  margin: 0;
}
</style>
