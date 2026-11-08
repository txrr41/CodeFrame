<template>
  <main>
    <h1>Hello</h1>
    <p>Static text</p>
    <ul>
      <li v-for="n in 3" :key="n">Item {{ n }}</li>
    </ul>
    <BaseButton>Click</BaseButton>
    <PageHeader title="Pedidos" />
  </main>
</template>

<script setup lang="ts">
import BaseButton from './components/BaseButton.vue';
import PageHeader from './components/PageHeader.vue';
</script>
