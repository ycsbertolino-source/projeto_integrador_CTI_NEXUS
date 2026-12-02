// Testes da validação da planilha (rodam com: npm test)
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useUploadStore } from './uploadStore'

const valida = {
  codigo_cliente: 'CTI001', nome_cliente: 'Alpha', consultor: 'Ana Souza', segmento: 'Indústria',
  nivel_cliente: 'A', faturamento_anual: 'R$ 1.850,00', servicos_contratados: 'CRM',
  data_contratacao: '15/01/2025', cidade: 'Campinas', uf: 'SP',
}

describe('uploadStore', () => {
  let store
  beforeEach(() => {
    setActivePinia(createPinia())
    store = useUploadStore()
  })

  // Mesmo caminho de lerArquivo: as linhas lidas vão para dadosOriginais e passam por tratarDados()
  const carregar = (linhas) => {
    store.dadosOriginais = linhas
    store.tratarDados()
  }

  const errosDe = (linha) => {
    carregar([linha])
    return store.dadosTratados[0].erros
  }

  it('aceita uma linha correta e padroniza os valores', () => {
    carregar([{ ...valida, codigo_cliente: 'cti001', segmento: 'IND.', nivel_cliente: 'b', uf: 'sp' }])
    const linha = store.dadosTratados[0]
    expect(linha.erros).toEqual([])
    expect(linha).toMatchObject({ codigo_cliente: 'CTI001', segmento: 'Indústria', nivel_cliente: 'B', uf: 'SP', faturamento_anual_num: 1850 })
  })

  it.each([
    ['TI', 'Tecnologia'], ['saude', 'Saúde'], ['COMERCIO', 'Comércio'], ['serv', 'Serviços'],
  ])('reconhece o segmento %s', (entrada, oficial) => {
    carregar([{ ...valida, segmento: entrada }])
    expect(store.dadosTratados[0].segmento).toBe(oficial)
  })

  it.each([
    ['segmento desconhecido', { segmento: 'Agro' }, 'segmento não reconhecido'],
    ['código fora do padrão', { codigo_cliente: 'ABC01' }, 'codigo_cliente inválido'],
    ['nível inválido', { nivel_cliente: 'D' }, 'nivel_cliente inválido'],
    ['faturamento zero', { faturamento_anual: '0' }, 'maior que zero'],
    ['data inexistente', { data_contratacao: '31/02/2025' }, 'data_contratacao inválida'],
    ['data antes de 1990', { data_contratacao: '01/01/1989' }, 'data_contratacao inválida'],
    ['UF com 3 letras', { uf: 'SPO' }, 'uf inválida'],
  ])('recusa %s', (_, mudanca, mensagem) => {
    expect(errosDe({ ...valida, ...mudanca }).join(' ')).toContain(mensagem)
  })

  it('marca o código repetido na segunda linha', () => {
    carregar([valida, { ...valida, nome_cliente: 'Outro' }])
    expect(store.totalValidas).toBe(1)
    expect(store.dadosTratados[1].erros.join(' ')).toContain('duplicado')
  })

  it('recusa arquivo maior que 10 MB sem ler o conteúdo', async () => {
    await store.lerArquivo({ name: 'grande.csv', size: 10 * 1024 * 1024 + 1 })
    expect(store.erro).toBe('O arquivo passa do limite de 10 MB.')
    expect(store.dadosTratados).toEqual([])
  })

  it('recusa formato que não é planilha', async () => {
    await store.lerArquivo({ name: 'documento.pdf', size: 10 })
    expect(store.erro).toBe('Formato inválido. Use XLSX, XLS ou CSV.')
  })
})
