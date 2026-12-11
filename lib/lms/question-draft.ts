export interface QuestionDraft {
  id: number | null
  question_title: string
  points: string
  options: { answer: string; correct: boolean }[]
}

/** A fresh question never inherits the previous question's correct-answer state. */
export function newQuestionDraft(): QuestionDraft {
  return {
    id: null,
    question_title: '',
    points: '1',
    options: [
      { answer: '', correct: true },
      { answer: '', correct: false },
    ],
  }
}
