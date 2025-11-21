import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AssessmentDetail, Question } from '../../core/models/assessment.model';
import { AssessmentService } from '../../core/services/assessment.service';
import { SubmissionService, SubmissionResponse } from '../../core/services/submission.service';
import { ProctoringService } from '../../core/services/proctoring.service';
import { CodeExecutionService } from '../../core/services/code-execution.service';
import { MonacoEditorComponent } from '../../shared/monaco-editor/monaco-editor.component';
import { WarningModalComponent } from '../../shared/warning-modal/warning-modal.component';

@Component({
  selector: 'app-assessment-workspace',
  standalone: true,
  imports: [CommonModule, MonacoEditorComponent, WarningModalComponent],
  templateUrl: './assessment-workspace.component.html',
  styleUrl: './assessment-workspace.component.scss'
})
export class AssessmentWorkspaceComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly assessmentService = inject(AssessmentService);
  private readonly submissionService = inject(SubmissionService);
  private readonly proctoringService = inject(ProctoringService);
  private readonly codeExecutionService = inject(CodeExecutionService);

  assessment = signal<AssessmentDetail | null>(null);
  currentQuestion = signal<Question | null>(null);
  codeDrafts = new Map<number, string>();
  editorCode = signal('');
  consoleLogs = signal<string[]>([]);
  submissionResult = signal<SubmissionResponse | null>(null);
  countdown = signal('00:00:00');
  isSubmitting = signal(false);
  isRunning = signal(false);
  testCaseResults = signal<Array<{
    testCaseIndex: number;
    passed: boolean;
    input: string;
    expected: string;
    actual: string;
    error?: string;
  }>>([]);
  private timerId?: number;
  private assessmentId!: number;

  // Resizable splitter
  splitPosition = signal(50); // Percentage (0-100)
  isResizing = signal(false);

  // Vertical splitter inside editor pane (editor vs console)
  editorHeight = signal(65); // percentage height for editor area
  isVerticalResizing = signal(false);

  // Proctoring signals
  showWarning = this.proctoringService.showWarning;
  warningMessage = this.proctoringService.warningMessage;
  cameraActive = this.proctoringService.cameraActive;

  ngOnInit(): void {
    this.assessmentId = Number(this.route.snapshot.paramMap.get('id'));
    
    // Load saved split position
    const savedPosition = localStorage.getItem(`split-position-${this.assessmentId}`);
    if (savedPosition) {
      this.splitPosition.set(Number(savedPosition));
    }
    
    this.assessmentService.getAssessment(this.assessmentId).subscribe((data) => {
      this.assessment.set(data);
      this.setQuestion(data.questions[0]);
      this.startTimer(data.durationMinutes);
      this.proctoringService.init(this.assessmentId);
    });
  }

  ngOnDestroy(): void {
    clearInterval(this.timerId);
    this.proctoringService.cleanup();
  }

  setQuestion(question: Question) {
    this.currentQuestion.set(question);
    const key = this.localStorageKey(question.id);
    const saved = localStorage.getItem(key) ?? question.starterCode ?? '';
    this.editorCode.set(saved);
  }

  onCodeChange(value: string) {
    this.editorCode.set(value);
    const question = this.currentQuestion();
    if (question) {
      localStorage.setItem(this.localStorageKey(question.id), value);
    }
  }

  getCurrentLanguage(): string {
    const question = this.currentQuestion();
    return question?.language?.toLowerCase() || 'java';
  }

  submitSolution() {
    const question = this.currentQuestion();
    const assessment = this.assessment();
    if (!question || !assessment) {
      return;
    }
    this.isSubmitting.set(true);
    const payload = {
      questionId: question.id,
      code: this.editorCode(),
      language: question.language,
      startedAt: new Date().toISOString()
    };

    this.submissionService.submitSolution(assessment.id, payload).subscribe({
      next: (result) => {
        this.submissionResult.set(result);
        this.consoleLogs.set([
          `Submitted at ${new Date(result.submittedAt).toLocaleTimeString()}`,
          result.resultSummary,
          `Score: ${result.score.toFixed(1)}%`,
          `Status: ${result.status}`
        ]);
        this.proctoringService.init(assessment.id, result.submissionId);
        this.isSubmitting.set(false);
        
        // Redirect to dashboard after 2 seconds
        setTimeout(() => {
          this.router.navigate(['/dashboard']);
        }, 2000);
      },
      error: (err) => {
        this.consoleLogs.set([err.error?.error ?? 'Submission failed']);
        this.isSubmitting.set(false);
      }
    });
  }

  async runCode() {
    const question = this.currentQuestion();
    if (!question) {
      return;
    }

    const code = this.editorCode();
    if (!code || code.trim().length === 0) {
      this.consoleLogs.set(['Error: No code to execute']);
      this.testCaseResults.set([]);
      return;
    }

    this.isRunning.set(true);
    this.consoleLogs.set(['Running code against test cases...']);
    this.testCaseResults.set([]);

    // Get all public test cases (or all if visibility is not set)
    const testCases = question.testCases || [];
    const publicTestCases = testCases.filter(tc => !tc.visibility || tc.visibility === 'PUBLIC');
    
    if (publicTestCases.length === 0) {
      this.consoleLogs.set(['No test cases available to run']);
      this.isRunning.set(false);
      return;
    }

    // Execute code for each test case sequentially with delay to respect rate limits
    const results: Array<{
      testCaseIndex: number;
      passed: boolean;
      input: string;
      expected: string;
      actual: string;
      error?: string;
    }> = [];

    const total = publicTestCases.length;

    // Execute test cases sequentially with 250ms delay between requests (respects 200ms rate limit)
    for (let index = 0; index < publicTestCases.length; index++) {
      const testCase = publicTestCases[index];
      const testInput = testCase.inputPayload || '';
      const expectedOutput = testCase.expectedOutput || '';

      // Add delay before each request (except the first one)
      if (index > 0) {
        await this.delay(250);
      }

      try {
        const result = await firstValueFrom(
          this.codeExecutionService.executeCode({
            code,
            language: question.language.toLowerCase(),
            stdin: testInput
          })
        );

        let passed = false;
        let actualOutput = '';
        let error = '';

        if (result.stderr || !result.success) {
          error = result.stderr || 'Execution failed';
          actualOutput = 'Error';
        } else {
          actualOutput = (result.stdout || '').trim();
          const expected = expectedOutput.trim();
          passed = actualOutput === expected;
        }

        results.push({
          testCaseIndex: index + 1,
          passed,
          input: testInput,
          expected: expectedOutput,
          actual: actualOutput,
          error: error || undefined
        });
      } catch (err: any) {
        results.push({
          testCaseIndex: index + 1,
          passed: false,
          input: testInput,
          expected: expectedOutput,
          actual: 'Execution Error',
          error: err?.error?.error || err?.message || 'Unknown error'
        });
      }

      // Update console with progress
      this.updateConsoleWithResults(results, total, index + 1 < total);
    }

    // Final update
    this.testCaseResults.set(results);
    this.updateConsoleWithResults(results, total, false);
    this.isRunning.set(false);
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private updateConsoleWithResults(
    results: Array<{
      testCaseIndex: number;
      passed: boolean;
      input: string;
      expected: string;
      actual: string;
      error?: string;
    }>,
    total: number,
    inProgress: boolean = false
  ) {
    const passedCount = results.filter(r => r.passed).length;
    const logs: string[] = [];
    
    if (inProgress) {
      logs.push(`\n=== Test Results: ${passedCount}/${results.length} passed (${results.length}/${total} completed) ===\n`);
    } else {
      logs.push(`\n=== Test Results: ${passedCount}/${total} passed ===\n`);
    }

    // Sort results by test case index
    const sortedResults = [...results].sort((a, b) => a.testCaseIndex - b.testCaseIndex);

    sortedResults.forEach((result, idx) => {
      logs.push(`Test Case ${result.testCaseIndex}: ${result.passed ? '✓ PASSED' : '✗ FAILED'}`);
      
      if (result.error) {
        logs.push(`  Error: ${result.error}`);
      } else {
        logs.push(`  Input: ${result.input || '(empty)'}`);
        logs.push(`  Expected: ${result.expected || '(empty)'}`);
        logs.push(`  Got: ${result.actual || '(empty)'}`);
      }
      
      if (idx < sortedResults.length - 1) {
        logs.push('');
      }
    });

    if (!inProgress) {
      logs.push(`\n=== Summary: ${passedCount}/${total} test cases passed ===`);
    }
    
    this.consoleLogs.set(logs);
  }

  private localStorageKey(questionId: number) {
    return `workspace-${this.assessmentId}-${questionId}`;
  }

  acknowledgeWarning() {
    this.proctoringService.acknowledgeWarning();
  }

  onSplitterMouseDown(event: MouseEvent) {
    event.preventDefault();
    this.isResizing.set(true);
    
    const onMouseMove = (e: MouseEvent) => {
      const container = document.querySelector('.problem-pane') as HTMLElement;
      if (!container) return;
      
      const rect = container.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const percentage = (x / rect.width) * 100;
      
      // Clamp between 20% and 80%
      const clamped = Math.max(20, Math.min(80, percentage));
      this.splitPosition.set(clamped);
      
      // Save to localStorage
      localStorage.setItem(`split-position-${this.assessmentId}`, clamped.toString());
    };
    
    const onMouseUp = () => {
      this.isResizing.set(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
    
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  onVerticalSplitterMouseDown(event: MouseEvent) {
    event.preventDefault();
    this.isVerticalResizing.set(true);

    const onMouseMove = (e: MouseEvent) => {
      const container = document.querySelector('.editor-pane') as HTMLElement;
      if (!container) return;

      const rect = container.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const percentage = (y / rect.height) * 100;

      // Clamp between 40% and 85% so console is always visible
      const clamped = Math.max(40, Math.min(85, percentage));
      this.editorHeight.set(clamped);
    };

    const onMouseUp = () => {
      this.isVerticalResizing.set(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  private startTimer(durationMinutes: number) {
    const deadline = Date.now() + durationMinutes * 60 * 1000;
    this.timerId = window.setInterval(() => {
      const diff = Math.max(0, deadline - Date.now());
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      this.countdown.set(
        [hours, minutes, seconds].map((x) => String(x).padStart(2, '0')).join(':')
      );
    }, 1000);
  }
}


