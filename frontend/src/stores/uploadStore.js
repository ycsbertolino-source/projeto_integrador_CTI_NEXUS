

import { defineStore } from 'pinia'
let XLSX = null
import { useAuthStore } from '@/stores/authStore'
import api, { dashboardService, mensagemDeErro } from '@/services/api'

const HISTORY_KEY_PREFIX = 'cti_upload_history_'
const TAMANHO_MAXIMO_MB = 10

const SEGMENTOS = {
  ind: 'Indústria', industria: 'Indústria',
  com: 'Comércio', comercio: 'Comércio',
  serv: 'Serviços', servico: 'Serviços', servicos: 'Serviços',
  saude: 'Saúde',
  educacao: 'Educação',
  tec: 'Tecnologia', ti: 'Tecnologia', tecnologia: 'Tecnologia',
}

function simplificar(texto) {
  return String(texto).normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export const useUploadStore = defineStore('upload', {
  state: () => ({
    arquivo: null,
    dadosOriginais: [],
    dadosTratados: [],
    erro: '',
    dataUpload: null,
    historico: [],
    enviando: false,
    resultadoEnvio: null,
    erroEnvio: '',
    validandoBackend: false,
    clientesPreparados: null,
    errosBackend: [],
    historicoAtualId: null,
    lotesServidor: [],
    carregandoLotes: false,
    erroLotes: ''
  }),


  getters: {

    totalLinhas: (state) => state.dadosTratados.length,

    totalColunas: (state) => {
      if (!state.dadosTratados.length) return 0
      return Object.keys(state.dadosTratados[0]).filter(coluna => coluna !== 'erros' && coluna !== 'numero_linha').length
    },

    colunas: (state) => {
      if (!state.dadosTratados.length) return []
      return Object.keys(state.dadosTratados[0]).filter(coluna => coluna !== 'erros' && coluna !== 'numero_linha')
    },

    totalValidas: (state) => state.dadosTratados.filter(linha => linha.erros.length === 0).length,
    totalComErro: (state) => state.dadosTratados.filter(linha => linha.erros.length > 0).length,

    linhasComErro: (state) => state.dadosTratados.filter(linha => linha.erros.length > 0),
    linhasValidas: (state) => state.dadosTratados.filter(linha => linha.erros.length === 0)
    ,
    nomeArquivo: (state) => (state.arquivo ? (state.arquivo.name || state.arquivo) : ''),
    processado: (state) => state.dadosTratados && state.dadosTratados.length > 0,
    totalRegistros: (state) => state.dadosTratados.length,
    totalValidos: (state) => state.dadosTratados.filter(l => l.erros.length === 0).length,
    percentualValido: (state) => {
      const total = state.dadosTratados.length
      if (!total) return 0
      const validos = state.dadosTratados.filter(l => l.erros.length === 0).length
      return Math.round((validos / total) * 100)
    },
    errosPorTipo: (state) => {
      const mapa = new Map()
      for (const linha of state.dadosTratados) {
        for (const e of (linha.erros || [])) {
          mapa.set(e, (mapa.get(e) || 0) + 1)
        }
      }
      return Array.from(mapa.keys())
    },
    resumoRelatorio: (state) => {
      const total = state.dadosTratados.length
      const validos = state.dadosTratados.filter(l => l.erros.length === 0).length
      const comErro = total - validos
      return [
        { validacao: 'Válidos', quantidade: validos },
        { validacao: 'Com erro', quantidade: comErro }
      ]
    },
    erros: (state) => {
      const out = []
      for (const linha of state.dadosTratados) {
        if (!linha.erros || linha.erros.length === 0) continue
        for (const e of linha.erros) {
          const campo = String(e).split(' ')[0] || 'campo'
          out.push({ linha: linha.numero_linha || null, campo, tipo: campo, descricao: e })
        }
      }
      return out
    },

    loteAtual: (state) => state.historico.find((h) => h.id === state.historicoAtualId)?.loteId ?? null
  },


  actions: {

    getCurrentUserHistoryKey() {
      const authStore = useAuthStore()
      const user = authStore?.user
      const value = user?.id ?? user?.email ?? 'guest'
      return `${HISTORY_KEY_PREFIX}${String(value)}`
    },

    syncUserHistory() {
      if (typeof window === 'undefined') {
        this.historico = []
        return this.historico
      }

      try {
        const key = this.getCurrentUserHistoryKey()
        const raw = localStorage.getItem(key)
        const parsed = raw ? JSON.parse(raw) : []
        this.historico = Array.isArray(parsed) ? parsed : []
      } catch (error) {
        console.error('Erro ao carregar histórico do usuário:', error)
        this.historico = []
      }

      return this.historico
    },

    persistHistory() {
      if (typeof window === 'undefined') return

      const key = this.getCurrentUserHistoryKey()
      let lista = this.historico
      while (lista.length) {
        try {
          localStorage.setItem(key, JSON.stringify(lista))
          if (lista.length !== this.historico.length) this.historico = lista
          return
        } catch (error) {
          lista = lista.slice(0, -1)
        }
      }
      try { localStorage.removeItem(key) } catch (error) {}
      console.warn('Histórico grande demais para o navegador; ele não foi salvo.')
    },

    registrarUploadHistorico(nomeArquivo = this.arquivo?.name || 'Planilha') {
      const total = this.dadosTratados.length
      const validos = this.dadosTratados.filter((linha) => (linha.erros || []).length === 0).length
      const invalidos = total - validos

      const novoRegistro = {
        id: Date.now() + Math.random(),
        name: nomeArquivo,
        uploadedAt: this.dataUpload || new Date().toISOString(),
        total,
        valid: validos,
        invalid: invalidos,
        createdAt: new Date().toISOString(),
        loteId: null,
        dadosOriginais: JSON.parse(JSON.stringify(this.dadosOriginais || [])),
        dadosTratados: JSON.parse(JSON.stringify(this.dadosTratados || [])),
      }

      this.historico = [novoRegistro, ...this.historico].slice(0, 20)
      this.historicoAtualId = novoRegistro.id
      this.persistHistory()
      return novoRegistro
    },

    carregarHistorico(itemOuId) {
      const id = typeof itemOuId === 'object' && itemOuId !== null ? itemOuId.id : itemOuId
      const item = this.historico.find((h) => h.id === id) || itemOuId
      if (!item || typeof item !== 'object') return false

      const dadosTratados = Array.isArray(item.dadosTratados) ? item.dadosTratados : []
      const dadosOriginais = Array.isArray(item.dadosOriginais) ? item.dadosOriginais : dadosTratados

      this.historicoAtualId = item.id ?? null
      this.arquivo = { name: item.name || 'Planilha' }
      this.dadosOriginais = JSON.parse(JSON.stringify(dadosOriginais))
      this.dadosTratados = JSON.parse(JSON.stringify(dadosTratados)).map((linha) => ({
        ...linha,
        erros: Array.isArray(linha.erros) ? linha.erros : [],
        data_contratacao_date: linha.data_contratacao_date ? new Date(linha.data_contratacao_date) : null,
      }))
      this.dataUpload = item.uploadedAt || item.createdAt || new Date().toISOString()
      this.erro = ''
      this.resultadoEnvio = null
      this.erroEnvio = ''
      this.clientesPreparados = null
      this.errosBackend = []

      return true
    },

    async validarNoBackend() {
      this.errosBackend = []
      this.clientesPreparados = null

      const validas = this.linhasValidas
      if (!validas.length) {
        this.errosBackend = ['Não há linhas válidas para enviar.']
        return false
      }

      const dataIso = (d) => {
        const data = d ? new Date(d) : null
        if (!data || Number.isNaN(data.getTime())) return null
        return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
      }
      const texto = (valor) => (valor === null || valor === undefined ? '' : String(valor).trim())

      const clientes = validas.map((linha) => ({
        codigoCliente: texto(linha.codigo_cliente),
        nomeCliente: texto(linha.nome_cliente),
        consultor: texto(linha.consultor),
        segmento: texto(linha.segmento),
        nivelCliente: texto(linha.nivel_cliente),
        faturamentoAnual: linha.faturamento_anual_num ?? null,
        servicosContratados: texto(linha.servicos_contratados),
        dataContratacao: dataIso(linha.data_contratacao_date),
        cidade: texto(linha.cidade),
        uf: texto(linha.uf),
      }))

      this.validandoBackend = true
      try {
        const { data } = await api.post('/api/clientes/validar', clientes)
        this.clientesPreparados = data
        return true
      } catch (error) {
        const dados = error.response?.data
        if (dados?.campos) {
          this.errosBackend = Object.entries(dados.campos).map(([campo, mensagem]) => {
            const m = campo.match(/^\[(\d+)\]\.?(.*)$/)
            if (!m) return `${campo}: ${mensagem}`
            const linhaPlanilha = validas[Number(m[1])]?.numero_linha ?? Number(m[1]) + 1
            return `Linha ${linhaPlanilha} · ${m[2]}: ${mensagem}`
          })
        } else {
          this.errosBackend = [dados?.erro || mensagemDeErro(error, 'Não foi possível validar no backend.')]
        }
        return false
      } finally {
        this.validandoBackend = false
      }
    },

    async carregarLotes() {
      this.carregandoLotes = true
      this.erroLotes = ''
      try {
        const data = await dashboardService.lotes()
        this.lotesServidor = Array.isArray(data) ? data : []
      } catch (error) {
        this.lotesServidor = []
        this.erroLotes = mensagemDeErro(error, 'Não foi possível carregar os relatórios salvos.')
      } finally {
        this.carregandoLotes = false
      }
    },

    async enviarValidadas() {
      this.erroEnvio = ''
      this.resultadoEnvio = null

      const texto = (valor) => (valor === null || valor === undefined ? '' : String(valor))
      const linhas = this.linhasValidas.map((linha) => ({
        numeroLinha: linha.numero_linha,
        codigoCliente: texto(linha.codigo_cliente),
        nomeCliente: texto(linha.nome_cliente),
        consultor: texto(linha.consultor),
        segmento: texto(linha.segmento),
        nivelCliente: texto(linha.nivel_cliente),
        faturamentoAnual: texto(linha.faturamento_anual_num ?? linha.faturamento_anual),
        servicosContratados: texto(linha.servicos_contratados),
        dataContratacao: texto(linha.data_contratacao),
        cidade: texto(linha.cidade),
        uf: texto(linha.uf),
      }))

      if (!linhas.length) {
        this.erroEnvio = 'Não há linhas válidas para enviar.'
        return false
      }

      this.enviando = true
      try {
        const { data } = await api.post('/api/uploads/validadas', {
          arquivoNome: this.arquivo?.name || 'planilha',
          descartadas: this.totalComErro,
          linhas,
        })
        this.resultadoEnvio = data
        const registro = this.historico.find((h) => h.id === this.historicoAtualId)
        if (registro && data?.loteId != null) {
          registro.loteId = data.loteId
          this.persistHistory()
        }
        return true
      } catch (error) {
        this.erroEnvio = mensagemDeErro(error, 'Não foi possível enviar a planilha.')
        return false
      } finally {
        this.enviando = false
      }
    },

    async lerArquivo(file) {
      this.erro = ''
      this.resultadoEnvio = null
      this.historicoAtualId = null
      this.erroEnvio = ''
      this.clientesPreparados = null
      this.errosBackend = []
      this.arquivo = file
      this.dataUpload = new Date()
      this.dadosOriginais = []
      this.dadosTratados = []

      if (!file) return

      const extensao = file.name.split('.').pop()?.toLowerCase()

      if (!['xlsx', 'xls', 'csv'].includes(extensao)) {
        this.erro = 'Formato inválido. Use XLSX, XLS ou CSV.'
        return
      }

      if (file.size > TAMANHO_MAXIMO_MB * 1024 * 1024) {
        this.erro = `O arquivo passa do limite de ${TAMANHO_MAXIMO_MB} MB.`
        return
      }

      try {
        XLSX ??= await import('xlsx')
        const buffer = await file.arrayBuffer()

        const workbook = extensao === 'csv'
          ? XLSX.read(new TextDecoder('utf-8').decode(buffer).replace(/^﻿/, ''), { type: 'string', raw: true })
          : XLSX.read(buffer, { type: 'array' })

        const nomeAba = workbook.SheetNames[0]
        const worksheet = workbook.Sheets[nomeAba]

        this.dadosOriginais = XLSX.utils.sheet_to_json(worksheet, { defval: '' })

        if (!this.dadosOriginais.length) {
          this.erro = 'A planilha está vazia.'
          return
        }

        this.tratarDados()
        this.registrarUploadHistorico(file.name)
      } catch (error) {
        console.error(error)
        this.erro = 'Não foi possível ler a planilha.'
      }
    },


    tratarDados() {
      const codigosEncontrados = new Set()

      this.dadosTratados = this.dadosOriginais.map((linha, indice) => {
        const novaLinha = {}
        const erros = []
        const numeroLinha = indice + 2

        for (const [chave, valor] of Object.entries(linha)) {
          novaLinha[chave] = typeof valor === 'string' ? valor.trim() : valor
        }

        if (novaLinha.codigo_cliente !== '' && novaLinha.codigo_cliente != null) {
          novaLinha.codigo_cliente = String(novaLinha.codigo_cliente).trim().toUpperCase()
        }

        if (!novaLinha.codigo_cliente) {
          erros.push('codigo_cliente está em branco.')
        } else {
          const padrao = /^CTI\d{3}$/
          if (!padrao.test(novaLinha.codigo_cliente)) {
            erros.push('codigo_cliente inválido. Use CTI001, CTI002...')
          }

          if (codigosEncontrados.has(novaLinha.codigo_cliente)) {
            erros.push(`codigo_cliente duplicado: ${novaLinha.codigo_cliente}.`)
          } else {
            codigosEncontrados.add(novaLinha.codigo_cliente)
          }
        }

        if (!novaLinha.nome_cliente || String(novaLinha.nome_cliente).trim() === '') {
          erros.push('nome_cliente está em branco.')
        }

        if (!novaLinha.consultor || String(novaLinha.consultor).trim() === '') {
          erros.push('consultor está em branco.')
        }

        if (!novaLinha.segmento || String(novaLinha.segmento).trim() === '') {
          erros.push('segmento está em branco.')
        } else {
          const chave = simplificar(novaLinha.segmento)
          if (Object.hasOwn(SEGMENTOS, chave)) {
            novaLinha.segmento = SEGMENTOS[chave]
          } else {
            erros.push(`segmento não reconhecido: ${novaLinha.segmento}. Use Indústria, Comércio, Serviços, Saúde, Educação ou Tecnologia.`)
          }
        }

        if (novaLinha.nivel_cliente !== '' && novaLinha.nivel_cliente != null) {
          novaLinha.nivel_cliente = String(novaLinha.nivel_cliente).trim().toUpperCase()
        }

        if (!novaLinha.nivel_cliente) {
          erros.push('nivel_cliente está em branco.')
        } else if (!['A', 'B', 'C'].includes(novaLinha.nivel_cliente)) {
          erros.push(`nivel_cliente inválido: ${novaLinha.nivel_cliente}. Permitido somente A, B ou C.`)
        }

        if (novaLinha.faturamento_anual === '' || novaLinha.faturamento_anual === null || novaLinha.faturamento_anual === undefined) {
          erros.push('faturamento_anual está em branco.')
        } else {
          let valor = novaLinha.faturamento_anual
          if (typeof valor === 'string') {
            valor = valor.replace('R$', '').replace(/[^\d,.-]/g, '')
            if (valor.includes(',')) valor = valor.replace(/\./g, '').replace(',', '.')
            else if (valor.indexOf('.') !== valor.lastIndexOf('.')) valor = valor.replace(/\./g, '')
            if (valor === '') valor = 'x'
          }
          const numero = Number(valor)
          if (isNaN(numero)) {
            erros.push('faturamento_anual inválido.')
            novaLinha.faturamento_anual_num = null
          } else if (numero <= 0) {
            erros.push('faturamento_anual deve ser maior que zero.')
            novaLinha.faturamento_anual_num = null
          } else {
            novaLinha.faturamento_anual_num = numero
            novaLinha.faturamento_anual = numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
          }
        }

        if (!novaLinha.servicos_contratados || String(novaLinha.servicos_contratados).trim() === '') {
          erros.push('servicos_contratados está em branco.')
        }

        if (!novaLinha.data_contratacao) {
          erros.push('data_contratacao está em branco.')
        } else {
          const valorData = novaLinha.data_contratacao
          if (typeof valorData === 'number') {
            const data = XLSX.SSF.parse_date_code(valorData)
            if (data && data.y >= 1990) {
              const dia = String(data.d).padStart(2, '0')
              const mes = String(data.m).padStart(2, '0')
              novaLinha.data_contratacao = `${dia}/${mes}/${data.y}`
              novaLinha.data_contratacao_date = new Date(data.y, data.m - 1, data.d)
            } else {
              erros.push('data_contratacao inválida. Use uma data a partir de 1990.')
              novaLinha.data_contratacao_date = null
            }
          } else {
            const texto = String(valorData).trim()
            let d, m, y
            let partes = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
            if (partes) [, d, m, y] = partes.map(Number)
            else if ((partes = texto.match(/^(\d{4})-(\d{2})-(\d{2})$/))) [, y, m, d] = partes.map(Number)

            const data = partes ? new Date(y, m - 1, d) : null
            const existe = data && data.getFullYear() === y && data.getMonth() === m - 1 && data.getDate() === d
            if (!existe || y < 1990) {
              erros.push(`data_contratacao inválida: ${texto}. Use DD/MM/AAAA.`)
              novaLinha.data_contratacao_date = null
            } else {
              novaLinha.data_contratacao_date = data
            }
          }
        }

        if (typeof novaLinha.uf === 'string') {
          novaLinha.uf = novaLinha.uf.trim().toUpperCase()
        }

        if (novaLinha.uf && !/^[A-Z]{2}$/.test(novaLinha.uf)) {
          erros.push('uf inválida. Use 2 letras, ex: SP.')
        }

        novaLinha.numero_linha = numeroLinha
        novaLinha.erros = erros

        return novaLinha
      })
    },


    limpar() {
      this.arquivo = null
      this.dadosOriginais = []
      this.dadosTratados = []
      this.erro = ''
      this.dataUpload = null
      this.resultadoEnvio = null
      this.erroEnvio = ''
      this.clientesPreparados = null
      this.errosBackend = []
      this.historicoAtualId = null
    }
  }
})