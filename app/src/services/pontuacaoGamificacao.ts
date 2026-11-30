import { doc, getDoc, setDoc } from "./dados";
import { db } from "./firebase";
import {
  DOC_CONFIG_PONTUACAO,
  lerConfigPontuacao,
  type ConfigPontuacaoGamificacao,
} from "../../../server/src/domain/pontuacaoGamificacao";

const COLLECTION = "configuracoes";
const CACHE_TTL = 5 * 60_000;

let cache: ConfigPontuacaoGamificacao | null = null;
let lidoEm = 0;

/** Pontuações definidas pelo Master; sem documento, valem os valores de fábrica. */
export async function obterConfigPontuacao(forceRefresh = false): Promise<ConfigPontuacaoGamificacao> {
  if (cache && !forceRefresh && Date.now() - lidoEm < CACHE_TTL) return cache;
  const snapshot = await getDoc(doc(db, COLLECTION, DOC_CONFIG_PONTUACAO));
  cache = lerConfigPontuacao(snapshot.exists() ? snapshot.data() : undefined);
  lidoEm = Date.now();
  return cache;
}

/** Grava a configuração inteira (só o Master tem permissão em `configuracoes`). */
export async function salvarConfigPontuacao(config: ConfigPontuacaoGamificacao): Promise<void> {
  const validada = lerConfigPontuacao(config);
  await setDoc(doc(db, COLLECTION, DOC_CONFIG_PONTUACAO), { ...validada, updatedAt: Date.now() });
  cache = validada;
  lidoEm = Date.now();
}
