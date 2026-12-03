<script setup>
import { ref, computed, onMounted } from 'vue'
import { useAuthStore } from '@/stores/authStore'

const authStore = useAuthStore()
const search = ref('')
const status = ref('Todos')
const message = ref({ type: '', text: '' })

onMounted(async () => {
  const result = await authStore.loadUsers()
  if (!result.ok) message.value = { type: 'error', text: result.message }
})

const users = computed(() => authStore.users.map((user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role === 'admin' ? 'Administrador' : 'Usuário',
  status: user.status || 'Pendente',
  createdAt: user.criadoEm ? new Date(user.criadoEm).toLocaleString('pt-BR') : '—',
  isSelf: user.id === authStore.user?.id,
})))

const filteredUsers = computed(() =>
  users.value.filter((user) =>
    (status.value === 'Todos' || user.status === status.value) &&
    `${user.name} ${user.email}`.toLowerCase().includes(search.value.toLowerCase())
  )
)

async function mudarStatus(user, novoStatus) {
  const acao = novoStatus === 'Ativo' ? 'aprovar' : 'bloquear'
  if (!window.confirm(`Deseja ${acao} ${user.name}?`)) return

  const result = await authStore.alterarStatus(user.id, novoStatus)
  message.value = result.ok
    ? { type: 'success', text: `${user.name} agora está ${novoStatus.toLowerCase()}.` }
    : { type: 'error', text: result.message }
}

// ---- Editar nome, e-mail e função ----
const editando = ref(null) // { id, name, email, role, isSelf } enquanto o formulário está aberto
const salvandoEdicao = ref(false)

function abrirEdicao(user) {
  const original = authStore.getUserById(user.id)
  editando.value = { id: user.id, name: original.name, email: original.email, role: original.role, isSelf: user.isSelf }
  message.value = { type: '', text: '' }
}

async function salvarEdicao() {
  const dados = editando.value
  if (!dados.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email.trim())) {
    message.value = { type: 'error', text: 'Informe o nome e um e-mail válido.' }
    return
  }
  salvandoEdicao.value = true
  const result = await authStore.editarUsuario(dados.id, dados)
  salvandoEdicao.value = false
  if (result.ok) editando.value = null
  message.value = result.ok
    ? { type: 'success', text: `Dados de ${result.user.name} atualizados.` }
    : { type: 'error', text: result.message }
}

// Para quem esqueceu a senha: o admin define uma nova e passa para a pessoa
async function redefinirSenha(user) {
  const novaSenha = window.prompt(`Nova senha para ${user.name} (8 a 72 caracteres, com letras e números):`)
  if (novaSenha === null) return // cancelou
  if (!/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/.test(novaSenha)) {
    message.value = { type: 'error', text: 'A senha deve ter de 8 a 72 caracteres, com letras e números.' }
    return
  }
  const result = await authStore.redefinirSenha(user.id, novaSenha)
  message.value = result.ok
    ? { type: 'success', text: `Senha de ${user.name} redefinida. Passe a nova senha para a pessoa.` }
    : { type: 'error', text: result.message }
}
</script>

<template>
  <section class="page-container">
    <header class="page-header">
      <div>
        <p class="eyebrow">Administração</p>
        <h1>Usuários</h1>
        <p class="subtitle">Gerencie acessos, funções e permissões da equipe.</p>
      </div>
      <router-link class="primary-button" to="/app/usuarios/novo">Novo usuário</router-link>
    </header>

    <div class="toolbar">
      <input v-model="search" type="search" placeholder="Buscar por nome ou e-mail" aria-label="Buscar usuários" />
      <select v-model="status" aria-label="Filtrar por status">
        <option>Todos</option>
        <option>Ativo</option>
        <option>Pendente</option>
        <option>Bloqueado</option>
      </select>
    </div>

    <p v-if="message.text" :class="['message', message.type]">{{ message.text }}</p>

    <form v-if="editando" class="edit-panel" @submit.prevent="salvarEdicao">
      <h2>Editar usuário</h2>
      <div class="edit-grid">
        <label>Nome<input v-model="editando.name" type="text" maxlength="120" /></label>
        <label>E-mail<input v-model="editando.email" type="email" maxlength="160" :disabled="editando.isSelf" /></label>
        <label>Função
          <select v-model="editando.role" :disabled="editando.isSelf">
            <option value="user">Usuário</option>
            <option value="admin">Administrador</option>
          </select>
        </label>
      </div>
      <p v-if="editando.isSelf" class="edit-note">Na sua própria conta só o nome pode ser alterado.</p>
      <div class="edit-actions">
        <button type="button" class="more-button" @click="editando = null">Cancelar</button>
        <button type="submit" class="primary-button" :disabled="salvandoEdicao">{{ salvandoEdicao ? 'Salvando...' : 'Salvar' }}</button>
      </div>
    </form>

    <div class="table-panel">
      <table>
        <thead>
          <tr>
            <th>Usuário</th>
            <th>Função</th>
            <th>Status</th>
            <th>Cadastrado em</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in filteredUsers" :key="user.email">
            <td>
              <strong>{{ user.name }}</strong>
              <span>{{ user.email }}</span>
            </td>
            <td>{{ user.role }}</td>
            <td>
              <b :class="['status', user.status.toLowerCase()]">{{ user.status }}</b>
            </td>
            <td>{{ user.createdAt }}</td>
            <td class="actions-cell">
              <button class="action-link" type="button" @click="abrirEdicao(user)">Editar</button>
              <span v-if="user.isSelf" class="self-tag">Você</span>
              <template v-else>
                <button v-if="user.status !== 'Ativo'" class="action-link" type="button" @click="mudarStatus(user, 'Ativo')">Aprovar</button>
                <button v-if="user.status !== 'Bloqueado'" class="more-button" type="button" @click="mudarStatus(user, 'Bloqueado')">Bloquear</button>
                <button class="action-link" type="button" @click="redefinirSenha(user)">Redefinir senha</button>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="!filteredUsers.length" class="empty">Nenhum usuário encontrado.</p>
    </div>
  </section>
