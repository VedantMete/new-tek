import { Component, inject, OnInit, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AssessmentService } from '../../core/services/assessment.service';
import { SubmissionAdminService, SubmissionDetailDto } from '../../core/services/submission-admin.service';
import { AssessmentSummary } from '../../core/models/assessment.model';
import { MonacoEditorComponent } from '../../shared/monaco-editor/monaco-editor.component';

@Component({
  selector: 'app-candidate-results',
  standalone: true,
  imports: [CommonModule, MonacoEditorComponent],
  templateUrl: './candidate-results.component.html',
  styleUrl: './candidate-results.component.scss'
})
export class CandidateResultsComponent implements OnInit {
  private readonly assessmentService = inject(AssessmentService);
  private readonly submissionService = inject(SubmissionAdminService);

  assessments = signal<AssessmentSummary[]>([]);
  selectedAssessmentId = signal<number | null>(null);
  submissions = signal<SubmissionDetailDto[]>([]);
  selectedSubmission = signal<SubmissionDetailDto | null>(null);
  selectedUserId = signal<number | null>(null);
  loading = signal(false);
  
  selectedCode = computed(() => {
    const sub = this.selectedSubmission();
    return sub ? signal(sub.code) : signal('');
  });

  ngOnInit(): void {
    this.loadAssessments();
  }

  loadAssessments(): void {
    this.assessmentService.listAssessments().subscribe({
      next: (assessments: AssessmentSummary[]) => this.assessments.set(assessments),
      error: (err: unknown) => console.error('Failed to load assessments', err)
    });
  }

  selectAssessment(assessmentId: number): void {
    this.selectedAssessmentId.set(assessmentId);
    this.selectedSubmission.set(null);
    this.selectedUserId.set(null);
    this.loadSubmissions(assessmentId);
  }

  loadSubmissions(assessmentId: number): void {
    this.loading.set(true);
    this.submissionService.getSubmissionsByAssessment(assessmentId).subscribe({
      next: (submissions: SubmissionDetailDto[]) => {
        this.submissions.set(submissions);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        console.error('Failed to load submissions', err);
        this.loading.set(false);
      }
    });
  }

  viewUserSubmissions(userId: number): void {
    const assessmentId = this.selectedAssessmentId();
    if (!assessmentId) return;

    this.selectedUserId.set(userId);
    this.submissionService.getSubmissionsByUserAndAssessment(userId, assessmentId).subscribe({
      next: (submissions: SubmissionDetailDto[]) => {
        if (submissions.length > 0) {
          this.selectedSubmission.set(submissions[0]);
        }
      },
      error: (err: unknown) => {
        console.error('Failed to load user submissions', err);
      }
    });
  }

  selectSubmission(submission: SubmissionDetailDto): void {
    this.selectedSubmission.set(submission);
  }

  getStatusColor(status: string): string {
    const colors: Record<string, string> = {
      'ACCEPTED': '#4ade80',
      'PARTIAL': '#fbbf24',
      'FAILED': '#f87171',
      'ERROR': '#ef4444'
    };
    return colors[status] || '#6b7280';
  }

  formatTimestamp(timestamp: string): string {
    return new Date(timestamp).toLocaleString();
  }

  getUniqueUsers(): Array<{ userId: number; username: string; email: string; submissionCount: number }> {
    const userMap = new Map<number, { userId: number; username: string; email: string; submissionCount: number }>();
    
    this.submissions().forEach(sub => {
      const existing = userMap.get(sub.userId);
      if (existing) {
        existing.submissionCount++;
      } else {
        userMap.set(sub.userId, {
          userId: sub.userId,
          username: sub.username,
          email: sub.userEmail,
          submissionCount: 1
        });
      }
    });
    
    return Array.from(userMap.values());
  }

  getUserSubmissions(userId: number): SubmissionDetailDto[] {
    return this.submissions().filter(s => s.userId === userId);
  }
}

