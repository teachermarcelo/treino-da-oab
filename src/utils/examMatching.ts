import type { CommentedExam, Question } from '../types/oab';

function extractEditionNumber(text?: string): string | null {
  if (!text) return null;
  const ordinalMatch = text.match(/\b(\d{1,3})\s*(?:º|°|o\s+exame)/i);
  if (ordinalMatch) return ordinalMatch[1];
  const exameMatch = text.match(/exame\s*(?:de\s*ordem\s*)?(?:n[º°.]?\s*)?(\d{1,3})\b/i);
  if (exameMatch) return exameMatch[1];
  return null;
}

function extractQuestionOrderNumber(q: Question): number {
  const src = `${q.originReference || ''} ${q.examNumber || ''}`;
  const match = src.match(/\bQ(?:uest[ãa]o)?\s*#?\s*(\d{1,5})\b/i);
  if (match) return Number(match[1]);
  return Number.MAX_SAFE_INTEGER;
}

function normalizeLabel(value?: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches all questions from the bank that belong to a given CommentedExam
 * by OAB exam edition number (e.g. "47º", "42º") or normalized edition label.
 */
export function matchQuestionsForCommentedExam(
  exam: CommentedExam,
  allQuestions: Question[],
): Question[] {
  const editionNum =
    extractEditionNumber(exam.examEdition) || extractEditionNumber(exam.title);

  let matched: Question[] = [];

  if (editionNum) {
    const editionRegex = new RegExp(
      `\\b${editionNum}\\s*(?:º|°|o\\s+exame|exame)|exame\\s*(?:de\\s*ordem\\s*)?(?:n[º°.]?\\s*)?${editionNum}\\b`,
      'i',
    );
    matched = allQuestions.filter((q) => {
      const hay = `${q.examNumber || ''} ${q.originReference || ''}`;
      return editionRegex.test(hay) || (q.examNumber || '').trim() === editionNum;
    });
  } else {
    const normEdition = normalizeLabel(exam.examEdition);
    if (normEdition.length >= 4) {
      matched = allQuestions.filter((q) => {
        const qExam = normalizeLabel(q.examNumber);
        const qOrigin = normalizeLabel(q.originReference);
        return (
          (qExam.length >= 4 && (qExam.includes(normEdition) || normEdition.includes(qExam))) ||
          (qOrigin.length >= 4 && qOrigin.includes(normEdition))
        );
      });
    }
  }

  return matched.sort((a, b) => {
    const numA = extractQuestionOrderNumber(a);
    const numB = extractQuestionOrderNumber(b);
    if (numA !== numB) return numA - numB;
    return a.id.localeCompare(b.id);
  });
}