</template>

<style scoped>
.edit-panel {
  display: grid;
  gap: 14px;
  margin-bottom: 18px;
  padding: 20px;
  background: var(--color-panel);
  border: 1px solid var(--color-border);
  border-radius: 12px;
}
.edit-panel h2 { margin: 0; color: var(--color-heading); font-size: 1rem; }
.edit-grid { display: grid; grid-template-columns: 2fr 2fr 1fr; gap: 12px; }
.edit-grid label { display: grid; gap: 6px; color: var(--color-body); font-size: .8rem; font-weight: 700; }
.edit-grid input, .edit-grid select {
  min-height: 40px;
  padding: 0 10px;
  border: 1px solid var(--color-border-input);
  border-radius: 8px;
  color: var(--color-heading);
  background: var(--color-surface);
}
.edit-grid :disabled { opacity: .6; cursor: not-allowed; }
.edit-note { margin: 0; color: var(--color-muted); font-size: .8rem; }
.edit-actions { display: flex; justify-content: flex-end; gap: 10px; }
@media (max-width: 760px) { .edit-grid { grid-template-columns: 1fr; } }

.page-container {
  max-width: 1280px;
  margin: 0 auto;
  min-height: 100vh;
  background: #050b14;
  color: #e2e8f0;
  padding: 32px 20px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: end;
  gap: 16px;
  margin-bottom: 28px;
}

.eyebrow {
  margin: 0 0 8px;
  color: #60a5fa;
  font-size: .72rem;
  font-weight: 700;
  letter-spacing: .12em;
  text-transform: uppercase;
}

h1 {
  margin: 0;
  color: #f8fafc;
  font-size: clamp(1.8rem, 4vw, 2.35rem);
}

.subtitle {
  color: #94a3b8;
  margin: 8px 0 0;
}

.primary-button {
  display: inline-block;
  border-radius: 8px;
  padding: 11px 16px;
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: white;
  font-weight: 700;
  text-decoration: none;
}

.toolbar {
  display: flex;
  gap: 12px;
  margin-bottom: 16px;
}

.toolbar input, .toolbar select {
  min-height: 42px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 8px;
  padding: 0 12px;
  background: rgba(15, 23, 42, 0.8);
  color: #e2e8f0;
}

.toolbar input { flex: 1; }

.table-panel {
  overflow-x: auto;
  background: #0f172a;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 12px;
  box-shadow: 0 10px 30px rgba(2, 6, 23, 0.45);
}

table {
  width: 100%;
  min-width: 700px;
  border-collapse: collapse;
  text-align: left;
}

th, td {
  padding: 16px 20px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.12);
  color: #cbd5e1;
  font-size: .84rem;
}

th {
  color: #94a3b8;
  font-size: .72rem;
  text-transform: uppercase;
  letter-spacing: .08em;
}

td:first-child {
  display: grid;
  gap: 4px;
}

td strong { color: #f8fafc; }

td span {
  color: #94a3b8;
  font-size: .75rem;
}

.status {
  width: max-content;
  padding: 4px 8px;
  border-radius: 999px;
  font-size: .7rem;
}

.ativo { color: #a7f3d0; background: rgba(16, 185, 129, 0.18); }
.pendente { color: #fde68a; background: rgba(245, 158, 11, 0.18); }
.bloqueado { color: #fecaca; background: rgba(239, 68, 68, 0.18); }

.actions-cell {
  display: flex;
  align-items: center;
  gap: 12px;
}

.action-link {
  border: 0;
  background: transparent;
  color: #7dd3fc;
  font-weight: 700;
  cursor: pointer;
}

.more-button {
  border: 0;
  background: transparent;
  color: #fca5a5;
  font-weight: 700;
  cursor: pointer;
}

.self-tag {
  color: #94a3b8;
  font-size: .75rem;
}

.message {
  margin: 0 0 16px;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: .84rem;
}

.message.success { color: #a7f3d0; background: rgba(16, 185, 129, 0.12); }
.message.error { color: #fecaca; background: rgba(239, 68, 68, 0.12); }

.empty {
  padding: 28px;
  text-align: center;
  color: #94a3b8;
}

@media (max-width: 600px) {
  .page-header {
    align-items: start;
    flex-direction: column;
  }

  .primary-button {
    width: 100%;
    text-align: center;
  }

  .toolbar {
    flex-direction: column;
  }
}
</style>
