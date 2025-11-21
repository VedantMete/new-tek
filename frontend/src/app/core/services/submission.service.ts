import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface SubmissionPayload {
  questionId: number;
  code: string;
  language: string;
  startedAt?: string;
}

export interface SubmissionResponse {
  submissionId: number;
  questionId: number;
  status: string;
  score: number;
  passedTestCases: number;
  totalTestCases: number;
  submittedAt: string;
  resultSummary: string;
}

@Injectable({ providedIn: 'root' })
export class SubmissionService {
  private readonly http = inject(HttpClient);

  submitSolution(assessmentId: number, payload: SubmissionPayload) {
    return this.http.post<SubmissionResponse>(
      `${environment.apiUrl}/assessments/${assessmentId}/submissions`,
      payload
    );
  }
}


