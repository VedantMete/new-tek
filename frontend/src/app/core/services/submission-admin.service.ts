import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface SubmissionTestCaseResultDto {
  testCaseId: number;
  inputPayload: string | null;
  expectedOutput: string | null;
  actualOutput: string | null;
  passed: boolean;
  logs: string | null;
}

export interface SubmissionDetailDto {
  id: number;
  userId: number;
  username: string;
  userEmail: string;
  assessmentId: number;
  assessmentTitle: string;
  questionId: number;
  questionTitle: string;
  code: string;
  language: string;
  passedTestCases: number;
  totalTestCases: number;
  score: number;
  attemptNumber: number;
  startedAt: string;
  submittedAt: string;
  status: string;
  resultSummary: string;
  testCaseResults: SubmissionTestCaseResultDto[];
}

@Injectable({ providedIn: 'root' })
export class SubmissionAdminService {
  private readonly http = inject(HttpClient);

  getSubmissionsByAssessment(assessmentId: number): Observable<SubmissionDetailDto[]> {
    return this.http.get<SubmissionDetailDto[]>(
      `${environment.apiUrl}/admin/submissions/assessment/${assessmentId}`
    );
  }

  getSubmissionsByUserAndAssessment(userId: number, assessmentId: number): Observable<SubmissionDetailDto[]> {
    return this.http.get<SubmissionDetailDto[]>(
      `${environment.apiUrl}/admin/submissions/user/${userId}/assessment/${assessmentId}`
    );
  }

  getSubmissionById(submissionId: number): Observable<SubmissionDetailDto> {
    return this.http.get<SubmissionDetailDto>(
      `${environment.apiUrl}/admin/submissions/${submissionId}`
    );
  }
}

