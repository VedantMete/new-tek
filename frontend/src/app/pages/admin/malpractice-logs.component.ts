import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AssessmentService } from '../../core/services/assessment.service';
import { ProctoringAdminService, UserProctoringSummaryDto, ProctoringEventDto } from '../../core/services/proctoring-admin.service';
import { AssessmentSummary } from '../../core/models/assessment.model';

@Component({
  selector: 'app-malpractice-logs',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './malpractice-logs.component.html',
  styleUrl: './malpractice-logs.component.scss'
})
export class MalpracticeLogsComponent implements OnInit {
  private readonly assessmentService = inject(AssessmentService);
  private readonly proctoringService = inject(ProctoringAdminService);

  assessments = signal<AssessmentSummary[]>([]);
  selectedAssessmentId = signal<number | null>(null);
  proctoringSummary = signal<UserProctoringSummaryDto[]>([]);
  selectedUserEvents = signal<ProctoringEventDto[]>([]);
  selectedUserId = signal<number | null>(null);
  loading = signal(false);
  selectedPhoto = signal<string | null>(null);
  showPhotoModal = signal(false);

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
    this.selectedUserEvents.set([]);
    this.selectedUserId.set(null);
    this.loadProctoringSummary(assessmentId);
  }

  loadProctoringSummary(assessmentId: number): void {
    this.loading.set(true);
    this.proctoringService.getProctoringSummary(assessmentId).subscribe({
      next: (summary) => {
        this.proctoringSummary.set(summary);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        console.error('Failed to load proctoring summary', err);
        this.loading.set(false);
      }
    });
  }

  viewUserEvents(userId: number): void {
    const assessmentId = this.selectedAssessmentId();
    if (!assessmentId) return;

    this.selectedUserId.set(userId);
    this.proctoringService.getEventsByUserAndAssessment(userId, assessmentId).subscribe({
      next: (events) => {
        this.selectedUserEvents.set(events);
      },
      error: (err: unknown) => {
        console.error('Failed to load user events', err);
      }
    });
  }

  getEventTypeLabel(type: string): string {
    const labels: Record<string, string> = {
      'TAB_SWITCH': 'Tab Switch',
      'WINDOW_MINIMIZE': 'Window Minimize',
      'MULTIPLE_FACES': 'Multiple Faces',
      'NO_FACE_DETECTED': 'No Face Detected',
      'MOBILE_PHONE_DETECTED': 'Mobile Phone Detected',
      'LOOKING_AWAY': 'Looking Away',
      'COPY_PASTE': 'Copy/Paste',
      'CURSOR_EXIT': 'Cursor Exit',
      'NETWORK_FLUCTUATION': 'Network Issue'
    };
    return labels[type] || type;
  }

  getEventTypeColor(type: string): string {
    const colors: Record<string, string> = {
      'TAB_SWITCH': '#f87171',
      'WINDOW_MINIMIZE': '#fb923c',
      'MULTIPLE_FACES': '#ef4444',
      'NO_FACE_DETECTED': '#f59e0b',
      'MOBILE_PHONE_DETECTED': '#dc2626',
      'LOOKING_AWAY': '#f97316',
      'COPY_PASTE': '#eab308',
      'CURSOR_EXIT': '#3b82f6',
      'NETWORK_FLUCTUATION': '#8b5cf6'
    };
    return colors[type] || '#6b7280';
  }

  formatTimestamp(timestamp: string): string {
    return new Date(timestamp).toLocaleString();
  }

  getSelectedUserName(): string {
    const userId = this.selectedUserId();
    if (!userId) return 'Unknown User';
    const user = this.proctoringSummary().find(u => u.userId === userId);
    return user?.username || 'Unknown User';
  }

  getPhotoUrl(photoBase64: string | null): string {
    if (!photoBase64) return '';
    return photoBase64.startsWith('data:') 
      ? photoBase64 
      : 'data:image/jpeg;base64,' + photoBase64;
  }

  openPhotoModal(photoBase64: string): void {
    const photoUrl = this.getPhotoUrl(photoBase64);
    this.selectedPhoto.set(photoUrl);
    this.showPhotoModal.set(true);
  }

  closePhotoModal(): void {
    this.showPhotoModal.set(false);
    this.selectedPhoto.set(null);
  }
}

