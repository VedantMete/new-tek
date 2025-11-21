import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface ProctoringEventDto {
  id: number;
  userId: number;
  username: string;
  userEmail: string;
  assessmentId: number;
  assessmentTitle: string;
  submissionId: number | null;
  type: string;
  metadata: string | null;
  photoBase64: string | null;
  timestamp: string;
}

export interface UserProctoringSummaryDto {
  userId: number;
  username: string;
  email: string;
  assessmentId: number;
  assessmentTitle: string;
  events: ProctoringEventDto[];
  totalEvents: number;
}

@Injectable({ providedIn: 'root' })
export class ProctoringAdminService {
  private readonly http = inject(HttpClient);

  getProctoringSummary(assessmentId: number): Observable<UserProctoringSummaryDto[]> {
    return this.http.get<UserProctoringSummaryDto[]>(
      `${environment.apiUrl}/proctoring/assessment/${assessmentId}/summary`
    );
  }

  getEventsByAssessment(assessmentId: number): Observable<ProctoringEventDto[]> {
    return this.http.get<ProctoringEventDto[]>(
      `${environment.apiUrl}/proctoring/assessment/${assessmentId}/events`
    );
  }

  getEventsByUserAndAssessment(userId: number, assessmentId: number): Observable<ProctoringEventDto[]> {
    return this.http.get<ProctoringEventDto[]>(
      `${environment.apiUrl}/proctoring/user/${userId}/assessment/${assessmentId}/events`
    );
  }
}

