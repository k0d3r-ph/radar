import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  UserPlus,
  Trash2,
  Shield,
  Mail,
  KeyRound,
  AlertTriangle,
  UserCheck,
  UserX,
  User,
  Edit2,
  Phone,
  Briefcase,
  Lock,
  Gauge,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  criarNovoUsuario,
  listarUsuarios,
  atualizarRoleUsuario,
  atualizarDadosUsuario,
  redefinirSenhaUsuario,
  excluirUsuario,
} from "../../services/auth";
import type { UsuarioDocument, CargoCsUsuario } from "../../services/auth";
import { formatarNome } from "../../utils/formatarNome";
import { atuaComoTreinador } from "../../utils/perfis";
import { incluidoNaFilaDistribuicao } from "../../utils/filaDistribuicao";
import { elegivelNotificacoesGestao } from "../../services/notificacoes";
import { useAuth } from "../../context/AuthContext";
import { listarLancamentosPontos, reassociarPontosTreinador } from "../../services/gamificacao";
import "./Usuarios.css";

const ROLE_DISPLAY: Record<string, string> = {
  suporte: "Suporte",
  hardware: "Hardware",
  comercial: "Comercial/Aplicações",
  financeiro: "Financeiro",
  treinador: "Treinador",
  cs: "CS",
  painel: "Painel",
  master: "Master",
};

// Fator de capacidade padrão do treinador na distribuição do próximo cliente
const FATOR_CAPACIDADE_PADRAO = 1;

const parseFatorCapacidade = (valor: string): number | undefined => {
  const normalizado = valor.trim().replace(",", ".");
  if (!normalizado) return undefined;
  const numero = Number(normalizado);
  if (!Number.isFinite(numero) || numero <= 0) return undefined;
  return numero;
};

const CARGO_DISPLAY: Record<string, string> = {
  supervisor: "Supervisor",
  analista: "Analista",
  comercial: "Comercial",
  "": "—",
};

