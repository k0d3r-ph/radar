import type { BancoDocumentos } from '../../domain/interfaces/BancoDocumentos.js';
import { IndiceTelefonesClientes } from '../../domain/whatsappChat.js';
import type { ProvedorIndiceClientes } from '../../application/use-cases/ChatWhatsApp.js';

/** Quanto tempo o índice de telefones dos clientes é reaproveitado antes de reler o cadastro. */
const VALIDADE_INDICE_MS = 60_000;

/**
 * Índice telefone → cliente (coleção `empresas`) e → usuário do Radar (coleção `usuarios`). Fica em memória por
 * {@link VALIDADE_INDICE_MS}; a tela força a releitura logo após vincular um telefone.
 */
export class IndiceClientesBanco implements ProvedorIndiceClientes {
  private cache: { indice: IndiceTelefonesClientes; lidoEm: number } | null = null;
  private carregando: Promise<IndiceTelefonesClientes> | null = null;

  constructor(private readonly banco: BancoDocumentos, private readonly agora: () => number = Date.now) {}

  async obter(opcoes: { recarregar?: boolean } = {}): Promise<IndiceTelefonesClientes> {
    if (!opcoes.recarregar && this.cache && this.agora() - this.cache.lidoEm < VALIDADE_INDICE_MS) {
      return this.cache.indice;
    }
    if (!this.carregando) {
      this.carregando = this.carregar().finally(() => { this.carregando = null; });
    }
    return this.carregando;
  }

  private async carregar(): Promise<IndiceTelefonesClientes> {
    const [instantaneo, instantaneoUsuarios] = await Promise.all([
      this.banco.collection('empresas').get(),
      this.banco.collection('usuarios').get(),
    ]);
    const empresas = instantaneo.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    // Só o necessário para reconhecer o telefone (nada de perfil ou outros campos).
    const usuarios = instantaneoUsuarios.docs.map((doc) => {
      const dados = doc.data();
      return { id: doc.id, nome: dados.nome, email: dados.email, telefone: dados.telefone, inativo: dados.inativo === true };
    });
    const indice = new IndiceTelefonesClientes(empresas, usuarios);
    this.cache = { indice, lidoEm: this.agora() };
    return indice;
  }
}
