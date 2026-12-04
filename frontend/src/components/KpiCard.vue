<script setup>
defineProps({ titulo: String, valor: String, destaque: Boolean })
</script>

<template>
  <div class="kpi" :class="{ destaque }">
    <p class="kpi-titulo">{{ titulo }}</p>
    <p class="kpi-valor">{{ valor }}</p>
  </div>
</template>

<style scoped>
.kpi { background: var(--color-panel); border: 1px solid var(--color-border-muted); border-top: 3px solid #3b82f6; border-radius: 12px; padding: 14px 16px; min-width: 0; container-type: inline-size; }
.kpi.destaque { border-top-color: #ef4444; }
.kpi-titulo { margin: 0; color: var(--color-muted); font-size: .82rem; }
.kpi-valor { margin: 6px 0 0; color: var(--color-heading); font-size: min(1.3rem, 12cqi); font-weight: 700; overflow-wrap: anywhere; }
</style>