export const Usuarios: React.FC = () => {
  const { role: currentUserRole } = useAuth();
  const [users, setUsers] = useState<UsuarioDocument[]>([]);
  const [buscaUsuarios, setBuscaUsuarios] = useState("");
  const [filtroPerfil, setFiltroPerfil] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<"todos" | "ativos" | "inativos">("todos");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senhaTemp, setSenhaTemp] = useState("");
  const [role, setRole] = useState("suporte");
  const [cargo, setCargo] = useState<CargoCsUsuario>("");
  const [telefone, setTelefone] = useState("");
  const [fatorCapacidade, setFatorCapacidade] = useState("");
  const [notificarSuspenso, setNotificarSuspenso] = useState(true);
  const [notificarAlerta, setNotificarAlerta] = useState(true);
  const [notificarCancelado, setNotificarCancelado] = useState(true);
  const [notificarConclusao, setNotificarConclusao] = useState(true);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);
  const [confirmarExclusaoUid, setConfirmarExclusaoUid] = useState<string | null>(null);
  const [togglingInativoUid, setTogglingInativoUid] = useState<string | null>(null);

  // Edit role states
  const [editingUser, setEditingUser] = useState<UsuarioDocument | null>(null);
  const [editingUserRole, setEditingUserRole] = useState("suporte");
  const [editingUserCargo, setEditingUserCargo] = useState<CargoCsUsuario>("");
  const [editingUserTelefone, setEditingUserTelefone] = useState("");
  const [editingUserFator, setEditingUserFator] = useState("");
  const [editingUserSuspenso, setEditingUserSuspenso] = useState(false);
  const [editingUserNaFila, setEditingUserNaFila] = useState(true);
  const [editingUserNotificarSuspenso, setEditingUserNotificarSuspenso] = useState(true);
  const [editingUserNotificarAlerta, setEditingUserNotificarAlerta] = useState(true);
  const [editingUserNotificarCancelado, setEditingUserNotificarCancelado] = useState(true);
  const [editingUserNotificarConclusao, setEditingUserNotificarConclusao] = useState(true);
  const [savingRole, setSavingRole] = useState(false);

  // Estados para redefinição de senha de usuários
  const [resetPasswordUser, setResetPasswordUser] = useState<UsuarioDocument | null>(null);
  const [novaSenhaTemp, setNovaSenhaTemp] = useState("");
  const [mostrarNovaSenhaTemp, setMostrarNovaSenhaTemp] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  // Estados para reconsolidação de pontos da gamificação
  const [selectedOrphanId, setSelectedOrphanId] = useState("");
  const [selectedNewUserUid, setSelectedNewUserUid] = useState("");
  const [orphanedTrainers, setOrphanedTrainers] = useState<{ id: string; nome: string; count: number; totalPoints: number }[]>([]);
  const [isConsolidating, setIsConsolidating] = useState(false);

  const carregarOrfaos = async (listaUsuarios: UsuarioDocument[]) => {
    if (currentUserRole !== "master") return;
    try {
      const todosPontos = await listarLancamentosPontos();
      const uidsExistentes = new Set(listaUsuarios.map(u => u.uid));
      
      const orfaosMap: Record<string, { nome: string; count: number; totalPoints: number }> = {};
      
      todosPontos.forEach(p => {
        if (p.treinadorId && !uidsExistentes.has(p.treinadorId)) {
          if (!orfaosMap[p.treinadorId]) {
            orfaosMap[p.treinadorId] = {
              nome: p.treinadorNome || "Sem nome",
              count: 0,
              totalPoints: 0
            };
          }
          orfaosMap[p.treinadorId].count++;
          orfaosMap[p.treinadorId].totalPoints += p.pontos || 0;
        }
      });
      
      const orfaosLista = Object.entries(orfaosMap).map(([id, info]) => ({
        id,
        nome: info.nome,
        count: info.count,
        totalPoints: info.totalPoints
      }));
      
      setOrphanedTrainers(orfaosLista);
    } catch (error) {
      console.error("Erro ao carregar pontos órfãos da gamificação:", error);
    }
  };

  const handleConsolidarPontos = async () => {
    if (!selectedOrphanId || !selectedNewUserUid) {
      toast.error("Por favor, selecione os dois campos.");
      return;
    }

    const newUser = users.find(u => u.uid === selectedNewUserUid);
    if (!newUser) {
      toast.error("Novo usuário selecionado não encontrado.");
      return;
    }

    const confirmResult = window.confirm(
      `Deseja realmente transferir todos os pontos históricos do ID antigo para o usuário ${newUser.nome}?`
    );
    if (!confirmResult) return;

    setIsConsolidating(true);
    try {
      const qteAtualizada = await reassociarPontosTreinador(
        selectedOrphanId,
        newUser.uid,
        newUser.nome
      );
      toast.success(`${qteAtualizada} lançamentos de pontos foram consolidados com sucesso para o usuário ${newUser.nome}!`);
      
      setSelectedOrphanId("");
      setSelectedNewUserUid("");
      
      await carregarUsuarios();
    } catch (error: any) {
      console.error("Erro ao reconsolidar pontos:", error);
      toast.error(`Erro ao consolidar: ${error.message || error}`);
    } finally {
      setIsConsolidating(false);
    }
  };

  const carregarUsuarios = async () => {
    try {
      setLoading(true);
      const lista = await listarUsuarios();
      
      // Migrate users with role "crc" to "cs"
      const crcUsers = lista.filter(u => u.role === "crc");
      if (crcUsers.length > 0) {
        toast.info(`Migrando ${crcUsers.length} usuário(s) do perfil CRC para o perfil CS...`);
        for (const user of crcUsers) {
          await atualizarRoleUsuario(user.uid, "cs");
        }
        const listaAtualizada = await listarUsuarios();
        setUsers(listaAtualizada);
        await carregarOrfaos(listaAtualizada);
      } else {
        setUsers(lista);
        await carregarOrfaos(lista);
      }
    } catch (error: any) {
      console.error("Erro ao carregar usuários:", error);
      const isPermissionError = error?.code === "permission-denied" || 
                                 String(error).includes("permission-denied") || 
                                 error?.message?.includes("permission-denied");
      
      if (isPermissionError) {
        toast.error("Erro de permissão no Firestore. Certifique-se de que suas regras de segurança (Security Rules) permitem que o Treinador liste a coleção 'usuarios'.");
      } else {
        toast.error(`Erro ao carregar a lista: ${error?.message || error}`);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarUsuarios();
  }, []);

  const handleCadastrar = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!nome.trim() || !email.trim() || !senhaTemp.trim() || !role) {
      toast.error("Preencha todos os campos obrigatórios.");
      return;
    }

    if (role === "master" && currentUserRole !== "master") {
      toast.error("Você não tem permissão para cadastrar um perfil Master.");
      return;
    }

    if (senhaTemp.length < 6) {
      toast.error("A senha temporária deve ter pelo menos 6 caracteres.");
      return;
    }

    setSubmitting(true);
    try {
      const uidNovoUsuario = await criarNovoUsuario(email.trim(), senhaTemp.trim(), role, nome.trim());
      const fator = atuaComoTreinador(role)
        ? parseFatorCapacidade(fatorCapacidade)
        : undefined;
      const elegivelNotificacoes = elegivelNotificacoesGestao({
        role,
        cargo,
      } as UsuarioDocument);
      if (cargo || telefone.trim() || fator !== undefined) {
        await atualizarDadosUsuario(uidNovoUsuario, {
          cargo: cargo || undefined,
          telefone: telefone.trim() || undefined,
          fatorCapacidade: fator,
          notificarSuspenso: elegivelNotificacoes ? notificarSuspenso : undefined,
          notificarAlerta: elegivelNotificacoes ? notificarAlerta : undefined,
          notificarCancelado: elegivelNotificacoes ? notificarCancelado : undefined,
          notificarConclusao: elegivelNotificacoes ? notificarConclusao : undefined,
        });
      }
      toast.success("Usuário pré-cadastrado com sucesso!");
      setNome("");
      setEmail("");
      setSenhaTemp("");
      setRole("suporte");
      setCargo("");
      setTelefone("");
      setFatorCapacidade("");
      setNotificarSuspenso(true);
      setNotificarAlerta(true);
      setNotificarCancelado(true);
      setNotificarConclusao(true);
      await carregarUsuarios();
    } catch (error) {
      console.error("Erro ao criar usuário:", error);
      toast.error(error instanceof Error && error.message ? error.message : "Erro ao cadastrar usuário.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleExcluir = async (uid: string) => {
    setDeletingUid(uid);
    try {
      await excluirUsuario(uid);
      toast.success("Usuário excluído por completo (Autenticação e Banco)!");
      setConfirmarExclusaoUid(null);
      await carregarUsuarios();
    } catch (error) {
      console.error("Erro ao excluir usuário:", error);
      toast.error(error instanceof Error && error.message ? error.message : "Erro ao excluir o usuário.");
    } finally {
      setDeletingUid(null);
    }
  };

  const handleToggleInativo = async (usuario: UsuarioDocument) => {
    const tornarInativo = !usuario.inativo;
    const nomeExibicao = formatarNome(usuario.nome) || usuario.email;
    const confirmado = window.confirm(
      tornarInativo
        ? `Inativar ${nomeExibicao}? Ele não conseguirá mais entrar no Radar e deixará de aparecer nas listas de seleção para novos cadastros. Os registros antigos vinculados a ele são mantidos.`
        : `Reativar ${nomeExibicao}? Ele voltará a conseguir entrar no Radar e a aparecer nas listas de seleção para novos cadastros.`,
    );
    if (!confirmado) return;

    setTogglingInativoUid(usuario.uid);
    try {
      await atualizarDadosUsuario(usuario.uid, { inativo: tornarInativo });
      toast.success(tornarInativo ? "Usuário inativado." : "Usuário reativado.");
      await carregarUsuarios();
    } catch (error) {
      console.error("Erro ao atualizar status do usuário:", error);
      toast.error("Erro ao atualizar o status do usuário.");
    } finally {
      setTogglingInativoUid(null);
    }
  };

  const handleConfirmarEdicaoRole = async () => {
    if (!editingUser) return;
    if (editingUserRole === "master" && currentUserRole !== "master") {
      toast.error("Você não tem permissão para definir um perfil Master.");
      return;
    }
    setSavingRole(true);
    try {
      const elegivelNotificacoes = elegivelNotificacoesGestao({
        role: editingUserRole,
        cargo: editingUserCargo,
      } as UsuarioDocument);
      await atualizarRoleUsuario(editingUser.uid, editingUserRole);
      await atualizarDadosUsuario(editingUser.uid, {
        cargo: editingUserCargo || undefined,
        telefone: editingUserTelefone.trim() || undefined,
        // Campo vazio volta ao padrão, em vez de manter o valor anterior
        fatorCapacidade: atuaComoTreinador(editingUserRole)
          ? (parseFatorCapacidade(editingUserFator) ?? FATOR_CAPACIDADE_PADRAO)
          : undefined,
        suspensoDistribuicao: atuaComoTreinador(editingUserRole) ? editingUserSuspenso : undefined,
        participaDistribuicao: atuaComoTreinador(editingUserRole) ? editingUserNaFila : undefined,
        notificarSuspenso: elegivelNotificacoes ? editingUserNotificarSuspenso : undefined,
        notificarAlerta: elegivelNotificacoes ? editingUserNotificarAlerta : undefined,
        notificarCancelado: elegivelNotificacoes ? editingUserNotificarCancelado : undefined,
        notificarConclusao: elegivelNotificacoes ? editingUserNotificarConclusao : undefined,
      });
      toast.success("Perfil de acesso atualizado com sucesso!");
      setEditingUser(null);
      await carregarUsuarios();
    } catch (error) {
      console.error("Erro ao atualizar perfil:", error);
      toast.error("Erro ao atualizar o perfil de acesso.");
    } finally {
      setSavingRole(false);
    }
  };

  const handleResetPasswordConfirm = async () => {
    if (!resetPasswordUser) return;
    if (!novaSenhaTemp || novaSenhaTemp.length < 6) {
      toast.error("A senha deve ter pelo menos 6 caracteres.");
      return;
    }

    setResettingPassword(true);
    try {
      await redefinirSenhaUsuario(resetPasswordUser.uid, novaSenhaTemp.trim());
      toast.success(`Senha do usuário ${resetPasswordUser.nome} redefinida com sucesso!`);
      setResetPasswordUser(null);
      setNovaSenhaTemp("");
      setMostrarNovaSenhaTemp(false);
      await carregarUsuarios();
    } catch (error) {
      console.error("Erro ao redefinir senha:", error);
      toast.error(error instanceof Error && error.message ? error.message : "Erro ao redefinir a senha do usuário.");
    } finally {
      setResettingPassword(false);
    }
  };

  // Mesma regra do servidor e das regras do Firestore: treinador não altera um Master.
  const podeGerenciarUsuario = (usuario: UsuarioDocument) =>
    currentUserRole === "master" || (currentUserRole === "treinador" && usuario.role !== "master");

  const usuarioParaExcluir = users.find((u) => u.uid === confirmarExclusaoUid);
  const usuariosFiltrados = users.filter((usuario) => {
    const busca = buscaUsuarios.trim().toLocaleLowerCase("pt-BR");
    const correspondeBusca =
      !busca ||
      [usuario.nome, usuario.email, ROLE_DISPLAY[usuario.role] || usuario.role, usuario.cargo || "", usuario.telefone || ""]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(busca);
    const correspondePerfil = !filtroPerfil || usuario.role === filtroPerfil;
    const correspondeStatus =
      filtroStatus === "todos" ||
      (filtroStatus === "inativos" ? !!usuario.inativo : !usuario.inativo);
    return correspondeBusca && correspondePerfil && correspondeStatus;
  });

  return (
    <div className="usuarios-page">
      <div className="usuarios-glow"></div>
      
      <header className="usuarios-header">
        <h1>Gerenciamento de Usuários</h1>
        <p>Cadastre novos membros da equipe e configure seus respectivos perfis de acesso.</p>
      </header>

      <div className="usuarios-grid">
        {/* Formulário de Cadastro */}
        <section className="usuarios-card form-section">
          <h2>
            <UserPlus size={20} className="card-icon" />
            Cadastrar Novo Usuário
          </h2>
          <form onSubmit={handleCadastrar} className="cadastro-form">
            <div className="input-group">
              <label htmlFor="nome">Nome Completo</label>
              <div className="input-wrapper">
                <User className="input-icon" size={18} />
                <input
                  id="nome"
                  type="text"
                  placeholder="Nome do usuário"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  required
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="input-group">
              <label htmlFor="email">E-mail Corporativo</label>
              <div className="input-wrapper">
                <Mail className="input-icon" size={18} />
                <input
                  id="email"
                  type="email"
                  placeholder="exemplo@empresa.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="input-group">
              <label htmlFor="senhaTemp">Senha Temporária</label>
              <div className="input-wrapper">
                <KeyRound className="input-icon" size={18} />
                <input
                  id="senhaTemp"
                  type="password"
                  placeholder="Mínimo de 6 caracteres"
                  value={senhaTemp}
                  onChange={(e) => setSenhaTemp(e.target.value)}
                  required
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="input-group">
              <label htmlFor="role">Perfil de Acesso</label>
              <div className="input-wrapper">
                <Shield className="input-icon" size={18} />
                <select
                  id="role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  required
                  disabled={submitting}
                >
                  <option value="suporte">Suporte</option>
                  <option value="hardware">Hardware</option>
                  <option value="comercial">Comercial/Aplicações</option>
                  <option value="financeiro">Financeiro</option>
                  <option value="treinador">Treinador</option>
                  <option value="cs">CS</option>
                  <option value="painel">Painel</option>
                  {currentUserRole === "master" && (
                    <option value="master">Master</option>
                  )}
                </select>
              </div>
            </div>

            <div className="input-group">
              <label htmlFor="cargo">Cargo (Opcional)</label>
              <div className="input-wrapper">
                <Briefcase className="input-icon" size={18} />
                <select
                  id="cargo"
                  value={cargo}
                  onChange={(e) => setCargo(e.target.value as CargoCsUsuario)}
                  disabled={submitting}
                >
                  <option value="">— Nenhum —</option>
                  <option value="supervisor">Supervisor</option>
                  <option value="analista">Analista</option>
                  <option value="comercial">Comercial</option>
                </select>
              </div>
            </div>

            <div className="input-group">
              <label htmlFor="telefone-usuario">Telefone WhatsApp (Opcional)</label>
              <div className="input-wrapper">
                <Phone className="input-icon" size={18} />
                <input
                  id="telefone-usuario"
                  type="tel"
                  placeholder="Ex: 5511999999999"
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  disabled={submitting}
                />
              </div>
            </div>

            {atuaComoTreinador(role) && (
              <div className="input-group">
                <label htmlFor="fator-capacidade">
                  Fator de Capacidade (Opcional)
                </label>
                <div className="input-wrapper">
                  <Gauge className="input-icon" size={18} />
                  <input
                    id="fator-capacidade"
                    type="number"
                    step="0.1"
                    min="0.1"
                    placeholder={`Padrão: ${FATOR_CAPACIDADE_PADRAO}`}
                    value={fatorCapacidade}
                    onChange={(e) => setFatorCapacidade(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <small style={{ color: "#64748b", fontSize: "11px" }}>
                  Multiplica o peso de cada cliente na distribuição do próximo
                  cliente. Acima de 1 = menos capacidade.
                </small>
              </div>
            )}

            {elegivelNotificacoesGestao({ role, cargo } as UsuarioDocument) && (
              <div className="input-group">
                <label style={{ marginBottom: "6px", display: "block" }}>
                  Mensagens automáticas de gestão (WhatsApp) que deseja receber
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
                  <label style={{ fontSize: "13px", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={notificarSuspenso}
                      onChange={(e) => setNotificarSuspenso(e.target.checked)}
                      disabled={submitting}
                    />
                    Suspenso
                  </label>
                  <label style={{ fontSize: "13px", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={notificarAlerta}
                      onChange={(e) => setNotificarAlerta(e.target.checked)}
                      disabled={submitting}
                    />
                    Alerta
                  </label>
                  <label style={{ fontSize: "13px", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={notificarCancelado}
                      onChange={(e) => setNotificarCancelado(e.target.checked)}
                      disabled={submitting}
                    />
                    Cancelado
                  </label>
                  <label style={{ fontSize: "13px", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={notificarConclusao}
                      onChange={(e) => setNotificarConclusao(e.target.checked)}
                      disabled={submitting}
                    />
                    Conclusão
                  </label>
                </div>
              </div>
            )}

            <button type="submit" className="btn-primary form-submit-btn" disabled={submitting}>
              {submitting ? <div className="spinner"></div> : "Criar Usuário"}
            </button>
          </form>
        </section>

        {/* Lista de Usuários */}
        <section className="usuarios-card list-section">
          <h2>
            <UserCheck size={20} className="card-icon" />
            Usuários Cadastrados
          </h2>

          <div className="usuarios-filtros" role="search" aria-label="Filtrar usuários">
            <label className="usuarios-busca">
              <span>Buscar por nome, e-mail ou contato</span>
              <input
                type="search"
                value={buscaUsuarios}
                onChange={(event) => setBuscaUsuarios(event.target.value)}
                placeholder="Ex.: Ana, ana@empresa.com"
              />
            </label>
            <label>
              <span>Perfil</span>
              <select value={filtroPerfil} onChange={(event) => setFiltroPerfil(event.target.value)}>
                <option value="">Todos os perfis</option>
                {Object.entries(ROLE_DISPLAY).map(([valor, rotulo]) => (
                  <option key={valor} value={valor}>{rotulo}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Status</span>
              <select
                value={filtroStatus}
                onChange={(event) => setFiltroStatus(event.target.value as typeof filtroStatus)}
              >
                <option value="todos">Todos</option>
                <option value="ativos">Ativos</option>
                <option value="inativos">Inativos</option>
              </select>
            </label>
          </div>
          {!loading && (
            <p className="usuarios-list-summary" aria-live="polite">
              Exibindo {usuariosFiltrados.length} de {users.length} usuários
            </p>
          )}

          {loading ? (
            <div className="list-loader">
              <div className="spinner"></div>
              <p>Carregando usuários...</p>
            </div>
          ) : users.length === 0 ? (
            <p className="no-data-msg">Nenhum usuário cadastrado.</p>
          ) : usuariosFiltrados.length === 0 ? (
            <p className="no-data-msg">Nenhum usuário corresponde aos filtros. Ajuste a busca ou os filtros de perfil e status.</p>
          ) : (
            <div className="table-responsive">
              <table className="usuarios-table">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>E-mail</th>
                    <th>Perfil</th>
                    <th>Cargo</th>
                    <th>Telefone WA</th>
                    <th>Fator Cap.</th>
                    <th>Status</th>
                    <th className="action-col">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {usuariosFiltrados.map((u) => (
                    <tr key={u.uid}>
                      <td className="nome-cell">{formatarNome(u.nome) || "—"}</td>
                      <td className="email-cell">{u.email}</td>
                      <td>
                        <div className="tags-celula">
                          <span className={`role-tag role-${u.role}`}>
                            {ROLE_DISPLAY[u.role] || u.role}
                          </span>
                          {u.role !== "treinador" && atuaComoTreinador(u.role) && (
                            <span
                              className="role-tag role-tag-extra role-treinador"
                              title="Este perfil também atua como treinador na esteira"
                            >
                              + Treinador
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        {u.cargo ? (
                          <span className={`role-tag role-cs`} style={{ fontSize: "11px" }}>
                            {CARGO_DISPLAY[u.cargo] || u.cargo}
                          </span>
                        ) : (
                          <span style={{ color: "#64748b", fontSize: "12px" }}>—</span>
                        )}
                      </td>
                      <td style={{ fontSize: "12px", color: u.telefone ? "var(--lt-texto-a5b4fc, #a5b4fc)" : "#64748b" }}>
                        {u.telefone || "—"}
                      </td>
                      <td style={{ fontSize: "12px", color: "#64748b" }}>
                        {atuaComoTreinador(u.role)
                          ? (u.fatorCapacidade ?? FATOR_CAPACIDADE_PADRAO).toLocaleString(
                              "pt-BR",
                              { maximumFractionDigits: 2 },
                            )
                          : "—"}
                      </td>
                      <td>
                        <div className="tags-celula">
                          <span
                            className={`status-badge ${
                              u.inativo
                                ? "status-inativo"
                                : u.needsPasswordChange
                                  ? "status-pending"
                                  : "status-active"
                            }`}
                          >
                            {u.inativo
                              ? "Inativo"
                              : u.needsPasswordChange
                                ? "Primeiro Acesso Pendente"
                                : "Ativo"}
                          </span>
                          {atuaComoTreinador(u.role) && !incluidoNaFilaDistribuicao(u) && (
                            <span
                              className="status-badge status-pending"
                              title="Não incluído na fila de distribuição de Próximo cliente"
                            >
                              Fora da fila
                            </span>
                          )}
                          {atuaComoTreinador(u.role) && incluidoNaFilaDistribuicao(u) && u.suspensoDistribuicao && (
                            <span
                              className="status-badge status-pending"
                              title="Fora da fila de distribuição de Próximo cliente"
                            >
                              Suspenso da fila
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="action-col">
                        <div className="action-buttons-wrapper">
                          {!podeGerenciarUsuario(u) ? (
                            <span className="acoes-somente-master">
                              Somente um Master altera este usuário
                            </span>
                          ) : (
                          <>
                            <button
                              className="btn-edit-user"
                              onClick={() => {
                                setEditingUser(u);
                                setEditingUserRole(u.role);
                                setEditingUserCargo((u.cargo || "") as CargoCsUsuario);
                                setEditingUserTelefone(u.telefone || "");
                                setEditingUserFator(
                                  u.fatorCapacidade !== undefined
                                    ? String(u.fatorCapacidade)
                                    : "",
                                );
                                setEditingUserSuspenso(!!u.suspensoDistribuicao);
                                setEditingUserNaFila(
                                  incluidoNaFilaDistribuicao({ ...u, role: "treinador" }),
                                );
                                setEditingUserNotificarSuspenso(u.notificarSuspenso !== false);
                                setEditingUserNotificarAlerta(u.notificarAlerta !== false);
                                setEditingUserNotificarCancelado(u.notificarCancelado !== false);
                                setEditingUserNotificarConclusao(u.notificarConclusao !== false);
                              }}
                              title="Editar Perfil"
                              aria-label="Editar Perfil"
                            >
                              <Edit2 size={16} />
                            </button>
                          <button
                            className="btn-reset-password-user"
                            onClick={() => {
                              setResetPasswordUser(u);
                              setNovaSenhaTemp("");
                              setMostrarNovaSenhaTemp(false);
                            }}
                            title="Redefinir Senha do Usuário"
                            aria-label="Redefinir Senha do Usuário"
                          >
                            <KeyRound size={16} />
                          </button>
                          <button
                            className={`btn-toggle-ativo-user ${u.inativo ? "reativar" : ""}`}
                            onClick={() => handleToggleInativo(u)}
                            disabled={togglingInativoUid === u.uid}
                            title={u.inativo ? "Reativar Usuário" : "Inativar Usuário"}
                            aria-label={u.inativo ? "Reativar Usuário" : "Inativar Usuário"}
                          >
                            {u.inativo ? <UserCheck size={16} /> : <UserX size={16} />}
                          </button>
                          <button
                            className="btn-delete-user"
                            onClick={() => setConfirmarExclusaoUid(u.uid)}
                            title="Excluir Usuário"
                            aria-label="Excluir Usuário"
                          >
                            <Trash2 size={16} />
                          </button>
                          </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Modal de Confirmação de Exclusão */}
      {confirmarExclusaoUid && usuarioParaExcluir && (
        <div className="confirm-overlay" onClick={() => setConfirmarExclusaoUid(null)}>
          <div className="confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="confirm-modal-header">
              <AlertTriangle className="confirm-modal-icon warning" size={24} />
              <h2>Confirmar Exclusão</h2>
            </div>
            <p className="confirm-modal-text">
              Deseja realmente remover o acesso de <strong>{formatarNome(usuarioParaExcluir.nome) || usuarioParaExcluir.email}</strong>? 
              Ele perderá o acesso a esta plataforma imediatamente.
            </p>
            <div className="confirm-modal-actions">
              <button
                className="btn-excluir-confirm"
                onClick={() => handleExcluir(usuarioParaExcluir.uid)}
                disabled={deletingUid !== null}
              >
                {deletingUid ? <div className="spinner"></div> : "Sim, excluir"}
              </button>
              <button
                className="btn-cancelar-confirm"
                onClick={() => setConfirmarExclusaoUid(null)}
                disabled={deletingUid !== null}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Edição de Perfil */}
      {/* Ferramenta de Administrador para Consolidação de Pontos */}
      {currentUserRole === "master" && (
        <section className="usuarios-card admin-tool-section" style={{ marginTop: "24px" }}>
          <h2>
            <KeyRound size={22} className="card-icon" /> 
            Consolidação de Pontos (Gamificação)
          </h2>
          <p className="admin-tool-description" style={{ color: "var(--lt-texto-9ca3af, #9ca3af)", fontSize: "14px", marginBottom: "20px", lineHeight: "1.5" }}>
            Se você excluiu um usuário e o cadastrou novamente, os pontos históricos dele continuam vinculados ao ID de usuário antigo.
            Use esta ferramenta para reassociar todos os lançamentos de pontos desse ID antigo para a nova conta do usuário.
          </p>
          
          <div className="admin-tool-grid">
            <div className="input-group">
              <label style={{ fontSize: "13px", fontWeight: "600", color: "var(--lt-texto-d1d5db, #d1d5db)" }}>Selecione os Lançamentos Órfãos (ID Antigo)</label>
              <div className="input-wrapper" style={{ marginTop: "8px" }}>
                <Shield className="input-icon" size={18} />
                <select
                  value={selectedOrphanId}
                  onChange={(e) => setSelectedOrphanId(e.target.value)}
                  className="role-edit-select"
                  style={{ width: "100%", paddingLeft: "45px", height: "48px", borderRadius: "12px", background: "var(--lt-fundo-1f293780, rgba(31, 41, 55, 0.5))", border: "1px solid var(--lt-borda-ffffff1a, rgba(255, 255, 255, 0.1))", color: "var(--lt-texto-ffffff, white)" }}
                >
                  <option value="">-- Selecione o ID Antigo --</option>
                  {orphanedTrainers.length === 0 ? (
                    <option value="" disabled>Nenhum ponto órfão encontrado</option>
                  ) : (
                    orphanedTrainers.map((orphan) => (
                      <option key={orphan.id} value={orphan.id}>
                        {orphan.nome} ({orphan.totalPoints} pts / {orphan.count} lançamentos)
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
            
            <div className="input-group">
              <label style={{ fontSize: "13px", fontWeight: "600", color: "var(--lt-texto-d1d5db, #d1d5db)" }}>Selecione o Novo Cadastro (Usuário Atual)</label>
              <div className="input-wrapper" style={{ marginTop: "8px" }}>
                <UserCheck className="input-icon" size={18} />
                <select
                  value={selectedNewUserUid}
                  onChange={(e) => setSelectedNewUserUid(e.target.value)}
                  className="role-edit-select"
                  style={{ width: "100%", paddingLeft: "45px", height: "48px", borderRadius: "12px", background: "var(--lt-fundo-1f293780, rgba(31, 41, 55, 0.5))", border: "1px solid var(--lt-borda-ffffff1a, rgba(255, 255, 255, 0.1))", color: "var(--lt-texto-ffffff, white)" }}
                >
                  <option value="">-- Selecione o Usuário Atual --</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.nome} ({u.email})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          
          <button
            onClick={handleConsolidarPontos}
            disabled={isConsolidating || !selectedOrphanId || !selectedNewUserUid}
            className="btn-salvar-confirm"
            style={{
              background: "#10b981",
              color: "white",
              border: "none",
              borderRadius: "12px",
              padding: "12px 24px",
              fontWeight: "600",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              boxShadow: "0 4px 12px var(--lt-sombra-10b98133, rgba(16, 185, 129, 0.2))",
              marginTop: "16px"
            }}
          >
            {isConsolidating ? <div className="spinner"></div> : "Reconsolidar Pontos"}
          </button>
        </section>
      )}

      {editingUser && (
        <div className="confirm-overlay" onClick={() => setEditingUser(null)}>
          <div className="confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="confirm-modal-header">
              <Shield className="confirm-modal-icon" size={24} style={{ color: "var(--lt-texto-818cf8, #818cf8)" }} />
              <h2>Editar Perfil e Dados</h2>
            </div>
            <p className="confirm-modal-text">
              Edite os dados do usuário <strong>{formatarNome(editingUser.nome) || editingUser.email}</strong>:
            </p>
            <div className="input-group" style={{ marginTop: "10px" }}>
              <label style={{ fontSize: "12px", fontWeight: 600, color: "var(--lt-texto-9ca3af, #9ca3af)", marginBottom: "6px", display: "block" }}>Perfil de Acesso</label>
              <div className="input-wrapper">
                <Shield className="input-icon" size={18} />
                <select
                  value={editingUserRole}
                  onChange={(e) => setEditingUserRole(e.target.value)}
                  className="role-edit-select"
                  style={{ width: "100%", paddingLeft: "45px" }}
                >
                  <option value="suporte">Suporte</option>
                  <option value="hardware">Hardware</option>
                  <option value="comercial">Comercial/Aplicações</option>
                  <option value="financeiro">Financeiro</option>
                  <option value="treinador">Treinador</option>
                  <option value="cs">CS</option>
                  <option value="painel">Painel</option>
                  {currentUserRole === "master" && (
                    <option value="master">Master</option>
                  )}
                </select>
              </div>
            </div>
            <div className="input-group" style={{ marginTop: "12px" }}>
              <label style={{ fontSize: "12px", fontWeight: 600, color: "var(--lt-texto-9ca3af, #9ca3af)", marginBottom: "6px", display: "block" }}>Cargo</label>
              <div className="input-wrapper">
                <Briefcase className="input-icon" size={18} />
                <select
                  value={editingUserCargo}
                  onChange={(e) => setEditingUserCargo(e.target.value as CargoCsUsuario)}
                  className="role-edit-select"
                  style={{ width: "100%", paddingLeft: "45px" }}
                >
                  <option value="">— Nenhum —</option>
                  <option value="supervisor">Supervisor</option>
                  <option value="analista">Analista</option>
                  <option value="comercial">Comercial</option>
                </select>
              </div>
            </div>
            <div className="input-group" style={{ marginTop: "12px" }}>
              <label style={{ fontSize: "12px", fontWeight: 600, color: "var(--lt-texto-9ca3af, #9ca3af)", marginBottom: "6px", display: "block" }}>Telefone WhatsApp</label>
              <div className="input-wrapper">
                <Phone className="input-icon" size={18} />
                <input
                  type="tel"
                  placeholder="Ex: 5511999999999"
                  value={editingUserTelefone}
                  onChange={(e) => setEditingUserTelefone(e.target.value)}
                  className="role-edit-select"
                  style={{ width: "100%", paddingLeft: "45px" }}
                />
              </div>
            </div>
            {atuaComoTreinador(editingUserRole) && (
              <div className="input-group" style={{ marginTop: "12px" }}>
                <label style={{ fontSize: "12px", fontWeight: 600, color: "var(--lt-texto-9ca3af, #9ca3af)", marginBottom: "6px", display: "block" }}>
                  Fator de Capacidade
                </label>
                <div className="input-wrapper">
                  <Gauge className="input-icon" size={18} />
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    placeholder={`Padrão: ${FATOR_CAPACIDADE_PADRAO}`}
                    value={editingUserFator}
                    onChange={(e) => setEditingUserFator(e.target.value)}
                    className="role-edit-select"
                    style={{ width: "100%", paddingLeft: "45px" }}
                  />
                </div>
              </div>
            )}
            {atuaComoTreinador(editingUserRole) && (
              <div className="input-group" style={{ marginTop: "12px" }}>
                <label style={{ fontSize: "13px", fontWeight: 600, color: "var(--lt-texto-e5e7eb, #e5e7eb)", display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={editingUserNaFila}
                    onChange={(e) => setEditingUserNaFila(e.target.checked)}
                  />
                  Incluir na fila de "Próximo cliente"
                </label>
                <label style={{ fontSize: "13px", fontWeight: 600, color: "var(--lt-texto-e5e7eb, #e5e7eb)", display: "flex", alignItems: "center", gap: "8px", cursor: editingUserNaFila ? "pointer" : "not-allowed", marginTop: "8px", opacity: editingUserNaFila ? 1 : 0.6 }}>
                  <input
                    type="checkbox"
                    checked={editingUserSuspenso}
                    disabled={!editingUserNaFila}
                    aria-describedby={editingUserNaFila ? undefined : "fila-suspensao-ajuda"}
                    onChange={(e) => setEditingUserSuspenso(e.target.checked)}
                  />
                  Suspender da fila de "Próximo cliente" (ex.: férias)
                </label>
                {!editingUserNaFila && (
                  <small id="fila-suspensao-ajuda" style={{ fontSize: "12px", color: "var(--lt-texto-9ca3af, #9ca3af)", display: "block", marginTop: "4px" }}>
                    Disponível para quem está incluído na fila.
                  </small>
                )}
              </div>
            )}
            {elegivelNotificacoesGestao({
              role: editingUserRole,
              cargo: editingUserCargo,
            } as UsuarioDocument) && (
              <div className="input-group" style={{ marginTop: "12px" }}>
                <label style={{ fontSize: "13px", fontWeight: 600, color: "var(--lt-texto-e5e7eb, #e5e7eb)", marginBottom: "6px", display: "block" }}>
                  Mensagens automáticas de gestão (WhatsApp) que deseja receber
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
                  <label style={{ fontSize: "13px", color: "var(--lt-texto-e5e7eb, #e5e7eb)", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={editingUserNotificarSuspenso}
                      onChange={(e) => setEditingUserNotificarSuspenso(e.target.checked)}
                    />
                    Suspenso
                  </label>
                  <label style={{ fontSize: "13px", color: "var(--lt-texto-e5e7eb, #e5e7eb)", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={editingUserNotificarAlerta}
                      onChange={(e) => setEditingUserNotificarAlerta(e.target.checked)}
                    />
                    Alerta
                  </label>
                  <label style={{ fontSize: "13px", color: "var(--lt-texto-e5e7eb, #e5e7eb)", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={editingUserNotificarCancelado}
                      onChange={(e) => setEditingUserNotificarCancelado(e.target.checked)}
                    />
                    Cancelado
                  </label>
                  <label style={{ fontSize: "13px", color: "var(--lt-texto-e5e7eb, #e5e7eb)", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={editingUserNotificarConclusao}
                      onChange={(e) => setEditingUserNotificarConclusao(e.target.checked)}
                    />
                    Conclusão
                  </label>
                </div>
              </div>
            )}
            <div className="confirm-modal-actions">
              <button
                className="btn-salvar-confirm"
                onClick={handleConfirmarEdicaoRole}
                disabled={savingRole}
                style={{ background: "#6366f1", color: "white", border: "1px solid #6366f1" }}
              >
                {savingRole ? <div className="spinner"></div> : "Salvar"}
              </button>
              <button
                className="btn-cancelar-confirm"
                onClick={() => setEditingUser(null)}
                disabled={savingRole}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {resetPasswordUser && (
        <div className="confirm-overlay" onClick={() => setResetPasswordUser(null)}>
          <div className="confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="confirm-modal-header">
              <KeyRound className="confirm-modal-icon" size={24} style={{ color: "var(--lt-texto-fbbf24, #fbbf24)" }} />
              <h2>Redefinir Senha</h2>
            </div>
            <p className="confirm-modal-text">
              Defina uma nova senha temporária para <strong>{formatarNome(resetPasswordUser.nome) || resetPasswordUser.email}</strong>. 
              Ele será forçado a trocá-la no próximo acesso.
            </p>
            
            <div className="input-group" style={{ marginTop: "15px" }}>
              <label htmlFor="novaSenhaTemp">Nova Senha Temporária</label>
              <div className="input-wrapper" style={{ marginTop: "8px" }}>
                <Lock className="input-icon" size={18} />
                <input
                  id="novaSenhaTemp"
                  type={mostrarNovaSenhaTemp ? "text" : "password"}
                  placeholder="Mínimo 6 caracteres"
                  value={novaSenhaTemp}
                  onChange={(e) => setNovaSenhaTemp(e.target.value)}
                  disabled={resettingPassword}
                  style={{ width: "100%", paddingLeft: "45px", paddingRight: "40px" }}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setMostrarNovaSenhaTemp((atual) => !atual)}
                  disabled={resettingPassword}
                  aria-label={mostrarNovaSenhaTemp ? "Ocultar senha" : "Mostrar senha"}
                >
                  {mostrarNovaSenhaTemp ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="confirm-modal-actions" style={{ marginTop: "20px" }}>
              <button
                className="btn-salvar-confirm"
                onClick={handleResetPasswordConfirm}
                disabled={resettingPassword || !novaSenhaTemp || novaSenhaTemp.length < 6}
                style={{ background: "#fbbf24", color: "#111827", border: "1px solid #fbbf24" }}
              >
                {resettingPassword ? <div className="spinner"></div> : "Confirmar Reset"}
              </button>
              <button
                className="btn-cancelar-confirm"
                onClick={() => setResetPasswordUser(null)}
                disabled={resettingPassword}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
