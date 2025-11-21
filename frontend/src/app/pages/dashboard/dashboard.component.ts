import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AssessmentService } from '../../core/services/assessment.service';
import { AssessmentSummary } from '../../core/models/assessment.model';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss'
})
export class DashboardComponent {
  private readonly assessmentService = inject(AssessmentService);
  readonly authService = inject(AuthService);

  assessments = signal<AssessmentSummary[]>([]);
  loading = signal(true);
  searchTerm = '';

  constructor() {
    this.fetch();
  }

  fetch() {
    this.loading.set(true);
    this.assessmentService.listAssessments().subscribe({
      next: (data) => {
        this.assessments.set(data);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  get filteredAssessments() {
    const term = this.searchTerm.toLowerCase();
    return this.assessments().filter(
      (assessment) =>
        assessment.title.toLowerCase().includes(term) ||
        (assessment.description ?? '').toLowerCase().includes(term)
    );
  }
}


