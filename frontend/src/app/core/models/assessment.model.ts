export interface ConceptWeight {
  concept: string;
  weightPercentage: number;
}

export interface TestCase {
  id?: number;
  inputPayload?: string;
  expectedOutput?: string;
  visibility?: 'PUBLIC' | 'HIDDEN';
  weight?: number;
}

export interface Question {
  id: number;
  title: string;
  prompt: string;
  starterCode?: string;
  language: string;
  timeLimitSeconds: number;
  conceptWeights: ConceptWeight[];
  testCases: TestCase[];
}

export interface AssessmentSummary {
  id: number;
  title: string;
  description: string;
  durationMinutes: number;
  difficulty?: string;
  questionCount: number;
}

export interface AssessmentDetail extends AssessmentSummary {
  createdAt: string;
  questions: Question[];
}


