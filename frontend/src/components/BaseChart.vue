<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { Chart, registerables } from 'chart.js'

Chart.register(...registerables)
Chart.defaults.color = '#94a3b8'
Chart.defaults.borderColor = 'rgba(148, 163, 184, 0.15)'

const props = defineProps({
  tipo: { type: String, default: 'bar' },
  rotulos: { type: Array, default: () => [] },
  valores: { type: Array, default: () => [] },
  titulo: { type: String, default: '' },
  horizontal: Boolean,
  moeda: Boolean,
})

const canvas = ref(null)
let grafico = null
const CORES = ['#3b82f6', '#ef4444', '#f59e0b', '#22c55e', '#a78bfa', '#94a3b8']

const formatar = (n) => props.moeda
  ? Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
  : Number(n).toLocaleString('pt-BR')

function rotuloQueCabe(texto, larguraGrafico) {
  const t = String(texto)
  return t.includes(' ') && t.length * 7 > larguraGrafico / 2 - 20 ? t.split(' ') : t
}

function desenhar() {
  grafico?.destroy()
  const rosca = props.tipo === 'doughnut'
  const eixoValor = props.horizontal ? 'x' : 'y'
  grafico = new Chart(canvas.value, {
    type: props.tipo,
    data: {
      labels: props.rotulos,
      datasets: [{
        label: props.titulo,
        data: props.valores,
        backgroundColor: rosca ? CORES : props.tipo === 'line' ? 'rgba(59, 130, 246, 0.18)' : '#3b82f6',
        borderColor: rosca ? '#111827' : '#3b82f6',
        borderRadius: props.tipo === 'bar' ? 6 : 0,
        fill: props.tipo === 'line',
        tension: 0.3,
      }],
    },
    options: {
      locale: 'pt-BR',
      indexAxis: props.horizontal ? 'y' : 'x',
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: rosca, position: 'bottom' },
        tooltip: { callbacks: { label: (c) => ` ${c.label}: ${formatar(c.parsed?.[eixoValor] ?? c.parsed)}` } },
      },
      scales: rosca ? {} : {
        [eixoValor]: { beginAtZero: true, ticks: { callback: (v) => formatar(v) } },
        ...(props.horizontal && {
          y: { ticks: { callback(v) { return rotuloQueCabe(this.getLabelForValue(v), this.chart.width) } } },
        }),
      },
    },
  })
}

onMounted(desenhar)
watch(() => [props.rotulos, props.valores], desenhar)
onBeforeUnmount(() => grafico?.destroy())
</script>

<template>
  <div class="chart-box">
    <canvas ref="canvas"></canvas>
  </div>
</template>

<style scoped>
.chart-box { position: relative; height: 260px; }
</style>
