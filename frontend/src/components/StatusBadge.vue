<script setup>
import { computed } from 'vue'
const props = defineProps({ status: String })
const tom = computed(() => ({
  APROVADO: 'ok', PROCESSADO: 'ok',
  PENDENTE: 'aviso', AGUARDANDO_ETL: 'aviso', PROCESSANDO: 'aviso',
  BLOQUEADO: 'erro', REJEITADO: 'erro', ERRO: 'erro',
}[props.status] || 'neutro'))
</script>

<template>
  <span class="badge" :class="tom">{{ status }}</span>
</template>

<style scoped>
.badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: .72rem; font-weight: 700; letter-spacing: .02em; }
.ok { color: #a7f3d0; background: rgba(16, 185, 129, .15); }
.aviso { color: #fde68a; background: rgba(245, 158, 11, .15); }
.erro { color: #fecaca; background: rgba(239, 68, 68, .15); }
.neutro { color: #cbd5e1; background: rgba(148, 163, 184, .15); }
</style>
