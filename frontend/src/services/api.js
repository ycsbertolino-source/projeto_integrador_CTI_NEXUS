import axios from 'axios'

export const TOKEN_KEY = 'cti_token'

const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8080').trim().replace(/\/+$/, '').replace(/\/api$/, '')

const api = axios.create({
  baseURL: BASE,
  headers: { 'Content-Type': 'application/json' },
  timeout: 120000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) config.headers.Authorization = 'Bearer ' + token
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const rotaDeLogin = String(error.config?.url || '').includes('/api/auth/login')
    if (error.response?.status === 401 && !rotaDeLogin) {
      localStorage.removeItem(TOKEN_KEY)
      if (window.location.pathname.startsWith('/app')) window.location.assign('/login')
    }
    return Promise.reject(error)
  }
)

export function mensagemDeErro(error, padrao = 'Não foi possível concluir a operação.') {
  if (!error?.response) {
    return 'Não foi possível conectar ao servidor. Verifique se o backend está ligado.'
  }
  const dados = error.response.data || {}
  const campos = dados.campos ? Object.values(dados.campos) : []
  if (campos.length) return campos.join(' ')
  return dados.erro || padrao
}

const corpo = (resposta) => resposta.data

export const dashboardService = {
  obter: (loteId) => api.get('/api/dashboard', { params: { loteId } }).then(corpo),
  lotes: () => api.get('/api/dashboard/lotes').then(corpo),
}

export default api
