import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AssessmentDetail, AssessmentSummary } from '../models/assessment.model';

@Injectable({ providedIn: 'root' })
export class AssessmentService {
  private readonly http = inject(HttpClient);

  listAssessments() {
    return this.http.get<AssessmentSummary[]>(`${environment.apiUrl}/assessments`);
  }

  getAssessment(id: number) {
    return this.http.get<AssessmentDetail>(`${environment.apiUrl}/assessments/${id}`);
  }

  createAssessment(payload: unknown) {
    return this.http.post<AssessmentDetail>(`${environment.apiUrl}/admin/assessments`, payload);
  }

  updateAssessment(id: number, payload: unknown) {
    return this.http.put<AssessmentDetail>(`${environment.apiUrl}/admin/assessments/${id}`, payload);
  }
}


