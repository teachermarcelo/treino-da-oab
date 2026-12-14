import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  authFetch,
  db,
  handleFirestoreError,
  logOut,
  OperationType,
  setPremiumEntitlementToken,
  signInWithGoogle,
} from '../lib/firebase';
import {
  CURATED_COMMENTED_EXAMS,
  CURATED_LEGAL_UPDATES,
  CURATED_MOCK_EXAMS,
  CURATED_OAB_CALENDAR,
  CURATED_QUESTIONS,
  OAB_DISCIPLINES,
} from '../data/oabSeedData';
import type {
  AuditLog,
  CommentedExam,
  FavoriteQuestion,
  LegalUpdate,
  MockAttempt,
  MockExam,
  OabCalendarEdition,
  Question,
  SiteVisitEvent,
  StudentAnswer,
  StudyPlan,
  StudyTask,
  SubscriptionRecord,
  UserProfile,
} from '../types/oab';

interface OabContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  isPremiumActive: boolean;
  loadingData: boolean;
  errorBanner: string | null;
  clearError: () => void;

  // Content catalogs (merged Firestore + curated baseline)
  questions: Question[];
  mockExams: MockExam[];
  commentedExams: CommentedExam[];
  legalUpdates: LegalUpdate[];
  calendarEditions: OabCalendarEdition[];
  featuredEdition: OabCalendarEdition;

  // Student personal data
  answers: StudentAnswer[];
  favorites: FavoriteQuestion[];
  mockAttempts: MockAttempt[];
  studyPlan: StudyPlan | null;
  studyTasks: StudyTask[];

  // Admin datasets
  allUsers: UserProfile[];
  allSubscriptions: SubscriptionRecord[];
  auditLogs: AuditLog[];
  siteVisits: SiteVisitEvent[];

  // Auth actions
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;

  // Student mutations
  recordAnswer: (question: Question, selectedOption: 'A' | 'B' | 'C' | 'D') => Promise<boolean>;
  recordAnswersBatch: (
    entries: Array<{ question: Question; selectedOption: 'A' | 'B' | 'C' | 'D' }>,
  ) => Promise<void>;
  toggleErrorBook: (question: Question, forceState?: boolean) => Promise<void>;
  advanceReviewStage: (answer: StudentAnswer, remembered: boolean) => Promise<void>;
  toggleFavorite: (question: Question) => Promise<void>;
  saveMockAttempt: (attempt: Omit<MockAttempt, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  generateStudyPlan: (modality: 45 | 90 | 120, hoursPerDay: number, examDate: string) => Promise<void>;
  toggleStudyTask: (task: StudyTask) => Promise<void>;
  recalculateDelayedTasks: () => Promise<void>;
  updateProfileSettings: (updates: { displayName?: string; dailyGoal?: number; examTargetDate?: string }) => Promise<void>;
  activatePremiumSubscription: (paymentId: string, mode: 'live' | 'sandbox') => Promise<{ ok: boolean; error?: string }>;
  cancelPremiumSubscription: () => Promise<void>;

  // Admin mutations
  refreshAdminData: () => Promise<void>;
  refreshSiteVisits: () => Promise<void>;
  clearOldSiteVisits: (daysToKeep: number) => Promise<number>;
  seedInitialFirestoreCatalog: () => Promise<number>;
  saveQuestion: (q: Omit<Question, 'createdAt' | 'updatedAt'>) => Promise<void>;
  saveQuestionsBatch: (items: Array<Omit<Question, 'createdAt' | 'updatedAt'>>, onProgress?: (done: number, total: number) => void) => Promise<void>;
  deleteQuestion: (id: string) => Promise<void>;
  deleteQuestionsBatch: (ids: string[]) => Promise<number>;
  saveMockExam: (m: Omit<MockExam, 'createdAt' | 'updatedAt'>) => Promise<void>;
  distributeQuestionsIntoAuto80Mocks: (
    questionIds: string[],
    options?: {
      baseTitle?: string;
      category?: MockExam['category'];
      examEdition?: string;
      year?: number;
      isFree?: boolean;
      durationMinutes?: number;
    },
  ) => Promise<{
    completedMocks: number;
    createdFullMocks: number;
    pendingRemainder: number;
    summaryMessage: string;
  }>;
  deleteMockExam: (id: string) => Promise<void>;
  saveCommentedExam: (e: Omit<CommentedExam, 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteCommentedExam: (id: string) => Promise<void>;
  saveLegalUpdate: (u: Omit<LegalUpdate, 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteLegalUpdate: (id: string) => Promise<void>;
  saveCalendarEdition: (c: Omit<OabCalendarEdition, 'updatedAt'>) => Promise<void>;
  deleteCalendarEdition: (id: string) => Promise<void>;
  adminUpdateUserAccess: (
    targetUser: UserProfile,
    updates: { plan?: 'free' | 'premium'; subscriptionStatus?: 'none' | 'active' | 'canceled' | 'expired'; blocked?: boolean; subscriptionEndsAt?: string },
  ) => Promise<void>;
}

const OabDataContext = createContext<OabContextValue | null>(null);

function addDaysISO(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

const SPACED_INTERVALS = [1, 7, 15, 30];

export const OabDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [dbQuestions, setDbQuestions] = useState<Question[]>([]);
  const [dbMockExams, setDbMockExams] = useState<MockExam[]>([]);
  const [dbCommentedExams, setDbCommentedExams] = useState<CommentedExam[]>([]);
  const [dbLegalUpdates, setDbLegalUpdates] = useState<LegalUpdate[]>([]);
  const [dbCalendar, setDbCalendar] = useState<OabCalendarEdition[]>([]);

  const [answers, setAnswers] = useState<StudentAnswer[]>([]);
  const [favorites, setFavorites] = useState<FavoriteQuestion[]>([]);
  const [mockAttempts, setMockAttempts] = useState<MockAttempt[]>([]);
  const [studyPlan, setStudyPlan] = useState<StudyPlan | null>(null);
  const [studyTasks, setStudyTasks] = useState<StudyTask[]>([]);

  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allSubscriptions, setAllSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [siteVisits, setSiteVisits] = useState<SiteVisitEvent[]>([]);

  const isAdmin = Boolean(
    firebaseUser?.emailVerified &&
      (firebaseUser.email === ADMIN_EMAIL || profile?.role === 'admin'),
  );

  const isPremiumActive = useMemo(() => {
    if (isAdmin) return true;
    if (!profile || profile.blocked) return false;
    if (profile.plan !== 'premium') return false;
    if (profile.subscriptionStatus === 'active') {
      if (!profile.subscriptionEndsAt) return true;
      return new Date(profile.subscriptionEndsAt).getTime() > Date.now();
    }
    if (profile.subscriptionStatus === 'canceled' && profile.subscriptionEndsAt) {
      return new Date(profile.subscriptionEndsAt).getTime() > Date.now();
    }
    return false;
  }, [isAdmin, profile]);

  // Merge Firestore items over curated defaults so admin edits override cleanly
  const questions = useMemo(() => {
    const map = new Map<string, Question>();
    CURATED_QUESTIONS.forEach((q) => map.set(q.id, q));
    dbQuestions.forEach((q) => map.set(q.id, q));
    return Array.from(map.values()).filter((q) => isAdmin || q.published);
  }, [dbQuestions, isAdmin]);

  const mockExams = useMemo(() => {
    const map = new Map<string, MockExam>();
    CURATED_MOCK_EXAMS.forEach((m) => map.set(m.id, m));
    dbMockExams.forEach((m) => map.set(m.id, m));
    return Array.from(map.values()).filter((m) => isAdmin || m.published);
  }, [dbMockExams, isAdmin]);

  const commentedExams = useMemo(() => {
    const map = new Map<string, CommentedExam>();
    CURATED_COMMENTED_EXAMS.forEach((e) => map.set(e.id, e));
    dbCommentedExams.forEach((e) => map.set(e.id, e));
    return Array.from(map.values()).filter((e) => isAdmin || e.published);
  }, [dbCommentedExams, isAdmin]);

  const legalUpdates = useMemo(() => {
    const map = new Map<string, LegalUpdate>();
    CURATED_LEGAL_UPDATES.forEach((u) => map.set(u.id, u));
    dbLegalUpdates.forEach((u) => map.set(u.id, u));
    return Array.from(map.values()).filter((u) => isAdmin || u.published);
  }, [dbLegalUpdates, isAdmin]);

  const calendarEditions = useMemo(() => {
    const map = new Map<string, OabCalendarEdition>();
    CURATED_OAB_CALENDAR.forEach((c) => map.set(c.id, c));
    dbCalendar.forEach((c) => map.set(c.id, c));
    const todayIso = new Date().toISOString().slice(0, 10);
    return Array.from(map.values()).sort((a, b) => {
      const aUpcoming = a.firstPhaseDate >= todayIso;
      const bUpcoming = b.firstPhaseDate >= todayIso;
      if (aUpcoming && bUpcoming) return a.firstPhaseDate.localeCompare(b.firstPhaseDate);
      if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
      return b.editionNumber - a.editionNumber;
    });
  }, [dbCalendar]);

  const featuredEdition = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const featuredUpcoming = calendarEditions.find((e) => e.isFeatured && e.firstPhaseDate >= todayIso);
    if (featuredUpcoming) return featuredUpcoming;
    const nextUpcoming = calendarEditions.find((e) => e.firstPhaseDate >= todayIso);
    return nextUpcoming || calendarEditions.find((e) => e.isFeatured) || calendarEditions[0];
  }, [calendarEditions]);

  const writeAuditLog = useCallback(
    async (action: string, entityType: string, entityId: string, details: string) => {
      if (!firebaseUser || !isAdmin) return;
      const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      try {
        await setDoc(doc(db, 'auditLogs', logId), {
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || ADMIN_EMAIL,
          action: action.slice(0, 120),
          entityType: entityType.slice(0, 80),
          entityId: entityId.slice(0, 128),
          details: details.slice(0, 1000),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Audit log error:', err);
      }
    },
    [firebaseUser, isAdmin],
  );

  const fetchQuestionsPaginated = useCallback(
    async (baseConstraints: QueryConstraint[], maxPages = 20): Promise<Question[]> => {
      const PAGE_SIZE = 1000;
      const collected: Question[] = [];
      let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;

      for (let page = 0; page < maxPages; page++) {
        const constraints: QueryConstraint[] = [
          ...baseConstraints,
          orderBy(documentId()),
          ...(lastDoc ? [startAfter(lastDoc)] : []),
          limit(PAGE_SIZE),
        ];
        const snap = await getDocs(query(collection(db, 'questions'), ...constraints));
        snap.docs.forEach((d) => {
          collected.push({ id: d.id, ...(d.data() as Omit<Question, 'id'>) });
        });
        if (snap.docs.length < PAGE_SIZE) break;
        lastDoc = snap.docs[snap.docs.length - 1];
      }

      return collected;
    },
    [],
  );

  const loadCatalogs = useCallback(
    async (userIsAdmin: boolean, userIsPremium: boolean) => {
      try {
        // Load calendar (matches firestore.rules: allow list if isAdmin() || resource.data.editionNumber >= 1)
        const calQuery = userIsAdmin
          ? query(collection(db, 'oabCalendar'), limit(20))
          : query(collection(db, 'oabCalendar'), where('editionNumber', '>=', 1), limit(20));

        // Load questions safely in paginated chunks of 1000 (Firestore enforces a hard max limit of 10000 per query)
        const loadAllQuestions = async (): Promise<Question[]> => {
          const primaryConstraints: QueryConstraint[] = userIsAdmin
            ? []
            : userIsPremium
            ? [where('published', '==', true)]
            : [where('published', '==', true), where('isFree', '==', true)];

          const maxPages = userIsAdmin || userIsPremium ? 20 : 3;

          try {
            return await fetchQuestionsPaginated(primaryConstraints, maxPages);
          } catch (primaryErr) {
            console.warn('Paginated questions load fallback triggered:', primaryErr);
            // Fallback 1: plain bounded query without orderBy(documentId())
            try {
              const fallbackLimit = userIsAdmin || userIsPremium ? 5000 : 1500;
              const snap = await getDocs(
                query(collection(db, 'questions'), ...primaryConstraints, limit(fallbackLimit)),
              );
              return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Question, 'id'>) }));
            } catch (fallbackErr) {
              // Fallback 2: if admin rule fails (e.g. secondary admin role), still load published questions
              if (userIsAdmin) {
                const pubSnap = await getDocs(
                  query(collection(db, 'questions'), where('published', '==', true), limit(5000)),
                );
                return pubSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Question, 'id'>) }));
              }
              throw fallbackErr;
            }
          }
        };

        // Load mock exams
        const mQuery = userIsAdmin
          ? query(collection(db, 'mockExams'), limit(200))
          : userIsPremium
          ? query(collection(db, 'mockExams'), where('published', '==', true), limit(200))
          : query(collection(db, 'mockExams'), where('published', '==', true), where('isFree', '==', true), limit(200));

        // Load legal updates
        const uQuery = userIsAdmin
          ? query(collection(db, 'legalUpdates'), limit(50))
          : userIsPremium
          ? query(collection(db, 'legalUpdates'), where('published', '==', true), limit(50))
          : query(
              collection(db, 'legalUpdates'),
              where('published', '==', true),
              where('isFree', '==', true),
              limit(50),
            );

        const [calRes, qRes, mRes, uRes] = await Promise.allSettled([
          getDocs(calQuery),
          loadAllQuestions(),
          getDocs(mQuery),
          getDocs(uQuery),
        ]);

        if (calRes.status === 'fulfilled') {
          setDbCalendar(
            calRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OabCalendarEdition, 'id'>) })),
          );
        } else {
          console.error('Calendar load error:', calRes.reason);
        }

        if (qRes.status === 'fulfilled') {
          setDbQuestions(qRes.value);
        } else {
          console.error('Questions load error:', qRes.reason);
        }

        if (mRes.status === 'fulfilled') {
          setDbMockExams(mRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MockExam, 'id'>) })));
        } else {
          console.error('Mock exams load error:', mRes.reason);
        }

        if (uRes.status === 'fulfilled') {
          setDbLegalUpdates(uRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LegalUpdate, 'id'>) })));
        } else {
          console.error('Legal updates load error:', uRes.reason);
        }

        // Commented exams (Premium or Admin only)
        if (userIsAdmin || userIsPremium) {
          const eQuery = userIsAdmin
            ? query(collection(db, 'commentedExams'), limit(50))
            : query(collection(db, 'commentedExams'), where('published', '==', true), limit(50));
          const eRes = await Promise.allSettled([getDocs(eQuery)]);
          if (eRes[0].status === 'fulfilled') {
            setDbCommentedExams(
              eRes[0].value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommentedExam, 'id'>) })),
            );
          } else {
            console.error('Commented exams load error:', eRes[0].reason);
          }
        } else {
          setDbCommentedExams([]);
        }
      } catch (err) {
        console.error('Catalog load warning:', err);
      }
    },
    [fetchQuestionsPaginated],
  );

  const loadStudentData = useCallback(async (uid: string, currentProfile?: UserProfile) => {
    try {
      const [ansSnap, favSnap, attSnap, planSnap, taskSnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'answers'), where('userId', '==', uid), limit(2000))),
        getDocs(query(collection(db, 'users', uid, 'favorites'), where('userId', '==', uid), limit(500))),
        getDocs(query(collection(db, 'users', uid, 'mockAttempts'), where('userId', '==', uid), limit(200))),
        getDocs(query(collection(db, 'users', uid, 'studyPlans'), where('userId', '==', uid), limit(5))),
        getDocs(query(collection(db, 'users', uid, 'studyTasks'), where('userId', '==', uid), limit(200))),
      ]);

      const loadedAnswers = ansSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StudentAnswer, 'id'>),
      }));
      setAnswers(loadedAnswers);
      setFavorites(favSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FavoriteQuestion, 'id'>) })));
      setMockAttempts(
        attSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<MockAttempt, 'id'>) }))
          .sort((a, b) => (b.id > a.id ? 1 : -1)),
      );
      const loadedPlans = planSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyPlan, 'id'>) }));
      setStudyPlan(loadedPlans[0] || null);
      setStudyTasks(
        taskSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StudyTask, 'id'>) }))
          .sort((a, b) => a.dayNumber - b.dayNumber),
      );

      // Auto-reconcile profile counters against authoritative answers collection if drifted
      if (currentProfile && loadedAnswers.length < 2000) {
        const exactAnswered = loadedAnswers.length;
        const exactCorrect = loadedAnswers.filter((a) => a.isCorrect).length;
        if (currentProfile.totalAnswered !== exactAnswered || currentProfile.totalCorrect !== exactCorrect) {
          setProfile((prev) =>
            prev
              ? {
                  ...prev,
                  totalAnswered: exactAnswered,
                  totalCorrect: exactCorrect,
                }
              : prev,
          );
          void updateDoc(doc(db, 'users', uid), {
            totalAnswered: exactAnswered,
            totalCorrect: exactCorrect,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `users/${uid}`);
    }
  }, []);

  const refreshSiteVisits = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const vSnap = await getDocs(query(collection(db, 'siteVisits'), limit(2500)));
      const loaded = vSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SiteVisitEvent, 'id'>) }))
        .sort((a, b) => {
          const aTs =
            a.createdAt && typeof a.createdAt === 'object' && 'seconds' in (a.createdAt as Record<string, unknown>)
              ? Number((a.createdAt as { seconds: number }).seconds)
              : 0;
          const bTs =
            b.createdAt && typeof b.createdAt === 'object' && 'seconds' in (b.createdAt as Record<string, unknown>)
              ? Number((b.createdAt as { seconds: number }).seconds)
              : 0;
          if (bTs !== aTs) return bTs - aTs;
          return b.id.localeCompare(a.id);
        });
      setSiteVisits(loaded);
    } catch (err) {
      console.error('Site visits load error:', err);
    }
  }, [isAdmin]);

  const refreshAdminData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [uSnap, sSnap, lSnap, vSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(150))),
        getDocs(query(collection(db, 'subscriptions'), limit(150))),
        getDocs(query(collection(db, 'auditLogs'), limit(100))),
        getDocs(query(collection(db, 'siteVisits'), limit(2500))),
      ]);
      setAllUsers(uSnap.docs.map((d) => d.data() as UserProfile));
      setAllSubscriptions(sSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SubscriptionRecord, 'id'>) })));
      setAuditLogs(
        lSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))
          .sort((a, b) => (b.id > a.id ? 1 : -1)),
      );
      setSiteVisits(
        vSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SiteVisitEvent, 'id'>) }))
          .sort((a, b) => {
            const aTs =
              a.createdAt && typeof a.createdAt === 'object' && 'seconds' in (a.createdAt as Record<string, unknown>)
                ? Number((a.createdAt as { seconds: number }).seconds)
                : 0;
            const bTs =
              b.createdAt && typeof b.createdAt === 'object' && 'seconds' in (b.createdAt as Record<string, unknown>)
                ? Number((b.createdAt as { seconds: number }).seconds)
                : 0;
            if (bTs !== aTs) return bTs - aTs;
            return b.id.localeCompare(a.id);
          }),
      );
    } catch (err) {
      console.error('Admin refresh error:', err);
      setErrorBanner('Erro ao carregar dados administrativos.');
    }
  }, [isAdmin]);

  const clearOldSiteVisits = useCallback(
    async (daysToKeep: number): Promise<number> => {
      if (!isAdmin) return 0;
      const cutoffDate = addDaysISO(new Date(), -Math.max(1, daysToKeep));
      const toDelete = siteVisits.filter((v) => v.dateKey < cutoffDate);
      if (toDelete.length === 0) return 0;

      let deleted = 0;
      const CHUNK = 400;
      for (let i = 0; i < toDelete.length; i += CHUNK) {
        const slice = toDelete.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        slice.forEach((item) => {
          batch.delete(doc(db, 'siteVisits', item.id));
        });
        await batch.commit();
        deleted += slice.length;
      }

      const deletedSet = new Set(toDelete.map((d) => d.id));
      setSiteVisits((prev) => prev.filter((item) => !deletedSet.has(item.id)));
      await writeAuditLog(
        'CLEAR_OLD_VISITS',
        'siteVisits',
        `before_${cutoffDate}`,
        `Removidos ${deleted} registros de tráfego anteriores a ${cutoffDate}.`,
      );
      return deleted;
    },
    [isAdmin, siteVisits, writeAuditLog],
  );

  // Auth listener & profile hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setAnswers([]);
        setFavorites([]);
        setMockAttempts([]);
        setStudyPlan(null);
        setStudyTasks([]);
        setPremiumEntitlementToken(null);
        await loadCatalogs(false, false);
        setAuthReady(true);
        return;
      }

      setLoadingData(true);
      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        const userIsBootstrappedAdmin = Boolean(user.emailVerified && user.email === ADMIN_EMAIL);

        let loadedProfile: UserProfile;
        if (!snap.exists()) {
          const newProfile: UserProfile = {
            uid: user.uid,
            displayName: (user.displayName || user.email?.split('@')[0] || 'Estudante OAB').slice(0, 120),
            email: (user.email || 'aluno@treinodaoab.com.br').slice(0, 160),
            photoURL: (user.photoURL || '').slice(0, 500),
            role: userIsBootstrappedAdmin ? 'admin' : 'student',
            plan: userIsBootstrappedAdmin ? 'premium' : 'free',
            subscriptionStatus: userIsBootstrappedAdmin ? 'active' : 'none',
            dailyGoal: 20,
            streakDays: 1,
            lastStudyDate: new Date().toISOString().slice(0, 10),
            xpPoints: 0,
            totalAnswered: 0,
            totalCorrect: 0,
            examTargetDate: CURATED_OAB_CALENDAR[0].firstPhaseDate,
            blocked: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
          loadedProfile = newProfile;
        } else {
          loadedProfile = snap.data() as UserProfile;
          // Auto-enforce expiration if subscription period ended
          if (
            loadedProfile.plan === 'premium' &&
            loadedProfile.role !== 'admin' &&
            loadedProfile.subscriptionEndsAt &&
            new Date(loadedProfile.subscriptionEndsAt).getTime() <= Date.now()
          ) {
            const subRef = doc(db, 'subscriptions', user.uid);
            const existingSubSnap = await getDoc(subRef);
            const batch = writeBatch(db);
            if (existingSubSnap.exists()) {
              batch.update(subRef, {
                plan: 'free',
                status: 'expired',
                amountBRL: 0,
                endsAt: loadedProfile.subscriptionEndsAt,
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(subRef, {
                userId: user.uid,
                userEmail: loadedProfile.email,
                plan: 'free',
                status: 'expired',
                provider: 'mercadopago',
                amountBRL: 0,
                startsAt: loadedProfile.subscriptionEndsAt,
                endsAt: loadedProfile.subscriptionEndsAt,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            batch.update(userRef, {
              plan: 'free',
              subscriptionStatus: 'expired',
              updatedAt: serverTimestamp(),
            });
            await batch.commit();
            loadedProfile = { ...loadedProfile, plan: 'free', subscriptionStatus: 'expired' };
          }
        }

        setProfile(loadedProfile);
        const effectiveAdmin = userIsBootstrappedAdmin || loadedProfile.role === 'admin';
        const effectivePremium =
          effectiveAdmin ||
          (loadedProfile.plan === 'premium' &&
            !loadedProfile.blocked &&
            (loadedProfile.subscriptionStatus === 'active' ||
              (loadedProfile.subscriptionStatus === 'canceled' &&
                Boolean(
                  loadedProfile.subscriptionEndsAt &&
                    new Date(loadedProfile.subscriptionEndsAt).getTime() > Date.now(),
                ))));

        await Promise.all([
          loadStudentData(user.uid, loadedProfile),
          loadCatalogs(effectiveAdmin, effectivePremium),
        ]);
      } catch (err) {
        console.error('Auth hydration error:', err);
        setErrorBanner('Não foi possível sincronizar seu perfil agora. Tente atualizar a página.');
      } finally {
        setLoadingData(false);
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, [loadCatalogs, loadStudentData]);

  const loginWithGoogle = useCallback(async () => {
    setErrorBanner(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao entrar com Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorBanner('Não foi possível concluir o login com Google. Verifique se pop-ups estão permitidos.');
      }
    }
  }, []);

  const logout = useCallback(async () => {
    await logOut();
  }, []);

  const recordAnswer = useCallback(
    async (question: Question, selectedOption: 'A' | 'B' | 'C' | 'D') => {
      const isCorrect = selectedOption === question.correctOption;
      if (!firebaseUser || !profile) return isCorrect;

      const today = new Date().toISOString().slice(0, 10);
      const existingAns = answers.find((a) => a.questionId === question.id);
      const nextReviewDate = addDaysISO(new Date(), isCorrect ? 7 : 1);
      const answerRef = doc(db, 'users', firebaseUser.uid, 'answers', question.id);

      try {
        if (existingAns) {
          await updateDoc(answerRef, {
            selectedOption,
            isCorrect,
            inErrorBook: isCorrect ? existingAns.inErrorBook : true,
            reviewStage: isCorrect ? Math.min(5, existingAns.reviewStage + 1) : 1,
            nextReviewDate,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(answerRef, {
            userId: firebaseUser.uid,
            questionId: question.id,
            discipline: question.discipline.slice(0, 80),
            subject: question.subject.slice(0, 140),
            selectedOption,
            isCorrect,
            inErrorBook: !isCorrect,
            reviewStage: isCorrect ? 2 : 1,
            nextReviewDate,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const updatedAnswer: StudentAnswer = {
          id: question.id,
          userId: firebaseUser.uid,
          questionId: question.id,
          discipline: question.discipline,
          subject: question.subject,
          selectedOption,
          isCorrect,
          inErrorBook: existingAns ? (isCorrect ? existingAns.inErrorBook : true) : !isCorrect,
          reviewStage: existingAns ? (isCorrect ? Math.min(5, existingAns.reviewStage + 1) : 1) : isCorrect ? 2 : 1,
          nextReviewDate,
        };

        const mergedAnswers = [updatedAnswer, ...answers.filter((a) => a.questionId !== question.id)];
        const exactTotalAnswered = mergedAnswers.length;
        const exactTotalCorrect = mergedAnswers.filter((a) => a.isCorrect).length;

        const yesterday = addDaysISO(new Date(), -1);
        const nextStreak =
          profile.lastStudyDate === today
            ? profile.streakDays
            : profile.lastStudyDate === yesterday
            ? profile.streakDays + 1
            : 1;
        const xpGain = isCorrect ? 15 : 5;

        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          totalAnswered: exactTotalAnswered,
          totalCorrect: exactTotalCorrect,
          xpPoints: profile.xpPoints + xpGain,
          streakDays: nextStreak,
          lastStudyDate: today,
          updatedAt: serverTimestamp(),
        });

        setProfile((prev) =>
          prev
            ? {
                ...prev,
                totalAnswered: exactTotalAnswered,
                totalCorrect: exactTotalCorrect,
                xpPoints: prev.xpPoints + xpGain,
                streakDays: nextStreak,
                lastStudyDate: today,
              }
            : prev,
        );

        setAnswers(mergedAnswers);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/answers/${question.id}`);
      }
      return isCorrect;
    },
    [answers, firebaseUser, profile],
  );

  const recordAnswersBatch = useCallback(
    async (entries: Array<{ question: Question; selectedOption: 'A' | 'B' | 'C' | 'D' }>) => {
      if (!firebaseUser || !profile || entries.length === 0) return;

      const today = new Date().toISOString().slice(0, 10);
      const existingMap = new Map<string, StudentAnswer>(answers.map((a) => [a.questionId, a]));

      // Deduplicate by questionId (last entry wins)
      const deduped = new Map<string, { question: Question; selectedOption: 'A' | 'B' | 'C' | 'D' }>();
      entries.forEach((e) => deduped.set(e.question.id, e));
      const uniqueEntries = Array.from(deduped.values());

      let xpGain = 0;
      const nextMap = new Map<string, StudentAnswer>(existingMap);

      try {
        const CHUNK_SIZE = 25;
        for (let offset = 0; offset < uniqueEntries.length; offset += CHUNK_SIZE) {
          const chunk = uniqueEntries.slice(offset, offset + CHUNK_SIZE);
          const batch = writeBatch(db);

          for (const { question, selectedOption } of chunk) {
            const isCorrect = selectedOption === question.correctOption;
            const existingAns = existingMap.get(question.id);
            const nextReviewDate = addDaysISO(new Date(), isCorrect ? 7 : 1);
            const answerRef = doc(db, 'users', firebaseUser.uid, 'answers', question.id);
            xpGain += isCorrect ? 15 : 5;

            const updatedAnswer: StudentAnswer = {
              id: question.id,
              userId: firebaseUser.uid,
              questionId: question.id,
              discipline: question.discipline.slice(0, 80),
              subject: question.subject.slice(0, 140),
              selectedOption,
              isCorrect,
              inErrorBook: existingAns ? (isCorrect ? existingAns.inErrorBook : true) : !isCorrect,
              reviewStage: existingAns ? (isCorrect ? Math.min(5, existingAns.reviewStage + 1) : 1) : isCorrect ? 2 : 1,
              nextReviewDate,
            };
            nextMap.set(question.id, updatedAnswer);

            if (existingAns) {
              batch.update(answerRef, {
                selectedOption,
                isCorrect,
                inErrorBook: updatedAnswer.inErrorBook,
                reviewStage: updatedAnswer.reviewStage,
                nextReviewDate,
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(answerRef, {
                userId: firebaseUser.uid,
                questionId: question.id,
                discipline: updatedAnswer.discipline,
                subject: updatedAnswer.subject,
                selectedOption,
                isCorrect,
                inErrorBook: updatedAnswer.inErrorBook,
                reviewStage: updatedAnswer.reviewStage,
                nextReviewDate,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }

          await batch.commit();
        }

        const mergedAnswers = Array.from(nextMap.values());
        const exactTotalAnswered = mergedAnswers.length;
        const exactTotalCorrect = mergedAnswers.filter((a) => a.isCorrect).length;

        const yesterday = addDaysISO(new Date(), -1);
        const nextStreak =
          profile.lastStudyDate === today
            ? profile.streakDays
            : profile.lastStudyDate === yesterday
            ? profile.streakDays + 1
            : 1;

        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          totalAnswered: exactTotalAnswered,
          totalCorrect: exactTotalCorrect,
          xpPoints: profile.xpPoints + xpGain,
          streakDays: nextStreak,
          lastStudyDate: today,
          updatedAt: serverTimestamp(),
        });

        setProfile((prev) =>
          prev
            ? {
                ...prev,
                totalAnswered: exactTotalAnswered,
                totalCorrect: exactTotalCorrect,
                xpPoints: prev.xpPoints + xpGain,
                streakDays: nextStreak,
                lastStudyDate: today,
              }
            : prev,
        );
        setAnswers(mergedAnswers);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/answers`);
      }
    },
    [answers, firebaseUser, profile],
  );

  const toggleErrorBook = useCallback(
    async (question: Question, forceState?: boolean) => {
      if (!firebaseUser) return;
      const existingAns = answers.find((a) => a.questionId === question.id);
      const nextInError = forceState !== undefined ? forceState : !(existingAns?.inErrorBook ?? false);
      const answerRef = doc(db, 'users', firebaseUser.uid, 'answers', question.id);

      try {
        if (existingAns) {
          await updateDoc(answerRef, {
            inErrorBook: nextInError,
            nextReviewDate: addDaysISO(new Date(), 1),
            updatedAt: serverTimestamp(),
          });
          setAnswers((prev) =>
            prev.map((a) => (a.questionId === question.id ? { ...a, inErrorBook: nextInError } : a)),
          );
        } else {
          const created: StudentAnswer = {
            id: question.id,
            userId: firebaseUser.uid,
            questionId: question.id,
            discipline: question.discipline.slice(0, 80),
            subject: question.subject.slice(0, 140),
            selectedOption: question.correctOption,
            isCorrect: false,
            inErrorBook: true,
            reviewStage: 1,
            nextReviewDate: addDaysISO(new Date(), 1),
          };
          await setDoc(answerRef, {
            userId: created.userId,
            questionId: created.questionId,
            discipline: created.discipline,
            subject: created.subject,
            selectedOption: created.selectedOption,
            isCorrect: created.isCorrect,
            inErrorBook: created.inErrorBook,
            reviewStage: created.reviewStage,
            nextReviewDate: created.nextReviewDate,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setAnswers((prev) => [created, ...prev]);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/answers/${question.id}`);
      }
    },
    [answers, firebaseUser],
  );

  const advanceReviewStage = useCallback(
    async (answer: StudentAnswer, remembered: boolean) => {
      if (!firebaseUser) return;
      const nextStage = remembered ? Math.min(5, answer.reviewStage + 1) : 1;
      const daysAhead = remembered ? SPACED_INTERVALS[Math.min(nextStage - 1, SPACED_INTERVALS.length - 1)] : 1;
      const nextReviewDate = addDaysISO(new Date(), daysAhead);
      const ref = doc(db, 'users', firebaseUser.uid, 'answers', answer.questionId);
      try {
        await updateDoc(ref, {
          reviewStage: nextStage,
          nextReviewDate,
          inErrorBook: nextStage < 5,
          updatedAt: serverTimestamp(),
        });
        setAnswers((prev) =>
          prev.map((a) =>
            a.questionId === answer.questionId
              ? { ...a, reviewStage: nextStage, nextReviewDate, inErrorBook: nextStage < 5 }
              : a,
          ),
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/answers/${answer.questionId}`);
      }
    },
    [firebaseUser],
  );

  const toggleFavorite = useCallback(
    async (question: Question) => {
      if (!firebaseUser) return;
      const existsFav = favorites.some((f) => f.questionId === question.id);
      const favRef = doc(db, 'users', firebaseUser.uid, 'favorites', question.id);
      try {
        if (existsFav) {
          await deleteDoc(favRef);
          setFavorites((prev) => prev.filter((f) => f.questionId !== question.id));
        } else {
          const fav: FavoriteQuestion = {
            id: question.id,
            userId: firebaseUser.uid,
            questionId: question.id,
            discipline: question.discipline.slice(0, 80),
            subject: question.subject.slice(0, 140),
          };
          await setDoc(favRef, {
            userId: firebaseUser.uid,
            questionId: question.id,
            discipline: fav.discipline,
            subject: fav.subject,
            createdAt: serverTimestamp(),
          });
          setFavorites((prev) => [fav, ...prev]);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/favorites/${question.id}`);
      }
    },
    [favorites, firebaseUser],
  );

  const saveMockAttempt = useCallback(
    async (attempt: Omit<MockAttempt, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
      if (!firebaseUser || !profile) return;
      const attemptId = `att_${Date.now()}`;
      const ref = doc(db, 'users', firebaseUser.uid, 'mockAttempts', attemptId);
      try {
        await setDoc(ref, {
          userId: firebaseUser.uid,
          mockId: attempt.mockId,
          title: attempt.title.slice(0, 180),
          mode: attempt.mode.slice(0, 40),
          status: attempt.status,
          totalQuestions: attempt.totalQuestions,
          correctCount: attempt.correctCount,
          wrongCount: attempt.wrongCount,
          scorePercent: attempt.scorePercent,
          durationSeconds: attempt.durationSeconds,
          disciplineStats: attempt.disciplineStats || {},
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const newAttempt: MockAttempt = {
          ...attempt,
          id: attemptId,
          userId: firebaseUser.uid,
        };
        setMockAttempts((prev) => [newAttempt, ...prev]);

        const xpBonus = 100 + attempt.correctCount * 10;
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          xpPoints: profile.xpPoints + xpBonus,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => (prev ? { ...prev, xpPoints: prev.xpPoints + xpBonus } : prev));
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/mockAttempts/${attemptId}`);
      }
    },
    [firebaseUser, profile],
  );

  const generateStudyPlan = useCallback(
    async (modality: 45 | 90 | 120, hoursPerDay: number, examDate: string) => {
      if (!firebaseUser) return;
      const planId = 'active_plan';
      const totalDaysToGenerate = modality === 45 ? 21 : modality === 90 ? 28 : 35;

      // Weight disciplines prioritizing weak performance + OAB edital weight
      const errorCounts = new Map<string, number>();
      answers.forEach((a) => {
        if (!a.isCorrect) errorCounts.set(a.discipline, (errorCounts.get(a.discipline) || 0) + 1);
      });

      const rankedDisciplines = [...OAB_DISCIPLINES].sort((a, b) => {
        const scoreA = a.editalWeight * 2 + (errorCounts.get(a.name) || 0) * 3;
        const scoreB = b.editalWeight * 2 + (errorCounts.get(b.name) || 0) * 3;
        return scoreB - scoreA;
      });

      const batch = writeBatch(db);
      // Clean existing tasks first
      studyTasks.forEach((t) => {
        batch.delete(doc(db, 'users', firebaseUser.uid, 'studyTasks', t.id));
      });

      const planPayload: StudyPlan = {
        id: planId,
        userId: firebaseUser.uid,
        modality,
        hoursPerDay,
        examDate,
        completedTasks: 0,
        totalTasks: totalDaysToGenerate,
      };

      batch.set(doc(db, 'users', firebaseUser.uid, 'studyPlans', planId), {
        userId: firebaseUser.uid,
        modality,
        hoursPerDay,
        examDate,
        completedTasks: 0,
        totalTasks: totalDaysToGenerate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const generatedTasks: StudyTask[] = [];
      const today = new Date();
      for (let i = 0; i < totalDaysToGenerate; i++) {
        const disc = rankedDisciplines[i % rankedDisciplines.length];
        const isSimuladoDay = (i + 1) % 7 === 0;
        const taskId = `day_${String(i + 1).padStart(3, '0')}`;
        const scheduledDate = addDaysISO(today, i);
        const questionsTarget = Math.min(80, Math.max(10, Math.round(hoursPerDay * (isSimuladoDay ? 15 : 8))));

        const task: StudyTask = {
          id: taskId,
          userId: firebaseUser.uid,
          planId,
          dayNumber: i + 1,
          scheduledDate,
          discipline: isSimuladoDay ? 'Simulado Geral + Ética' : disc.name,
          theoryTopic: isSimuladoDay
            ? `Revisão integrada e diagnóstico de simulado (Semana ${Math.ceil((i + 1) / 7)})`
            : `Estudo dirigido de ${disc.name} — pontos de maior cobrança FGV`,
          legislationReading: isSimuladoDay
            ? 'Lei nº 8.906/1994 (Art. 7º e Art. 34) + Súmulas selecionadas'
            : `Leitura ativa da lei seca: ${disc.keyLegislation}`,
          questionsTarget,
          reviewTopic: i > 0 ? `Revisão espaçada (D+1/D+7): ${rankedDisciplines[(i - 1) % rankedDisciplines.length].name}` : 'Diagnóstico inicial de base',
          practicalActivity: isSimuladoDay
            ? 'Resolver simulado cronometrado e alimentar o Caderno de Erros'
            : `Resolver ${questionsTarget} questões comentadas e anotar 3 artigos-chave`,
          completed: false,
        };
        generatedTasks.push(task);

        batch.set(doc(db, 'users', firebaseUser.uid, 'studyTasks', taskId), {
          userId: firebaseUser.uid,
          planId,
          dayNumber: task.dayNumber,
          scheduledDate: task.scheduledDate,
          discipline: task.discipline.slice(0, 80),
          theoryTopic: task.theoryTopic.slice(0, 240),
          legislationReading: task.legislationReading.slice(0, 240),
          questionsTarget: task.questionsTarget,
          reviewTopic: (task.reviewTopic || '').slice(0, 240),
          practicalActivity: (task.practicalActivity || '').slice(0, 240),
          completed: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        setStudyPlan(planPayload);
        setStudyTasks(generatedTasks);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/studyPlans/${planId}`);
      }
    },
    [answers, firebaseUser, studyTasks],
  );

  const toggleStudyTask = useCallback(
    async (task: StudyTask) => {
      if (!firebaseUser || !studyPlan) return;
      const nextCompleted = !task.completed;
      const nextCount = Math.max(0, studyPlan.completedTasks + (nextCompleted ? 1 : -1));
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', firebaseUser.uid, 'studyTasks', task.id), {
        completed: nextCompleted,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', firebaseUser.uid, 'studyPlans', studyPlan.id), {
        completedTasks: nextCount,
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
        setStudyTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed: nextCompleted } : t)));
        setStudyPlan((prev) => (prev ? { ...prev, completedTasks: nextCount } : prev));
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/studyTasks/${task.id}`);
      }
    },
    [firebaseUser, studyPlan],
  );

  const recalculateDelayedTasks = useCallback(async () => {
    if (!firebaseUser || studyTasks.length === 0) return;
    const today = new Date();
    const pending = studyTasks.filter((t) => !t.completed);
    if (pending.length === 0) return;

    const batch = writeBatch(db);
    const updatedMap = new Map<string, string>();
    pending.forEach((task, idx) => {
      const newDate = addDaysISO(today, idx);
      updatedMap.set(task.id, newDate);
      batch.update(doc(db, 'users', firebaseUser.uid, 'studyTasks', task.id), {
        scheduledDate: newDate,
        updatedAt: serverTimestamp(),
      });
    });

    try {
      await batch.commit();
      setStudyTasks((prev) =>
        prev.map((t) => (updatedMap.has(t.id) ? { ...t, scheduledDate: updatedMap.get(t.id)! } : t)),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/studyTasks`);
    }
  }, [firebaseUser, studyTasks]);

  const updateProfileSettings = useCallback(
    async (updates: { displayName?: string; dailyGoal?: number; examTargetDate?: string }) => {
      if (!firebaseUser || !profile) return;
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.displayName) payload.displayName = updates.displayName.trim().slice(0, 120);
      if (updates.dailyGoal) payload.dailyGoal = Math.min(300, Math.max(5, updates.dailyGoal));
      if (updates.examTargetDate) payload.examTargetDate = updates.examTargetDate.slice(0, 20);
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), payload);
        setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, profile],
  );

  const activatePremiumSubscription = useCallback(
    async (paymentId: string, mode: 'live' | 'sandbox') => {
      if (!firebaseUser || !profile) return { ok: false, error: 'Faça login para assinar.' };
      try {
        const res = await authFetch('/api/mercadopago/verify-payment', {
          method: 'POST',
          body: JSON.stringify({ paymentId, mode }),
        });
        const data = (await res.json()) as {
          verified?: boolean;
          endsAt?: string;
          startsAt?: string;
          entitlementToken?: string;
          error?: string;
        };
        if (!res.ok || !data.verified || !data.endsAt) {
          return { ok: false, error: data.error || 'Pagamento não verificado pelo servidor.' };
        }

        if (data.entitlementToken) {
          setPremiumEntitlementToken(data.entitlementToken);
        }

        const subRef = doc(db, 'subscriptions', firebaseUser.uid);
        const existingSub = await getDoc(subRef);
        const batch = writeBatch(db);
        if (existingSub.exists()) {
          batch.update(subRef, {
            plan: 'premium',
            status: 'active',
            paymentId,
            amountBRL: 9.9,
            startsAt: data.startsAt || new Date().toISOString(),
            endsAt: data.endsAt,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(subRef, {
            userId: firebaseUser.uid,
            userEmail: profile.email,
            plan: 'premium',
            status: 'active',
            provider: mode === 'live' ? 'mercadopago' : 'mercadopago_sandbox',
            paymentId,
            amountBRL: 9.9,
            startsAt: data.startsAt || new Date().toISOString(),
            endsAt: data.endsAt,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'users', firebaseUser.uid), {
          plan: 'premium',
          subscriptionStatus: 'active',
          subscriptionEndsAt: data.endsAt,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        setProfile((prev) =>
          prev
            ? {
                ...prev,
                plan: 'premium',
                subscriptionStatus: 'active',
                subscriptionEndsAt: data.endsAt,
              }
            : prev,
        );
        await loadCatalogs(isAdmin, true);
        return { ok: true };
      } catch (err) {
        console.error('Subscription activation error:', err);
        return { ok: false, error: 'Erro ao ativar assinatura Premium.' };
      }
    },
    [firebaseUser, isAdmin, loadCatalogs, profile],
  );

  const cancelPremiumSubscription = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    const subRef = doc(db, 'subscriptions', firebaseUser.uid);
    const existingSub = await getDoc(subRef);
    const endsAt = profile.subscriptionEndsAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const batch = writeBatch(db);
    if (existingSub.exists()) {
      batch.update(subRef, {
        status: 'canceled',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(subRef, {
        userId: firebaseUser.uid,
        userEmail: profile.email,
        plan: 'premium',
        status: 'canceled',
        provider: 'mercadopago',
        amountBRL: 9.9,
        startsAt: new Date().toISOString(),
        endsAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'users', firebaseUser.uid), {
      plan: 'premium',
      subscriptionStatus: 'canceled',
      subscriptionEndsAt: endsAt,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      setProfile((prev) =>
        prev ? { ...prev, subscriptionStatus: 'canceled', subscriptionEndsAt: endsAt } : prev,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
    }
  }, [firebaseUser, profile]);

  // Admin Operations
  const seedInitialFirestoreCatalog = useCallback(async () => {
    if (!isAdmin) return 0;
    const batch = writeBatch(db);
    let count = 0;

    const seedQuestions = CURATED_QUESTIONS.slice(0, 10);
    const existingSnaps = await Promise.all(seedQuestions.map((q) => getDoc(doc(db, 'questions', q.id))));

    seedQuestions.forEach((q, idx) => {
      const existingSnap = existingSnaps[idx];
      batch.set(doc(db, 'questions', q.id), {
        discipline: q.discipline,
        subject: q.subject,
        subsubject: q.subsubject || '',
        board: q.board,
        examNumber: q.examNumber || '',
        year: q.year,
        difficulty: q.difficulty,
        questionType: q.questionType || 'Caso Concreto',
        reviewStatus: q.reviewStatus || 'revisada',
        isFree: q.isFree,
        isDemo: true,
        published: q.published,
        statement: q.statement,
        alternatives: q.alternatives,
        correctOption: q.correctOption,
        explanation: q.explanation,
        wrongAlternativesAnalysis: q.wrongAlternativesAnalysis || '',
        legalBasis: q.legalBasis,
        lawArticle: q.lawArticle,
        jurisprudence: q.jurisprudence || '',
        memoryTip: q.memoryTip || '',
        originReference: q.originReference || '',
        version: existingSnap.exists() ? Number((existingSnap.data().version || 1) + 1) : q.version,
        createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;
    });

    CURATED_OAB_CALENDAR.forEach((c) => {
      batch.set(doc(db, 'oabCalendar', c.id), {
        editionName: c.editionName,
        editionNumber: c.editionNumber,
        editalDate: c.editalDate || '',
        registrationStart: c.registrationStart || '',
        registrationEnd: c.registrationEnd || '',
        registrationNote: c.registrationNote || '',
        firstPhaseDate: c.firstPhaseDate,
        secondPhaseDate: c.secondPhaseDate || '',
        gabaritoDate: c.gabaritoDate || '',
        preliminaryResultDate: c.preliminaryResultDate || '',
        appealsDeadline: c.appealsDeadline || '',
        finalResultDate: c.finalResultDate || '',
        reaproveitamentoNotes: c.reaproveitamentoNotes || '',
        statusNote: c.statusNote || '',
        officialSourceUrl: c.officialSourceUrl,
        isFeatured: c.isFeatured,
        updatedAt: serverTimestamp(),
      });
      count++;
    });

    await batch.commit();
    await writeAuditLog('SEED_CATALOG', 'system', 'initial_seed', `Publicados ${count} registros iniciais no Firestore.`);
    await loadCatalogs(true, true);
    return count;
  }, [isAdmin, loadCatalogs, writeAuditLog]);

  const saveQuestion = useCallback(
    async (q: Omit<Question, 'createdAt' | 'updatedAt'>) => {
      if (!isAdmin) return;
      const ref = doc(db, 'questions', q.id);
      const existing = await getDoc(ref);
      const payload = {
        discipline: q.discipline.slice(0, 80),
        subject: q.subject.slice(0, 140),
        subsubject: (q.subsubject || '').slice(0, 140),
        board: q.board.slice(0, 40),
        examNumber: (q.examNumber || '').slice(0, 40),
        year: Number(q.year),
        difficulty: q.difficulty,
        questionType: (q.questionType || 'Caso Concreto').slice(0, 60),
        reviewStatus: q.reviewStatus || 'revisada',
        isFree: Boolean(q.isFree),
        isDemo: Boolean(q.isDemo),
        published: Boolean(q.published),
        statement: q.statement.slice(0, 4000),
        alternatives: q.alternatives,
        correctOption: q.correctOption,
        explanation: q.explanation.slice(0, 4000),
        wrongAlternativesAnalysis: (q.wrongAlternativesAnalysis || '').slice(0, 3000),
        legalBasis: q.legalBasis.slice(0, 1000),
        lawArticle: q.lawArticle.slice(0, 300),
        jurisprudence: (q.jurisprudence || '').slice(0, 1000),
        memoryTip: (q.memoryTip || '').slice(0, 800),
        originReference: (q.originReference || '').slice(0, 200),
        version: existing.exists() ? Number((existing.data().version || 1) + 1) : 1,
        createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      await writeAuditLog(existing.exists() ? 'UPDATE_QUESTION' : 'CREATE_QUESTION', 'questions', q.id, `${q.discipline} — ${q.subject}`);
      await loadCatalogs(true, true);
    },
    [isAdmin, loadCatalogs, writeAuditLog],
  );

  const saveQuestionsBatch = useCallback(
    async (
      items: Array<Omit<Question, 'createdAt' | 'updatedAt'>>,
      onProgress?: (done: number, total: number) => void,
    ) => {
      if (!isAdmin || items.length === 0) return;
      // Map existing Firestore questions so updates preserve immutable createdAt (required by firestore.rules)
      const existingMap = new Map(dbQuestions.map((dq) => [dq.id, dq]));
      const CHUNK_SIZE = 250;
      let done = 0;
      for (let i = 0; i < items.length; i += CHUNK_SIZE) {
        const chunk = items.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const q of chunk) {
          const ref = doc(db, 'questions', q.id);
          const existing = existingMap.get(q.id);
          const basePayload = {
            discipline: q.discipline.slice(0, 80),
            subject: q.subject.slice(0, 140),
            subsubject: (q.subsubject || '').slice(0, 140),
            board: q.board.slice(0, 40),
            examNumber: (q.examNumber || '').slice(0, 40),
            year: Number(q.year),
            difficulty: q.difficulty,
            questionType: (q.questionType || 'Caso Concreto').slice(0, 60),
            reviewStatus: q.reviewStatus || 'revisada',
            isFree: Boolean(q.isFree),
            isDemo: Boolean(q.isDemo),
            published: Boolean(q.published),
            statement: q.statement.slice(0, 4000),
            alternatives: q.alternatives,
            correctOption: q.correctOption,
            explanation: q.explanation.slice(0, 4000),
            wrongAlternativesAnalysis: (q.wrongAlternativesAnalysis || '').slice(0, 3000),
            legalBasis: q.legalBasis.slice(0, 1000),
            lawArticle: q.lawArticle.slice(0, 300),
            jurisprudence: (q.jurisprudence || '').slice(0, 1000),
            memoryTip: (q.memoryTip || '').slice(0, 800),
            originReference: (q.originReference || '').slice(0, 200),
            version: existing ? Number((existing.version || 1) + 1) : 1,
            updatedAt: serverTimestamp(),
          };
          if (existing) {
            batch.update(ref, basePayload);
          } else {
            batch.set(ref, {
              ...basePayload,
              createdAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
        done += chunk.length;
        onProgress?.(done, items.length);
      }
      await writeAuditLog(
        'BATCH_SYNC_QUESTIONS',
        'questions',
        `batch_${Date.now()}`,
        `Sincronização em lote de ${items.length} questões (${items[0]?.examNumber || 'Banco OAB'}).`,
      );
      await loadCatalogs(true, true);
    },
    [dbQuestions, isAdmin, loadCatalogs, writeAuditLog],
  );

  const pruneDeletedIdsFromMockExams = useCallback(
    async (removedIds: Set<string>) => {
      if (removedIds.size === 0) return;
      const affectedMocks = dbMockExams.filter((m) => m.questionIds.some((qid) => removedIds.has(qid)));
      if (affectedMocks.length === 0) return;

      for (const m of affectedMocks) {
        const remainingIds = m.questionIds.filter((qid) => !removedIds.has(qid));
        try {
          if (remainingIds.length >= 1) {
            await updateDoc(doc(db, 'mockExams', m.id), {
              questionIds: remainingIds,
              version: Number((m.version || 1) + 1),
              updatedAt: serverTimestamp(),
            });
          } else {
            // Firestore rules require questionIds.size() >= 1 on update; delete empty mock exam cleanly
            await deleteDoc(doc(db, 'mockExams', m.id));
          }
        } catch (err) {
          console.error('Mock exam prune warning:', m.id, err);
        }
      }

      setDbMockExams((prev) =>
        prev
          .map((m) => {
            if (!m.questionIds.some((qid) => removedIds.has(qid))) return m;
            return { ...m, questionIds: m.questionIds.filter((qid) => !removedIds.has(qid)) };
          })
          .filter((m) => m.questionIds.length > 0),
      );
    },
    [dbMockExams],
  );

  const deleteQuestion = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      await deleteDoc(doc(db, 'questions', id));
      await pruneDeletedIdsFromMockExams(new Set([id]));
      await writeAuditLog('DELETE_QUESTION', 'questions', id, 'Questão removida do banco e simulados.');
      setDbQuestions((prev) => prev.filter((q) => q.id !== id));
    },
    [isAdmin, pruneDeletedIdsFromMockExams, writeAuditLog],
  );

  const deleteQuestionsBatch = useCallback(
    async (ids: string[]): Promise<number> => {
      if (!isAdmin || ids.length === 0) return 0;
      const uniqueIds = Array.from(new Set(ids));
      const CHUNK_SIZE = 100;
      for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
        const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const id of chunk) {
          batch.delete(doc(db, 'questions', id));
        }
        await batch.commit();
      }
      const removedSet = new Set(uniqueIds);
      await pruneDeletedIdsFromMockExams(removedSet);
      await writeAuditLog(
        'DELETE_QUESTIONS_BATCH',
        'questions',
        uniqueIds[0] || 'batch',
        `Removidas ${uniqueIds.length} questão(ões) do banco e simulados em lote.`,
      );
      setDbQuestions((prev) => prev.filter((q) => !removedSet.has(q.id)));
      return uniqueIds.length;
    },
    [isAdmin, pruneDeletedIdsFromMockExams, writeAuditLog],
  );

  const saveMockExam = useCallback(
    async (m: Omit<MockExam, 'createdAt' | 'updatedAt'>) => {
      if (!isAdmin) return;
      const ref = doc(db, 'mockExams', m.id);
      const existing = await getDoc(ref);
      await setDoc(ref, {
        title: m.title.slice(0, 180),
        category: m.category,
        examEdition: (m.examEdition || '').slice(0, 60),
        year: m.year || 2025,
        durationMinutes: Math.max(5, Math.min(1440, Number(m.durationMinutes) || 60)),
        questionIds: m.questionIds.slice(0, 2000),
        isFree: Boolean(m.isFree),
        published: Boolean(m.published),
        version: existing.exists() ? Number((existing.data().version || 1) + 1) : 1,
        createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(existing.exists() ? 'UPDATE_MOCK' : 'CREATE_MOCK', 'mockExams', m.id, m.title);
      await loadCatalogs(true, true);
    },
    [isAdmin, loadCatalogs, writeAuditLog],
  );

  const distributeQuestionsIntoAuto80Mocks = useCallback(
    async (
      rawQuestionIds: string[],
      options: {
        baseTitle?: string;
        category?: MockExam['category'];
        examEdition?: string;
        year?: number;
        isFree?: boolean;
        durationMinutes?: number;
      } = {},
    ) => {
      if (!isAdmin || rawQuestionIds.length === 0) {
        return {
          completedMocks: 0,
          createdFullMocks: 0,
          pendingRemainder: 0,
          summaryMessage: 'Nenhuma questão nova para distribuir em simulados.',
        };
      }

      const TARGET_SIZE = 80;
      const officialDuration = Math.max(5, Math.min(1440, Number(options.durationMinutes) || 300));
      const category: MockExam['category'] = options.category || 'official';
      const examEdition = (options.examEdition || 'Exame OAB').trim().slice(0, 60);
      const year = Number(options.year) || new Date().getFullYear();
      const isFree = Boolean(options.isFree);
      const cleanBaseTitle = (options.baseTitle?.trim() || 'Simulado Oficial OAB')
        .replace(/\s*\(Em formação:[^)]*\)/gi, '')
        .replace(/\s*#\d+\b/g, '')
        .replace(/\s*—\s*80\s*Questões/gi, '')
        .trim()
        .slice(0, 115);

      // Fetch fresh mockExams from Firestore so carry-over always reflects latest state
      const snap = await getDocs(query(collection(db, 'mockExams'), limit(200)));
      const existingMocks: MockExam[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MockExam, 'id'>),
      }));

      // Track question IDs already assigned to auto-80 simulados to prevent duplicate inclusion
      const autoMocks = existingMocks.filter((m) => m.id.startsWith('mock_auto80_'));
      const alreadyAssignedIds = new Set<string>();
      autoMocks.forEach((m) => m.questionIds.forEach((id) => alreadyAssignedIds.add(id)));

      const queue = Array.from(new Set(rawQuestionIds)).filter((id) => !alreadyAssignedIds.has(id));
      if (queue.length === 0) {
        return {
          completedMocks: 0,
          createdFullMocks: 0,
          pendingRemainder: 0,
          summaryMessage: 'Todas estas questões já estavam vinculadas a simulados automáticos de 80 questões.',
        };
      }

      // Compute next sequence number for newly created auto-80 simulados
      let maxSeq = autoMocks.length;
      autoMocks.forEach((m) => {
        const match = /#(\d+)/.exec(m.title);
        if (match) {
          const n = Number(match[1]);
          if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
        }
      });

      let completedMocks = 0;
      let createdFullMocks = 0;
      let pendingRemainder = 0;

      // 1) First, complete any existing incomplete auto-80 simulado(s) (< 80 questions)
      const pendingMocks = autoMocks
        .filter((m) => m.questionIds.length < TARGET_SIZE)
        .sort((a, b) => a.id.localeCompare(b.id));

      for (const pending of pendingMocks) {
        if (queue.length === 0) break;
        const needed = TARGET_SIZE - pending.questionIds.length;
        const taken = queue.splice(0, needed);
        const mergedIds = [...pending.questionIds, ...taken];
        const isNowComplete = mergedIds.length >= TARGET_SIZE;

        const basePendingTitle = pending.title
          .replace(/\s*\(Em formação:[^)]*\)/gi, '')
          .replace(/\s*—\s*80\s*Questões/gi, '')
          .trim();

        const nextTitle = isNowComplete
          ? `${basePendingTitle} — 80 Questões`.slice(0, 180)
          : `${basePendingTitle} (Em formação: ${mergedIds.length}/${TARGET_SIZE})`.slice(0, 180);

        const ref = doc(db, 'mockExams', pending.id);
        await setDoc(ref, {
          title: nextTitle,
          category: pending.category,
          examEdition: (pending.examEdition || examEdition).slice(0, 60),
          year: pending.year || year,
          durationMinutes: pending.durationMinutes || officialDuration,
          questionIds: mergedIds,
          isFree: pending.isFree,
          published: isNowComplete,
          version: Number((pending.version || 1) + 1),
          createdAt: pending.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (isNowComplete) {
          completedMocks += 1;
        } else {
          pendingRemainder = mergedIds.length;
        }
      }

      // 2) Create new complete 80-question Simulados from remaining queue
      const ts = Date.now();
      let seq = maxSeq;
      while (queue.length >= TARGET_SIZE) {
        const chunk80 = queue.splice(0, TARGET_SIZE);
        seq += 1;
        const seqLabel = String(seq).padStart(2, '0');
        const newId = `mock_auto80_${ts}_${seqLabel}`;
        const ref = doc(db, 'mockExams', newId);
        await setDoc(ref, {
          title: `${cleanBaseTitle} #${seqLabel} — 80 Questões`.slice(0, 180),
          category,
          examEdition,
          year,
          durationMinutes: officialDuration,
          questionIds: chunk80,
          isFree,
          published: true,
          version: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdFullMocks += 1;
      }

      // 3) Reserve leftover (< 80) questions in a pending draft for the next Simulado
      if (queue.length > 0) {
        seq += 1;
        const seqLabel = String(seq).padStart(2, '0');
        const newId = `mock_auto80_${ts}_${seqLabel}`;
        const ref = doc(db, 'mockExams', newId);
        await setDoc(ref, {
          title: `${cleanBaseTitle} #${seqLabel} (Em formação: ${queue.length}/${TARGET_SIZE})`.slice(0, 180),
          category,
          examEdition,
          year,
          durationMinutes: officialDuration,
          questionIds: queue,
          isFree,
          published: false,
          version: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pendingRemainder = queue.length;
      }

      const parts: string[] = [];
      if (completedMocks > 0) {
        parts.push(`${completedMocks} simulado(s) pendente(s) completado(s) para 80q e publicado(s)`);
      }
      if (createdFullMocks > 0) {
        parts.push(`${createdFullMocks} novo(s) simulado(s) completo(s) de 80q publicado(s)`);
      }
      if (pendingRemainder > 0) {
        parts.push(
          `${pendingRemainder} questão(ões) reservada(s) para o próximo simulado (${pendingRemainder}/80 — faltam ${
            TARGET_SIZE - pendingRemainder
          }q)`,
        );
      }

      const summaryMessage =
        parts.length > 0 ? parts.join(' + ') : 'Simulados de 80 questões atualizados com sucesso.';

      await writeAuditLog('AUTO_DISTRIBUTE_MOCKS_80', 'mockExams', `auto80_${ts}`, summaryMessage);
      await loadCatalogs(true, true);

      return { completedMocks, createdFullMocks, pendingRemainder, summaryMessage };
    },
    [isAdmin, loadCatalogs, writeAuditLog],
  );

  const deleteMockExam = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      await deleteDoc(doc(db, 'mockExams', id));
      await writeAuditLog('DELETE_MOCK', 'mockExams', id, 'Simulado removido.');
      setDbMockExams((prev) => prev.filter((m) => m.id !== id));
    },
    [isAdmin, writeAuditLog],
  );

  const saveCommentedExam = useCallback(
    async (e: Omit<CommentedExam, 'createdAt' | 'updatedAt'>) => {
      if (!isAdmin) return;
      const ref = doc(db, 'commentedExams', e.id);
      const existing = await getDoc(ref);
      await setDoc(ref, {
        title: e.title.slice(0, 180),
        examEdition: e.examEdition.slice(0, 60),
        year: Number(e.year),
        examType: e.examType.slice(0, 60),
        applicationDate: (e.applicationDate || '').slice(0, 20),
        pdfUrl: (e.pdfUrl || '').slice(0, 500),
        sourceAttribution: e.sourceAttribution.slice(0, 240),
        licenseNote: (e.licenseNote || '').slice(0, 400),
        summary: (e.summary || '').slice(0, 2000),
        gabaritoNotes: (e.gabaritoNotes || '').slice(0, 4000),
        published: Boolean(e.published),
        version: existing.exists() ? Number((existing.data().version || 1) + 1) : 1,
        createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(existing.exists() ? 'UPDATE_EXAM' : 'CREATE_EXAM', 'commentedExams', e.id, e.title);
      await loadCatalogs(true, true);
    },
    [isAdmin, loadCatalogs, writeAuditLog],
  );

  const deleteCommentedExam = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      await deleteDoc(doc(db, 'commentedExams', id));
      await writeAuditLog('DELETE_EXAM', 'commentedExams', id, 'Prova comentada removida.');
      setDbCommentedExams((prev) => prev.filter((e) => e.id !== id));
    },
    [isAdmin, writeAuditLog],
  );

  const saveLegalUpdate = useCallback(
    async (u: Omit<LegalUpdate, 'createdAt' | 'updatedAt'>) => {
      if (!isAdmin) return;
      const ref = doc(db, 'legalUpdates', u.id);
      const existing = await getDoc(ref);
      await setDoc(ref, {
        title: u.title.slice(0, 220),
        category: u.category,
        legalStatus: u.legalStatus,
        legalUpdatedAt: (u.legalUpdatedAt || new Date().toISOString().slice(0, 10)).slice(0, 20),
        summary: u.summary.slice(0, 800),
        contentBody: u.contentBody.slice(0, 16000),
        legalBasis: (u.legalBasis || '').slice(0, 800),
        officialSource: u.officialSource.slice(0, 240),
        sourceUrl: (u.sourceUrl || '').trim().slice(0, 500),
        oabRelevance: (u.oabRelevance || '').slice(0, 800),
        isImportant: Boolean(u.isImportant),
        isFree: Boolean(u.isFree),
        published: Boolean(u.published),
        version: existing.exists() ? Number((existing.data().version || 1) + 1) : 1,
        createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(existing.exists() ? 'UPDATE_LEGAL_NEWS' : 'PUBLISH_LEGAL_NEWS', 'legalUpdates', u.id, u.title);
      await loadCatalogs(true, true);
    },
    [isAdmin, loadCatalogs, writeAuditLog],
  );

  const deleteLegalUpdate = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      await deleteDoc(doc(db, 'legalUpdates', id));
      await writeAuditLog('DELETE_LEGAL_NEWS', 'legalUpdates', id, 'Artigo jurídico removido.');
      setDbLegalUpdates((prev) => prev.filter((u) => u.id !== id));
    },
    [isAdmin, writeAuditLog],
  );

  const saveCalendarEdition = useCallback(
    async (c: Omit<OabCalendarEdition, 'updatedAt'>) => {
      if (!isAdmin) return;
      await setDoc(doc(db, 'oabCalendar', c.id), {
        editionName: c.editionName.slice(0, 140),
        editionNumber: Number(c.editionNumber),
        editalDate: (c.editalDate || '').slice(0, 20),
        registrationStart: (c.registrationStart || '').slice(0, 20),
        registrationEnd: (c.registrationEnd || '').slice(0, 20),
        registrationNote: (c.registrationNote || '').slice(0, 120),
        firstPhaseDate: c.firstPhaseDate.slice(0, 20),
        secondPhaseDate: (c.secondPhaseDate || '').slice(0, 20),
        gabaritoDate: (c.gabaritoDate || '').slice(0, 20),
        preliminaryResultDate: (c.preliminaryResultDate || '').slice(0, 20),
        appealsDeadline: (c.appealsDeadline || '').slice(0, 40),
        finalResultDate: (c.finalResultDate || '').slice(0, 20),
        reaproveitamentoNotes: (c.reaproveitamentoNotes || '').slice(0, 240),
        statusNote: (c.statusNote || '').slice(0, 180),
        officialSourceUrl: c.officialSourceUrl.slice(0, 300),
        isFeatured: Boolean(c.isFeatured),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog('UPDATE_CALENDAR', 'oabCalendar', c.id, c.editionName);
      await loadCatalogs(true, true);
    },
    [isAdmin, loadCatalogs, writeAuditLog],
  );

  const deleteCalendarEdition = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      await deleteDoc(doc(db, 'oabCalendar', id));
      await writeAuditLog('DELETE_CALENDAR', 'oabCalendar', id, 'Edição removida do calendário OAB.');
      setDbCalendar((prev) => prev.filter((c) => c.id !== id));
    },
    [isAdmin, writeAuditLog],
  );

  const adminUpdateUserAccess = useCallback(
    async (
      targetUser: UserProfile,
      updates: {
        plan?: 'free' | 'premium';
        subscriptionStatus?: 'none' | 'active' | 'canceled' | 'expired';
        blocked?: boolean;
        subscriptionEndsAt?: string;
      },
    ) => {
      if (!isAdmin) return;
      const nextPlan = updates.plan ?? targetUser.plan;
      const nextStatus = updates.subscriptionStatus ?? targetUser.subscriptionStatus;
      const nextBlocked = updates.blocked ?? targetUser.blocked;
      const nextEndsAt =
        updates.subscriptionEndsAt ??
        (nextPlan === 'premium' ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() : '');

      await updateDoc(doc(db, 'users', targetUser.uid), {
        plan: nextPlan,
        subscriptionStatus: nextStatus,
        blocked: nextBlocked,
        subscriptionEndsAt: nextEndsAt,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(
        'ADMIN_USER_ACCESS',
        'users',
        targetUser.uid,
        `Plano=${nextPlan}, Status=${nextStatus}, Bloqueado=${nextBlocked}`,
      );
      await refreshAdminData();
    },
    [isAdmin, refreshAdminData, writeAuditLog],
  );

  return (
    <OabDataContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        isAdmin,
        isPremiumActive,
        loadingData,
        errorBanner,
        clearError: () => setErrorBanner(null),
        questions,
        mockExams,
        commentedExams,
        legalUpdates,
        calendarEditions,
        featuredEdition,
        answers,
        favorites,
        mockAttempts,
        studyPlan,
        studyTasks,
        allUsers,
        allSubscriptions,
        auditLogs,
        siteVisits,
        loginWithGoogle,
        logout,
        recordAnswer,
        recordAnswersBatch,
        toggleErrorBook,
        advanceReviewStage,
        toggleFavorite,
        saveMockAttempt,
        generateStudyPlan,
        toggleStudyTask,
        recalculateDelayedTasks,
        updateProfileSettings,
        activatePremiumSubscription,
        cancelPremiumSubscription,
        refreshAdminData,
        refreshSiteVisits,
        clearOldSiteVisits,
        seedInitialFirestoreCatalog,
        saveQuestion,
        saveQuestionsBatch,
        deleteQuestion,
        deleteQuestionsBatch,
        saveMockExam,
        distributeQuestionsIntoAuto80Mocks,
        deleteMockExam,
        saveCommentedExam,
        deleteCommentedExam,
        saveLegalUpdate,
        deleteLegalUpdate,
        saveCalendarEdition,
        deleteCalendarEdition,
        adminUpdateUserAccess,
      }}
    >
      {children}
    </OabDataContext.Provider>
  );
};

export function useOabData() {
  const ctx = useContext(OabDataContext);
  if (!ctx) throw new Error('useOabData must be used inside OabDataProvider');
  return ctx;
}
