import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Lock, ShieldCheck, X } from 'lucide-react';
import { reauthenticateWithPopup } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ADMIN_EMAIL, auth, db, googleAuthProvider } from '../../lib/firebase';
import { useOabData } from '../../context/OabDataContext';

const PBKDF2_ITERATIONS = 100_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return arr;
}

async function derivePasswordHash(password: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const saltBytes = hexToBytes(saltHex);
  const saltBuf = saltBytes.buffer.slice(
    saltBytes.byteOffset,
    saltBytes.byteOffset + saltBytes.byteLength,
  ) as ArrayBuffer;
  const derived = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuf,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256,
  );
  return bytesToHex(new Uint8Array(derived));
}

function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

interface AdminCredentialDoc {
  email?: string;
  passwordHash?: string;
  passwordSalt?: string;
}

interface AdminPasswordGateProps {
  children: (controls: { onOpenResetModal: () => void; onLockPanel: () => void }) => React.ReactNode;
}

export const AdminPasswordGate: React.FC<AdminPasswordGateProps> = ({ children }) => {
  const { firebaseUser } = useOabData();

  const isMasterEmail = Boolean(
    firebaseUser?.emailVerified && firebaseUser.email?.toLowerCase() === ADMIN_EMAIL,
  );

  const [checking, setChecking] = useState(true);
  const [hasPassword, setHasPassword] = useState(false);
  const [storedHash, setStoredHash] = useState('');
  const [storedSalt, setStoredSalt] = useState('');

  // In-memory unlock state ONLY (never saved in localStorage)
  const [unlocked, setUnlocked] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);

  // Gate form states
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState<number>(0);

  // Inside-panel password reset states
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmNewPwd, setConfirmNewPwd] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetOk, setResetOk] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadAdminCredential() {
      if (!firebaseUser || !isMasterEmail) {
        setChecking(false);
        return;
      }
      setChecking(true);
      try {
        const snap = await getDoc(doc(db, 'admins', firebaseUser.uid));
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as AdminCredentialDoc;
          if (data.passwordHash && data.passwordSalt) {
            setHasPassword(true);
            setStoredHash(data.passwordHash);
            setStoredSalt(data.passwordSalt);
          } else {
            setHasPassword(false);
          }
        } else {
          setHasPassword(false);
        }
      } catch (err) {
        console.error('Admin vault read error:', err);
        setErrorMsg('Não foi possível verificar as credenciais do Painel Master agora.');
      } finally {
        if (active) setChecking(false);
      }
    }
    void loadAdminCredential();
    return () => {
      active = false;
    };
  }, [firebaseUser, isMasterEmail]);

  if (!isMasterEmail || !firebaseUser) {
    return (
      <div className="max-w-lg mx-auto my-12 bg-white rounded-2xl border border-red-200 p-8 text-center space-y-3 shadow-sm">
        <Lock className="w-10 h-10 text-red-600 mx-auto" />
        <h2 className="font-editorial text-xl font-bold text-[#0B1B3A]">Acesso Restrito</h2>
        <p className="text-sm text-slate-600">
          O Painel Master Admin é exclusivo para a conta verificada <strong>{ADMIN_EMAIL}</strong>.
        </p>
      </div>
    );
  }

  const saveNewPasswordHash = async (plainPassword: string) => {
    const salt = generateSaltHex();
    const hash = await derivePasswordHash(plainPassword, salt);
    await setDoc(
      doc(db, 'admins', firebaseUser.uid),
      {
        email: ADMIN_EMAIL,
        passwordHash: hash,
        passwordSalt: salt,
        iterations: PBKDF2_ITERATIONS,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    setStoredHash(hash);
    setStoredSalt(salt);
    setHasPassword(true);
  };

  const handleSetupFirstPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 6) {
      setErrorMsg('A senha do Painel Master deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('A confirmação da senha não confere.');
      return;
    }
    setBusy(true);
    try {
      await saveNewPasswordHash(password);
      setPassword('');
      setConfirmPassword('');
      setUnlocked(true);
    } catch {
      setErrorMsg('Não foi possível salvar a senha do Painel Master no Firestore.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (Date.now() < lockUntil) {
      const secs = Math.ceil((lockUntil - Date.now()) / 1000);
      setErrorMsg(`Muitas tentativas incorretas. Aguarde ${secs}s para tentar novamente.`);
      return;
    }

    if (!password) {
      setErrorMsg('Digite a senha do Painel Master.');
      return;
    }

    setBusy(true);
    try {
      const candidateHash = await derivePasswordHash(password, storedSalt);
      if (constantTimeEqual(candidateHash, storedHash)) {
        setPassword('');
        setFailedAttempts(0);
        setUnlocked(true);
      } else {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          setLockUntil(Date.now() + 30_000);
          setFailedAttempts(0);
          setErrorMsg('5 tentativas incorretas. Bloqueado por 30 segundos.');
        } else {
          setErrorMsg(`Senha incorreta (${nextAttempts}/5).`);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPasswordWithGoogle = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!auth.currentUser) return;
    setBusy(true);
    try {
      const result = await reauthenticateWithPopup(auth.currentUser, googleAuthProvider);
      if (result.user.email?.toLowerCase() !== ADMIN_EMAIL || !result.user.emailVerified) {
        setErrorMsg(`A redefinição exige confirmação na conta Google ${ADMIN_EMAIL}.`);
        return;
      }
      setHasPassword(false);
      setPassword('');
      setConfirmPassword('');
      setInfoMsg('Identidade confirmada pelo Google! Defina abaixo sua nova senha do Painel Master.');
    } catch {
      setErrorMsg('Confirmação com Google cancelada ou bloqueada pelo navegador.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetInsideAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    setResetOk(null);

    if (newPwd.length < 6) {
      setResetError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPwd !== confirmNewPwd) {
      setResetError('A confirmação da nova senha não confere.');
      return;
    }

    setBusy(true);
    try {
      if (hasPassword && storedHash && storedSalt) {
        const checkHash = await derivePasswordHash(currentPwd, storedSalt);
        if (!constantTimeEqual(checkHash, storedHash)) {
          setResetError('A senha atual informada está incorreta.');
          setBusy(false);
          return;
        }
      }
      await saveNewPasswordHash(newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmNewPwd('');
      setResetOk('Senha do Painel Master atualizada com sucesso!');
    } catch {
      setResetError('Erro ao atualizar a senha no Firestore.');
    } finally {
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <div className="max-w-md mx-auto my-16 bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <Loader2 className="w-6 h-6 animate-spin text-[#0B1B3A] mx-auto" />
        <p className="text-sm text-slate-600">Verificando cofre de segurança Master...</p>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto my-8 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-lg">
        <div className="bg-[#0B1B3A] text-white p-6 space-y-2 border-b border-[#E5B84B]/40">
          <div className="w-11 h-11 rounded-xl bg-[#E5B84B]/15 border border-[#E5B84B]/50 flex items-center justify-center text-[#F5C443]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5C443]">
            Proteção Exclusiva Master
          </p>
          <h2 className="font-editorial text-2xl font-bold">
            {hasPassword ? 'Senha do Painel Admin' : 'Criar Senha do Painel Admin'}
          </h2>
          <p className="text-xs text-slate-300">
            Conta autorizada: <strong className="text-white">{ADMIN_EMAIL}</strong>
          </p>
        </div>

        <form
          onSubmit={(e) => void (hasPassword ? handleUnlock(e) : handleSetupFirstPassword(e))}
          className="p-6 space-y-4"
        >
          {infoMsg && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900">
              {infoMsg}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-900">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {hasPassword ? 'Digite sua senha administrativa' : 'Defina sua senha administrativa (mín. 6 caracteres)'}
            </label>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={hasPassword ? 'current-password' : 'new-password'}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-sm focus:outline-none focus:border-[#0B1B3A]"
                required
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-[#0B1B3A] cursor-pointer"
                aria-label="Mostrar ou ocultar senha"
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {!hasPassword && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Confirme a senha administrativa
              </label>
              <input
                type={showPwd ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Repita a senha"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0B1B3A]"
                required
              />
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] text-[#0B1B3A] text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
            {hasPassword ? 'Desbloquear Painel Master' : 'Salvar Senha e Entrar no Admin'}
          </button>

          {hasPassword && (
            <div className="pt-2 border-t border-slate-100 text-center">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleForgotPasswordWithGoogle()}
                className="text-xs font-semibold text-[#0B1B3A] hover:underline cursor-pointer"
              >
                Esqueci a senha (redefinir com conta Google Master)
              </button>
            </div>
          )}
        </form>
      </div>
    );
  }

  return (
    <>
      {children({
        onOpenResetModal: () => {
          setResetError(null);
          setResetOk(null);
          setCurrentPwd('');
          setNewPwd('');
          setConfirmNewPwd('');
          setShowResetModal(true);
        },
        onLockPanel: () => {
          setUnlocked(false);
          setPassword('');
          setShowResetModal(false);
        },
      })}

      {/* Reset Password Modal inside Admin Panel */}
      {showResetModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-admin-pwd-title"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xl">
            <div className="bg-[#0B1B3A] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-[#F5C443]" />
                <div>
                  <h3 id="reset-admin-pwd-title" className="text-sm font-bold">
                    Redefinir Senha do Painel Master
                  </h3>
                  <p className="text-[11px] text-slate-300">{ADMIN_EMAIL}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleResetInsideAdmin(e)} className="p-5 space-y-3.5">
              {resetError && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-900">
                  {resetError}
                </div>
              )}
              {resetOk && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
                  {resetOk}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Senha atual</label>
                <input
                  type="password"
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nova senha (mín. 6 caracteres)
                </label>
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Confirmar nova senha
                </label>
                <input
                  type="password"
                  value={confirmNewPwd}
                  onChange={(e) => setConfirmNewPwd(e.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowResetModal(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1B3A] hover:bg-[#132952] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Salvar Nova Senha
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
