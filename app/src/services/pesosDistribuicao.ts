import { doc, getDoc, setDoc } from "./dados";
import { db } from "./firebase";
import {
  DOC_PESOS_DISTRIBUICAO,
  lerPesosDistribuicao,
  type PesosDistribuicao,
} from "../utils/pesosDistribuicao";

const COLLECTION = "configuracoes";
const CACHE_TTL = 5 * 60_000;

let cache: PesosDistribuicao | null = null;
let lidoEm = 0;

/** Pesos do "Próximo cliente" definidos pelo Master; sem documento, valem os de fábrica. */
export async function obterPesosDistribuicao(forceRefresh = false): Promise<PesosDistribuicao> {
  if (cache && !forceRefresh && Date.now() - lidoEm < CACHE_TTL) return cache;
  const snapshot = await getDoc(doc(db, COLLECTION, DOC_PESOS_DISTRIBUICAO));
  cache = lerPesosDistribuicao(snapshot.exists() ? snapshot.data() : undefined);
  lidoEm = Date.now();
  return cache;
}

/** Grava os pesos (só o Master tem permissão em `configuracoes`). */
export async function salvarPesosDistribuicao(pesos: PesosDistribuicao): Promise<PesosDistribuicao> {
  const validados = lerPesosDistribuicao(pesos);
  await setDoc(doc(db, COLLECTION, DOC_PESOS_DISTRIBUICAO), { ...validados, updatedAt: Date.now() });
  cache = validados;
  lidoEm = Date.now();
  return validados;
}
