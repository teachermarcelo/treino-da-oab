export type UserRole = 'student' | 'admin';
export type PlanType = 'free' | 'premium';
export type SubscriptionStatus = 'none' | 'active' | 'canceled' | 'expired';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: UserRole;
  plan: PlanType;
  subscriptionStatus: SubscriptionStatus;
  subscriptionEndsAt?: string;
  dailyGoal: number;
  streakDays: number;
  lastStudyDate?: string;
  xpPoints: number;
  totalAnswered: number;
  totalCorrect: number;
  examTargetDate?: string;
  blocked: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuestionAlternative {
  letter: 'A' | 'B' | 'C' | 'D';
  text: string;
}

export interface Question {
  id: string;
  discipline: string;
  subject: string;
  subsubject?: string;
  board: string;
  examNumber?: string;
  year: number;
  difficulty: 'facil' | 'media' | 'dificil';
  questionType?: string;
  reviewStatus?: 'revisada' | 'pendente' | 'atualizada';
  isFree: boolean;
  isDemo?: boolean;
  published: boolean;
  statement: string;
  alternatives: QuestionAlternative[];
  correctOption: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  wrongAlternativesAnalysis?: string;
  legalBasis: string;
  lawArticle: string;
  jurisprudence?: string;
  memoryTip?: string;
  originReference?: string;
  version: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentAnswer {
  id: string;
  userId: string;
  questionId: string;
  discipline: string;
  subject: string;
  selectedOption: 'A' | 'B' | 'C' | 'D';
  isCorrect: boolean;
  inErrorBook: boolean;
  reviewStage: number; // 0: new, 1: +1d, 2: +7d, 3: +15d, 4: +30d, 5: mastered
  nextReviewDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FavoriteQuestion {
  id: string;
  userId: string;
  questionId: string;
  discipline: string;
  subject: string;
  createdAt?: unknown;
}

export interface MockExam {
  id: string;
  title: string;
  category: 'official' | 'inedito' | 'etica';
  examEdition?: string;
  year?: number;
  durationMinutes: number;
  questionIds: string[];
  isFree: boolean;
  published: boolean;
  version: number;
  description?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MockAttempt {
  id: string;
  userId: string;
  mockId: string;
  title: string;
  mode: string;
  status: 'in_progress' | 'completed';
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  scorePercent: number;
  durationSeconds: number;
  disciplineStats?: Record<string, { total: number; correct: number }>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommentedExam {
  id: string;
  title: string;
  examEdition: string;
  year: number;
  examType: string;
  applicationDate?: string;
  pdfUrl?: string;
  sourceAttribution: string;
  licenseNote?: string;
  summary?: string;
  gabaritoNotes?: string;
  published: boolean;
  version: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyPlan {
  id: string;
  userId: string;
  modality: 45 | 90 | 120;
  hoursPerDay: number;
  examDate: string;
  completedTasks: number;
  totalTasks: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyTask {
  id: string;
  userId: string;
  planId: string;
  dayNumber: number;
  scheduledDate: string;
  discipline: string;
  theoryTopic: string;
  legislationReading: string;
  questionsTarget: number;
  reviewTopic?: string;
  practicalActivity?: string;
  completed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LegalUpdateCategory =
  | 'legislacao'
  | 'jurisprudencia'
  | 'polemicos'
  | 'artigos'
  | 'estatuto_oab';

export interface LegalUpdate {
  id: string;
  title: string;
  category: LegalUpdateCategory;
  legalStatus: 'vigente' | 'provisoria' | 'superada';
  legalUpdatedAt?: string;
  summary: string;
  contentBody: string;
  legalBasis?: string;
  officialSource: string;
  sourceUrl?: string;
  oabRelevance?: string;
  isImportant?: boolean;
  isFree: boolean;
  published: boolean;
  version: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OabCalendarEdition {
  id: string;
  editionName: string;
  editionNumber: number;
  editalDate?: string;
  registrationStart?: string;
  registrationEnd?: string;
  registrationNote?: string;
  firstPhaseDate: string;
  secondPhaseDate?: string;
  gabaritoDate?: string;
  preliminaryResultDate?: string;
  appealsDeadline?: string;
  finalResultDate?: string;
  reaproveitamentoNotes?: string;
  statusNote?: string;
  officialSourceUrl: string;
  isFeatured: boolean;
  updatedAt?: unknown;
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  userEmail: string;
  plan: PlanType;
  status: 'active' | 'canceled' | 'expired' | 'pending';
  provider: string;
  paymentId?: string;
  amountBRL: number;
  startsAt: string;
  endsAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt?: unknown;
}

export type SiteVisitEventType =
  | 'visit'
  | 'click'
  | 'login'
  | 'signup_intent'
  | 'checkout_intent';

export type DeviceCategory = 'mobile' | 'tablet' | 'desktop';

export interface SiteVisitEvent {
  id: string;
  visitorId: string;
  sessionId: string;
  dateKey: string; // YYYY-MM-DD (America/Sao_Paulo)
  eventType: SiteVisitEventType;
  page: string;
  target: string;
  source: string;
  referrer: string;
  utmCampaign: string;
  country: string;
  region: string;
  city: string;
  device: DeviceCategory;
  browser: string;
  os: string;
  isAuthenticated: boolean;
  userId: string;
  userName: string;
  userEmail: string;
  createdAt?: unknown;
}

export type StudentTab =
  | 'inicio'
  | 'questoes'
  | 'simulados'
  | 'provas'
  | 'dicas'
  | 'plano'
  | 'desempenho'
  | 'erros'
  | 'favoritos'
  | 'etica'
  | 'atualizacoes'
  | 'calendario'
  | 'professor'
  | 'assinatura'
  | 'perfil';

export type AdminTab =
  | 'visao_geral'
  | 'trafego'
  | 'usuarios'
  | 'questoes'
  | 'revisao_gabaritos'
  | 'simulados'
  | 'provas'
  | 'conteudo'
  | 'calendario'
  | 'assinaturas'
  | 'auditoria';
