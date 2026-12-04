import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import { auth, db } from "../services/firebase";
import { doc, getDoc, setDoc } from "../services/dados";
import { lerMarcaNovidadesLocal, gravarMarcaNovidadesLocal } from "../novidades/marcaLocal";
import { maiorMarca } from "../novidades/regras";
import { deslogarUsuario } from "../services/auth";
import { formatarNome } from "../utils/formatarNome";
import { toast } from "sonner";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  needsPasswordChange: boolean;
  setNeedsPasswordChange: (value: boolean) => void;
  role: string;
  setRole: (role: string) => void;
  cargo: string;
  userName: string;
  /**
   * Última novidade vista (ver src/novidades). `undefined` enquanto o cadastro carrega;
   * `null` quando a pessoa nunca marcou nenhuma.
   */
  novidadesVistasAte: string | null | undefined;
  marcarNovidadesVistas: (id: string) => Promise<void>;
  setUserName: (name: string) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsPasswordChange, setNeedsPasswordChange] = useState(false);
  const [role, setRole] = useState("");
  const [cargo, setCargo] = useState("");
  const [userName, setUserName] = useState("");
  const [novidadesVistasAte, setNovidadesVistasAte] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setLoading(true);
      if (currentUser) {
        setUser(currentUser);
        try {
          const userDocRef = doc(db, "usuarios", currentUser.uid);
          const userDoc = await getDoc(userDocRef);
          if (userDoc.exists() && userDoc.data()?.inativo) {
            console.warn("Acesso negado: usuário inativado.");
            await deslogarUsuario();
            setUser(null);
            setRole("");
            setCargo("");
            setUserName("");
            setNeedsPasswordChange(false);
            setNovidadesVistasAte(undefined);
            toast.error("Esta conta foi desativada ou não possui permissões de acesso.");
          } else if (userDoc.exists()) {
            const data = userDoc.data();
            let userRole = data.role || "suporte";
            if (userRole === "crc") {
              userRole = "cs";
              await setDoc(userDocRef, { role: "cs", updatedAt: Date.now() }, { merge: true });
            }
            setRole(userRole);
            setCargo(data.cargo || "");
            const rawNome = data.nome || currentUser.email || "";
            const formattedNome = formatarNome(rawNome);
            setUserName(formattedNome);
            setNeedsPasswordChange(!!data.needsPasswordChange);
            setNovidadesVistasAte(maiorMarca(
              typeof data.novidadesVistasAte === "string" ? data.novidadesVistasAte : null,
              lerMarcaNovidadesLocal(currentUser.uid),
            ));
          } else {
            console.warn("Acesso negado: documento do usuário não existe no Firestore.");
            await deslogarUsuario();
            setUser(null);
            setRole("");
            setCargo("");
            setUserName("");
            setNeedsPasswordChange(false);
            setNovidadesVistasAte(undefined);
            toast.error("Esta conta foi desativada ou não possui permissões de acesso.");
          }
        } catch (error: any) {
          console.error("Erro ao carregar dados do usuário no Firestore:", error);
          await deslogarUsuario();
          setUser(null);
          setRole("");
          setCargo("");
          setUserName("");
          setNeedsPasswordChange(false);
          setNovidadesVistasAte(undefined);
          toast.error("Acesso negado: erro de permissão ou conexão.");
        }
      } else {
        setUser(null);
        setRole("");
        setCargo("");
        setUserName("");
        setNeedsPasswordChange(false);
        setNovidadesVistasAte(undefined);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const uid = user?.uid;
  const marcarNovidadesVistas = useCallback(async (id: string) => {
    if (!uid) return;
    // A cópia local evita repetir o aviso nesta máquina mesmo se a gravação falhar.
    gravarMarcaNovidadesLocal(uid, id);
    setNovidadesVistasAte((atual) => maiorMarca(atual, id));
    try {
      await setDoc(doc(db, "usuarios", uid), { novidadesVistasAte: id, updatedAt: Date.now() }, { merge: true });
    } catch (erro) {
      console.warn("Não foi possível registrar as novidades vistas no cadastro:", erro);
    }
  }, [uid]);

  const logout = async () => {
    await deslogarUsuario();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        needsPasswordChange,
        setNeedsPasswordChange,
        role,
        setRole,
        cargo,
        userName,
        setUserName,
        novidadesVistasAte,
        marcarNovidadesVistas,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth deve ser utilizado dentro de um AuthProvider");
  }
  return context;
};
