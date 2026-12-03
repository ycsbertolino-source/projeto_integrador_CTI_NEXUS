

import { defineStore } from 'pinia' 		// Importa a função defineStore da Pinia para gerenciar o estado global
// A biblioteca SheetJS (xlsx) é grande, então só é baixada quando o usuário envia uma planilha.
// Depois de carregada, fica guardada nesta variável e é usada na leitura e no tratamento das datas.
let XLSX = null
import { useAuthStore } from '@/stores/authStore'
import api, { dashboardService, mensagemDeErro } from '@/services/api'

const HISTORY_KEY_PREFIX = 'cti_upload_history_'
const TAMANHO_MAXIMO_MB = 10 // Mesmo limite informado na tela de Upload

// Variações aceitas -> nome oficial (mesma lista do Padronizacao.java e do limpeza.py)
const SEGMENTOS = {
  ind: 'Indústria', industria: 'Indústria',
  com: 'Comércio', comercio: 'Comércio',
  serv: 'Serviços', servico: 'Serviços', servicos: 'Serviços',
  saude: 'Saúde',
  educacao: 'Educação',
  tec: 'Tecnologia', ti: 'Tecnologia', tecnologia: 'Tecnologia',
}

// "INDÚSTRIA" -> "industria", "IND." -> "ind"
function simplificar(texto) {
  return String(texto).normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export const useUploadStore = defineStore('upload', {

  // =====================================================
  // STATE
  // =====================================================
  state: () => ({
    arquivo: null,          // Armazena o objeto do arquivo selecionado pelo usuário
    dadosOriginais: [],     // Armazena os dados brutos convertidos diretamente do Excel
    dadosTratados: [],      // Armazena os dados após passarem por limpeza e validação
    erro: '',               // Armazena mensagens globais de erro (ex: formato inválido)
    dataUpload: null,       // Guarda a data e hora exatas em que o upload foi feito
    historico: [],          // Guarda o histórico de uploads por usuário
    enviando: false,        // true enquanto as linhas válidas vão para o backend
    resultadoEnvio: null,   // Resposta do POST /api/uploads/validadas (contagens + rejeitadas)
    erroEnvio: '',          // Mensagem de erro do envio ao backend
    validandoBackend: false, // true enquanto o POST /api/clientes/validar está em andamento
    clientesPreparados: null, // Lista devolvida pelo backend (validada e padronizada)
    errosBackend: [],       // Mensagens de erro devolvidas pelo backend
    historicoAtualId: null, // id do registro do histórico que está aberto no Relatório
    lotesServidor: [],      // Uploads salvos no banco (GET /api/dashboard/lotes), iguais em qualquer navegador
    carregandoLotes: false,
    erroLotes: ''
  }),


  // =====================================================
  // GETTERS
  // =====================================================
  getters: {

    totalLinhas: (state) => state.dadosTratados.length, 	// Retorna a quantidade total de linhas tratadas

    totalColunas: (state) => {
      if (!state.dadosTratados.length) return 0 // Se não houver dados, retorna 0 colunas
      return Object.keys(state.dadosTratados[0]).filter(coluna => coluna !== 'erros' && coluna !== 'numero_linha').length // Conta as colunas reais ignorando os metadados de controle
    },

    colunas: (state) => {
      if (!state.dadosTratados.length) return [] // Se não houver dados, retorna array vazio
      return Object.keys(state.dadosTratados[0]).filter(coluna => coluna !== 'erros' && coluna !== 'numero_linha') // Retorna os nomes das colunas reais da planilha
    },

    totalValidas: (state) => state.dadosTratados.filter(linha => linha.erros.length === 0).length, // Conta quantas linhas passaram sem nenhum erro
    totalComErro: (state) => state.dadosTratados.filter(linha => linha.erros.length > 0).length, // Conta quantas linhas possuem pelo menos um erro

    linhasComErro: (state) => state.dadosTratados.filter(linha => linha.erros.length > 0), // Retorna apenas as linhas que contêm erros
    linhasValidas: (state) => state.dadosTratados.filter(linha => linha.erros.length === 0)  // Retorna apenas as linhas totalmente válidas
    ,
    // Compatibilidade com nomes usados nas views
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

    // Número do lote no banco da planilha aberta (null se ela ainda não foi enviada para análise)
    loteAtual: (state) => state.historico.find((h) => h.id === state.historicoAtualId)?.loteId ?? null
  },


  // =====================================================
  // ACTIONS
  // =====================================================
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
      // O localStorage tem limite (~5 MB). Se estourar, descarta os uploads mais antigos
      // em vez de deixar o erro subir (antes isso aparecia como "Não foi possível ler a planilha").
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
      try { localStorage.removeItem(key) } catch (error) { /* ignora */ }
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
        loteId: null, // preenchido quando a planilha é enviada para análise e salva no banco
        dadosOriginais: JSON.parse(JSON.stringify(this.dadosOriginais || [])),
        dadosTratados: JSON.parse(JSON.stringify(this.dadosTratados || [])),
      }

      this.historico = [novoRegistro, ...this.historico].slice(0, 20)
      this.historicoAtualId = novoRegistro.id
      this.persistHistory()
      return novoRegistro
    },

    carregarHistorico(itemOuId) {
      // Aceita o registro do histórico ou só o id dele (a tela de Relatórios passa uma cópia resumida)
      const id = typeof itemOuId === 'object' && itemOuId !== null ? itemOuId.id : itemOuId
      const item = this.historico.find((h) => h.id === id) || itemOuId
      if (!item || typeof item !== 'object') return false

      const dadosTratados = Array.isArray(item.dadosTratados) ? item.dadosTratados : []
      const dadosOriginais = Array.isArray(item.dadosOriginais) ? item.dadosOriginais : dadosTratados

      this.historicoAtualId = item.id ?? null
      this.arquivo = { name: item.name || 'Planilha' }
      this.dadosOriginais = JSON.parse(JSON.stringify(dadosOriginais))
      // No JSON as datas viram texto; volta para Date (Dashboard e Estatísticas usam getFullYear)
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

    // Etapa da aula: Pinia valida -> Axios envia JSON -> Spring Boot (DTO + Service) valida de novo
    // -> devolve a lista preparada. Sem banco e sem Python. (POST /api/clientes/validar)
    async validarNoBackend() {
      this.errosBackend = []
      this.clientesPreparados = null

      const validas = this.linhasValidas // só o que passou na validação do Pinia
      if (!validas.length) {
        this.errosBackend = ['Não há linhas válidas para enviar.']
        return false
      }

      // Date -> "aaaa-mm-dd" (formato que o LocalDate do DTO entende)
      const dataIso = (d) => {
        const data = d ? new Date(d) : null
        if (!data || Number.isNaN(data.getTime())) return null
        return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
      }
      const texto = (valor) => (valor === null || valor === undefined ? '' : String(valor).trim())

      // Mesmos nomes de campo do ClienteDTO.java
      const clientes = validas.map((linha) => ({
        codigoCliente: texto(linha.codigo_cliente),
        nomeCliente: texto(linha.nome_cliente),
        consultor: texto(linha.consultor),
        segmento: texto(linha.segmento),
        nivelCliente: texto(linha.nivel_cliente),
        faturamentoAnual: linha.faturamento_anual_num ?? null, // número puro (Double no Java)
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
          // "[0].nomeCliente" -> "Linha 2 · nomeCliente: O nome do cliente é obrigatório"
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

    // Busca no banco a lista de uploads já processados (aparece em qualquer navegador).
    async carregarLotes() {
      this.carregandoLotes = true
      this.erroLotes = ''
      try {
        const data = await dashboardService.lotes() // os 20 envios mais recentes
        this.lotesServidor = Array.isArray(data) ? data : []
      } catch (error) {
        this.lotesServidor = []
        this.erroLotes = mensagemDeErro(error, 'Não foi possível carregar os relatórios salvos.')
      } finally {
        this.carregandoLotes = false
      }
    },

    // Etapa de Ciência de Dados: envia as linhas válidas a /api/uploads/validadas,
    // que valida de novo, repassa ao serviço Python e grava o lote no banco.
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
        // Usa o número puro (o texto "R$ 1.850,00" é só para exibir)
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
          descartadas: this.totalComErro, // linhas que o front já barrou
          linhas,
        })
        this.resultadoEnvio = data
        // Liga o registro do histórico ao lote do banco (a tela Relatórios usa isso para abrir o detalhe)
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
      this.erro = '' // Reseta a mensagem de erro global
      this.resultadoEnvio = null // Nova planilha: esquece o envio anterior
      this.historicoAtualId = null
      this.erroEnvio = ''
      this.clientesPreparados = null
      this.errosBackend = []
      this.arquivo = file // Salva a referência do arquivo no estado
      this.dataUpload = new Date() // Registra a data e hora atual do upload
      this.dadosOriginais = [] // Limpa os dados brutos anteriores
      this.dadosTratados = [] // Limpa os dados tratados anteriores

      if (!file) return // Interrompe a execução se nenhum arquivo foi passado

      const extensao = file.name.split('.').pop()?.toLowerCase() // Extrai e converte a extensão do arquivo para minúsculas

      if (!['xlsx', 'xls', 'csv'].includes(extensao)) {
        this.erro = 'Formato inválido. Use XLSX, XLS ou CSV.' // Valida se a extensão é permitida
        return
      }

      if (file.size > TAMANHO_MAXIMO_MB * 1024 * 1024) {
        this.erro = `O arquivo passa do limite de ${TAMANHO_MAXIMO_MB} MB.`
        return
      }

      try {
        XLSX ??= await import('xlsx') // Baixa a biblioteca de planilhas na primeira vez que for usada
        const buffer = await file.arrayBuffer() // Converte o arquivo carregado em um buffer binário ArrayBuffer

        // CSV: lê como texto UTF-8 (senão "Indústria" vira "IndÃºstria" e "R$ 1.850,00" vira "R$Â 1.850,00")
        // e com raw: true (senão "05/03/2021" é lido como mês/dia e vira 3 de maio).
        const workbook = extensao === 'csv'
          ? XLSX.read(new TextDecoder('utf-8').decode(buffer).replace(/^﻿/, ''), { type: 'string', raw: true })
          : XLSX.read(buffer, { type: 'array' }) // Lê o arquivo binário usando a biblioteca SheetJS

        const nomeAba = workbook.SheetNames[0] // Identifica o nome da primeira aba da planilha
        const worksheet = workbook.Sheets[nomeAba] // Obtém os dados da primeira aba

        this.dadosOriginais = XLSX.utils.sheet_to_json(worksheet, { defval: '' }) // Converte a aba do Excel em um array de objetos JSON (células vazias viram string vazia)

        if (!this.dadosOriginais.length) {
          this.erro = 'A planilha está vazia.' // Valida se o arquivo JSON gerado está vazio
          return
        }

        this.tratarDados() // Chama o método responsável por higienizar e validar as linhas
        this.registrarUploadHistorico(file.name)
      } catch (error) {
        console.error(error) // Exibe o erro técnico no console para debug
        this.erro = 'Não foi possível ler a planilha.' // Define mensagem amigável caso ocorra falha de leitura
      }
    },


    tratarDados() {
      const codigosEncontrados = new Set() // Cria um Set temporário para rastrear códigos duplicados

      this.dadosTratados = this.dadosOriginais.map((linha, indice) => {
        const novaLinha = {} // Cria um novo objeto higienizado para a linha atual
        const erros = [] // Cria um array para armazenar os erros encontrados nesta linha
        const numeroLinha = indice + 2 // Calcula o número real da linha no Excel (Linha 1 = cabeçalho)

        // 1. REMOVE ESPAÇOS EM BRANCO
        for (const [chave, valor] of Object.entries(linha)) {
          novaLinha[chave] = typeof valor === 'string' ? valor.trim() : valor // Aplica trim se for texto, senão mantém o valor original
        }

        // 2. CÓDIGO DO CLIENTE
        if (novaLinha.codigo_cliente !== '' && novaLinha.codigo_cliente != null) {
          novaLinha.codigo_cliente = String(novaLinha.codigo_cliente).trim().toUpperCase() // Padroniza o código para maiúsculas e remove espaços
        }

        if (!novaLinha.codigo_cliente) {
          erros.push('codigo_cliente está em branco.') // Valida se o código está vazio
        } else {
          const padrao = /^CTI\d{3}$/ // Expressão regular exigindo o formato CTI seguido de 3 dígitos (ex: CTI001)
          if (!padrao.test(novaLinha.codigo_cliente)) {
            erros.push('codigo_cliente inválido. Use CTI001, CTI002...') // Valida se o formato do código está correto
          }

          if (codigosEncontrados.has(novaLinha.codigo_cliente)) {
            erros.push(`codigo_cliente duplicado: ${novaLinha.codigo_cliente}.`) // Valida se o código já apareceu antes na planilha
          } else {
            codigosEncontrados.add(novaLinha.codigo_cliente) // Adiciona o código ao Set para checagem de duplicidade futura
          }
        }

        // 3. NOME DO CLIENTE
        if (!novaLinha.nome_cliente || String(novaLinha.nome_cliente).trim() === '') {
          erros.push('nome_cliente está em branco.') // Valida se o nome do cliente foi preenchido
        }

        // 4. CONSULTOR
        if (!novaLinha.consultor || String(novaLinha.consultor).trim() === '') {
          erros.push('consultor está em branco.') // Valida se o consultor foi preenchido
        }

        // 5. SEGMENTO
        if (!novaLinha.segmento || String(novaLinha.segmento).trim() === '') {
          erros.push('segmento está em branco.') // Valida se o segmento foi preenchido
        } else {
          const chave = simplificar(novaLinha.segmento)
          if (Object.hasOwn(SEGMENTOS, chave)) {
            novaLinha.segmento = SEGMENTOS[chave] // Usa o nome oficial
          } else {
            erros.push(`segmento não reconhecido: ${novaLinha.segmento}. Use Indústria, Comércio, Serviços, Saúde, Educação ou Tecnologia.`)
          }
        }

        // 6. NÍVEL DO CLIENTE
        if (novaLinha.nivel_cliente !== '' && novaLinha.nivel_cliente != null) {
          novaLinha.nivel_cliente = String(novaLinha.nivel_cliente).trim().toUpperCase() // Padroniza nível para maiúsculas
        }

        if (!novaLinha.nivel_cliente) {
          erros.push('nivel_cliente está em branco.') // Valida se o nível foi preenchido
        } else if (!['A', 'B', 'C'].includes(novaLinha.nivel_cliente)) {
          erros.push(`nivel_cliente inválido: ${novaLinha.nivel_cliente}. Permitido somente A, B ou C.`) // Valida se o nível é estritamente A, B ou C
        }

        // 7. FATURAMENTO ANUAL
        if (novaLinha.faturamento_anual === '' || novaLinha.faturamento_anual === null || novaLinha.faturamento_anual === undefined) {
          erros.push('faturamento_anual está em branco.') // Valida se o faturamento foi preenchido
        } else {
          let valor = novaLinha.faturamento_anual
          if (typeof valor === 'string') {
            // Mesma regra do backend: aceita 1850000 · 1850000.50 · 1.850.000,50 · R$ 1.850.000,50
            valor = valor.replace('R$', '').replace(/[^\d,.-]/g, '') // descarta espaços e símbolos
            if (valor.includes(',')) valor = valor.replace(/\./g, '').replace(',', '.') // formato brasileiro
            else if (valor.indexOf('.') !== valor.lastIndexOf('.')) valor = valor.replace(/\./g, '') // 1.850.000
            if (valor === '') valor = 'x' // só símbolos: força "inválido"
          }
          const numero = Number(valor)
          if (isNaN(numero)) {
            erros.push('faturamento_anual inválido.') // Valida se a conversão gerou um número válido
            novaLinha.faturamento_anual_num = null
          } else if (numero <= 0) {
            erros.push('faturamento_anual deve ser maior que zero.') // Mesma regra do @Positive do backend
            novaLinha.faturamento_anual_num = null
          } else {
            // preserve numeric value for aggregations and keep a formatted display string
            novaLinha.faturamento_anual_num = numero
            novaLinha.faturamento_anual = numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) // Formata o número de volta para o padrão monetário BRL (R$)
          }
        }

        // 8. SERVIÇOS CONTRATADOS
        if (!novaLinha.servicos_contratados || String(novaLinha.servicos_contratados).trim() === '') {
          erros.push('servicos_contratados está em branco.') // Valida se os serviços foram preenchidos
        }

        // 9. DATA DE CONTRATAÇÃO
        if (!novaLinha.data_contratacao) {
          erros.push('data_contratacao está em branco.') // Valida se a data foi preenchida
        } else {
          const valorData = novaLinha.data_contratacao
          if (typeof valorData === 'number') {
            const data = XLSX.SSF.parse_date_code(valorData) // Converte o número serial interno do Excel em objeto de data estruturado
            if (data && data.y >= 1990) {
              const dia = String(data.d).padStart(2, '0') // Garante 2 dígitos para o dia
              const mes = String(data.m).padStart(2, '0') // Garante 2 dígitos para o mês
              novaLinha.data_contratacao = `${dia}/${mes}/${data.y}` // Formata para o padrão DD/MM/AAAA
              // also preserve a Date object for aggregations
              novaLinha.data_contratacao_date = new Date(data.y, data.m - 1, data.d)
            } else {
              erros.push('data_contratacao inválida. Use uma data a partir de 1990.') // Conversão falhou ou data antiga
              novaLinha.data_contratacao_date = null
            }
          } else {
            // Mesma regra do backend: DD/MM/AAAA (ou D/M/AAAA) ou AAAA-MM-DD, a partir de 1990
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

        // 10. CIDADE: campo opcional (pode vir vazio)

        // 11. UF: opcional, mas se vier preenchida precisa ter 2 letras (mesma regra do DTO)
        if (typeof novaLinha.uf === 'string') {
          novaLinha.uf = novaLinha.uf.trim().toUpperCase() // Padroniza UF para maiúsculas
        }

        if (novaLinha.uf && !/^[A-Z]{2}$/.test(novaLinha.uf)) {
          erros.push('uf inválida. Use 2 letras, ex: SP.') // Valida se a UF possui exatamente 2 letras
        }

        // RESULTADO DA LINHA
        novaLinha.numero_linha = numeroLinha // Atribui o número da linha física do Excel
        novaLinha.erros = erros // Atribui a lista de erros acumulados desta linha

        return novaLinha // Retorna o objeto tratado para o array de dados tratados
      })
    },


    limpar() {
      this.arquivo = null // Reseta o arquivo carregado
      this.dadosOriginais = [] // Limpa os dados brutos
      this.dadosTratados = [] // Limpa os dados tratados
      this.erro = '' // Limpa mensagens de erro
      this.dataUpload = null // Reseta a data e hora do upload
      this.resultadoEnvio = null // Limpa o resultado do envio ao backend
      this.erroEnvio = ''
      this.clientesPreparados = null
      this.errosBackend = []
      this.historicoAtualId = null
    }
  }
})